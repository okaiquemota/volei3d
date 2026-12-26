import { ATAQUE, MATCH, STORAGE_KEY, TEMPO } from '../config';
import { clamp, clamp01 } from '../core/math';
import { textosDoPonto } from '../match/estatisticas';
import type { Ponto } from '../match/Match';
import { chaveDoVisual, type Visual } from '../players/corpos';
import type { Side } from '../world/Court';
import { avisoDoToque, type Aviso, type Tom, type ToqueVisto } from './avisoDoToque';
import { corCss, elemento, reanimar, tintaSobre } from './dom';
import { Pontuacao } from './Folha';
import { desenharRetrato } from './retratos';

const CHAVE_DO_MANUAL = `${STORAGE_KEY}.manual-escondido`;

/** Quem esta' de um lado da rede, como o placar mostra. */
export interface LadoDoPlacar {
  nome: string;
  visual: Visual;
  /** Quem joga com ele, em dupla. Null: sozinho. */
  parceiro: Visual | null;
  /** A cor do time (0xRRGGBB): a placa, o fundo do retrato e a faixa do ponto. */
  cor: number;
}

/** Um rosto do placar, com o medidor da SUPER dele em volta. */
class RostoDoPlacar {
  private visto = '';
  private energiaVista = -1;

  constructor(private readonly foto: HTMLElement) {}

  vestir(visual: Visual | null): void {
    this.foto.classList.toggle('hidden', visual === null);
    if (!visual) return;
    // O retrato e' uma foto 3D: so' se troca quando o corpo e' outro.
    const chave = chaveDoVisual(visual);
    if (chave === this.visto) return;
    this.visto = chave;
    this.foto.replaceChildren(desenharRetrato(visual, 'rosto'));
  }

  /** So' fecha a volta quando ela esta' pronta de verdade. */
  energia(quanto: number): void {
    const cem = quanto >= 1 ? 100 : Math.min(99, Math.floor(clamp01(quanto) * 100));
    if (cem === this.energiaVista) return;
    this.energiaVista = cem;
    this.foto.style.setProperty('--energia', String(cem / 100));
    this.foto.classList.toggle('super', cem === 100);
  }
}

/** Uma linha do placar: os rostos, a placa e os dois cartoes. */
class LinhaDoPlacar {
  private readonly raiz: HTMLElement;
  private readonly primeiro: RostoDoPlacar;
  private readonly segundo: RostoDoPlacar;
  private readonly nome: HTMLElement;
  private readonly tracos: HTMLElement[];
  private readonly pontuacao: Pontuacao;
  private toquesVistos = -2;
  pontos = 0;

  constructor(lado: Side) {
    this.raiz = elemento(`time-${lado}`);
    this.primeiro = new RostoDoPlacar(elemento(`foto-${lado}`));
    this.segundo = new RostoDoPlacar(elemento(`foto2-${lado}`));
    this.nome = elemento(`${lado}-name`);
    this.tracos = [...this.raiz.querySelectorAll<HTMLElement>('.time-toques i')];
    this.pontuacao = new Pontuacao(elemento(`${lado}-score`));
  }

  vestir(quem: LadoDoPlacar): void {
    this.nome.textContent = quem.nome;
    this.raiz.style.setProperty('--cor', corCss(quem.cor));
    this.raiz.style.setProperty('--sobre', corCss(tintaSobre(quem.cor)));
    this.primeiro.vestir(quem.visual);
    this.segundo.vestir(quem.parceiro);
  }

  numero(pontos: number, virando: boolean): void {
    this.pontos = pontos;
    this.pontuacao.mostrar(pontos, virando);
  }

  energia(primeiro: number, segundo: number): void {
    this.primeiro.energia(primeiro);
    this.segundo.energia(segundo);
  }

  saca(sim: boolean): void { this.raiz.classList.toggle('saca', sim); }
  decisivo(sim: boolean): void { this.raiz.classList.toggle('decisivo', sim); }

  /** Quantos toques o lado ja' deu nesta posse; negativo = a bola nao esta' com ele. */
  toques(quantos: number): void {
    if (quantos === this.toquesVistos) return;
    this.toquesVistos = quantos;
    this.raiz.classList.toggle('com-a-bola', quantos >= 0);
    this.tracos.forEach((t, i) => t.classList.toggle('dado', i < quantos));
  }
}

/** Quanto o balao do parceiro fica na tela: o tempo da bola que ele chamou, e nao mais. */
const SEGUNDOS_DO_GRITO = 1;
/** Depois do ponto ninguem esta' com pressa, e a fala e' uma frase. */
const SEGUNDOS_DA_FALA = 1.7;

/** Tamanho do medidor na tela, em pixels: a altura do corpo vezes isto, entre os limites. */
const MEDIDOR = { porAltura: 1.55, minimo: 120, maximo: 330 };

/**
 * O HUD.
 *
 * Markup no index.html, setters aqui, estilo em `hud.css`. Texto em DOM sai mais
 * nitido que texto desenhado em canvas, escala sozinho e nao custa desenho
 * nenhum no laco de render.
 *
 * O HUD so' escuta: quem sabe de bola, quadra e jogador e' o `Game`, que chama
 * estes metodos. O que anda com o mundo (o medidor, o aviso de golpe, a bola
 * acima da tela) chega aqui ja' em pixels, por `ancorar` e `bolaFora`.
 */
export class HUD {
  private raiz = elemento('hud');
  private linhas: Record<Side, LinhaDoPlacar> = { home: new LinhaDoPlacar('home'), away: new LinhaDoPlacar('away') };
  private meta = elemento('placar-meta');
  private alvo = 0;
  private decisivo = false;

  private barraDoTempo = elemento('tempo');
  private nivelDoTempo = elemento('tempo-fill');
  private veuDoLento = elemento('lento');

  private medidor = elemento<SVGSVGElement>('medidor');
  private arcoDaForca = elemento<SVGGElement>('medidor-forca');
  private nivelDaForca = this.arcoDaForca.querySelector<SVGPathElement>('.med-nivel')!;
  private arcoDoLento = elemento<SVGGElement>('medidor-lento');
  private nivelDoLento = this.arcoDoLento.querySelector<SVGPathElement>('.med-nivel')!;

  /** Um so': o golpe novo apaga o velho. Os dois nasceriam no mesmo lugar, um por cima do outro. */
  private oGolpe = elemento('golpe');
  private caixaDoGolpe = this.oGolpe.querySelector('span')!;
  private textoDoGolpe = this.oGolpe.querySelector('b')!;
  private detalheDoGolpe = this.oGolpe.querySelector('small')!;
  /** O aviso deste quadro, esperando o `ancorar` dizer onde o atleta esta'. */
  private porNascer: Aviso | null = null;

  private oGrito = elemento('grito');
  private textoDoGrito = this.oGrito.querySelector('b')!;
  private gritando = 0;

  private bolaDeFora = elemento('bola-fora');
  private alturaDaBola = elemento('bola-altura');

  private aviso = elemento('announcement');
  private avisoMotivo = elemento('aviso-motivo');
  private avisoTexto = elemento('aviso-texto');
  private tempoDoAviso = 0;

  private dicaDeAprendiz = elemento('dica-aprendiz');
  private tempoDaDica = 0;

  private dicaDeAcao = elemento('action-hint');
  private contagemDoSaque = elemento('saque-contagem');
  private anelDoSaque = elemento<SVGCircleElement>('saque-anel');
  private ehMeuSaque = false;

  private quadra = elemento('quadra-atual');
  private nomeDaQuadra = elemento('quadra-nome');
  private dicaDaAreia = elemento('dica-praia');
  private teclaDaAreia = elemento('dica-tecla');
  private textoDaAreia = elemento('dica-texto');

  private manual = elemento('manual');
  private avisoDoManual = elemento('manual-aviso');

  private cores: Record<Side, number> = { home: 0x2e7cf6, away: 0xff4b3e };

  constructor() {
    this.desenharTrechos();
    this.aviso.style.setProperty('--dura', `${MATCH.announcement}s`);
    this.aviso.style.setProperty('--espera', `${MATCH.esperaDoAviso}s`);
    this.restaurarManual();
  }

  mostrar(visivel: boolean): void {
    this.raiz.classList.toggle('hidden', !visivel);
  }

  /**
   * Mostra ou esconde a legenda de teclas. Ela nasce FECHADA: aberta de saida,
   * eram dezoito teclas atravessando o pe' da tela pra quem ja' sabia jogar, e
   * uma parede pra quem nao sabia. A escolha fica guardada.
   */
  alternarManual(): void {
    const escondido = this.manual.classList.toggle('hidden');
    this.avisoDoManual.classList.toggle('hidden', !escondido);
    try {
      localStorage.setItem(CHAVE_DO_MANUAL, escondido ? '1' : '0');
    } catch {
      // localStorage bloqueado (aba anonima, cookies desligados). Abrir a
      // legenda nao pode depender disso funcionar.
    }
  }

  private restaurarManual(): void {
    try {
      if (localStorage.getItem(CHAVE_DO_MANUAL) !== '0') return;
      this.manual.classList.remove('hidden');
      this.avisoDoManual.classList.add('hidden');
    } catch {
      // idem
    }
  }

  // ------------------------------------------------------------ o placar

  /** Ate' quantos pontos vai o set: 15, ou 7, ou 11, no amistoso curto. */
  alvoDaPartida(pontos: number): void {
    this.alvo = pontos;
    if (!this.decisivo) this.meta.textContent = `ATE ${pontos}`;
  }

  /** Quem esta' em cada lado: o nome, o rosto e a cor. */
  definirLados(home: LadoDoPlacar, away: LadoDoPlacar): void {
    this.linhas.home.vestir(home);
    this.linhas.away.vestir(away);
    this.cores = { home: home.cor, away: away.cor };
    this.raiz.classList.toggle('em-dupla', home.parceiro !== null);
  }

  /**
   * O placar. A folha so' VIRA quando foi um ponto de um lado. Trocar de quadra
   * muda os dois de uma vez, e virar ali seria dizer "algo aconteceu" sem que
   * nada tenha acontecido.
   */
  placar(home: number, away: number): void {
    const { home: h, away: a } = this.linhas;
    const umPonto = home + away === h.pontos + a.pontos + 1 && home >= h.pontos && away >= a.pontos;
    h.numero(home, umPonto);
    a.numero(away, umPonto);
  }

  /** De quem e' o ponto de jogo, se e' de alguem. Ver `pontoDeJogo` em `Match`. */
  pontoDeJogo(quem: Side | 'ambos' | null): void {
    this.linhas.home.decisivo(quem === 'home' || quem === 'ambos');
    this.linhas.away.decisivo(quem === 'away' || quem === 'ambos');
    this.decisivo = quem !== null;
    this.meta.textContent = this.decisivo ? 'PONTO DE JOGO' : `ATE ${this.alvo}`;
    this.meta.classList.toggle('decisivo', this.decisivo);
  }

  /** Os toques de quem esta' com a bola. Null: ninguem (saque, intervalo). */
  toques(lado: Side | null, quantos: number): void {
    this.linhas.home.toques(lado === 'home' ? quantos : -1);
    this.linhas.away.toques(lado === 'away' ? quantos : -1);
  }

  /** O medidor da SUPER de cada um, de 0 a 1: os dois da casa, os dois de fora. */
  energia(home: number, home2: number, away: number, away2: number): void {
    this.linhas.home.energia(home, home2);
    this.linhas.away.energia(away, away2);
  }

  // -------------------------------------------------------------- o saque

  saque(lado: Side, ehVoce: boolean): void {
    this.linhas.home.saca(lado === 'home');
    this.linhas.away.saca(lado === 'away');
    this.dicaDeAcao.classList.toggle('hidden', !ehVoce);
    this.ehMeuSaque = ehVoce;
  }

  /**
   * Contagem regressiva do saque. Null esconde.
   *
   * So' aparece pro saque do JOGADOR: um relogio correndo no saque da CPU e'
   * informacao que ele nao pode usar pra nada, e relogio na tela sem acao
   * possivel e' so' ansiedade.
   */
  relogioDoSaque(segundos: number | null): void {
    if (segundos === null || !this.ehMeuSaque) {
      this.dicaDeAcao.classList.add('hidden');
      return;
    }

    this.dicaDeAcao.classList.remove('hidden');
    this.contagemDoSaque.textContent = String(Math.ceil(segundos));
    this.anelDoSaque.style.strokeDashoffset = String(100 * (1 - clamp01(segundos / MATCH.tempoLimiteDeSaque)));
    // Os dois ultimos segundos acendem: e' quando ainda da' tempo de reagir.
    this.dicaDeAcao.classList.toggle('urgente', segundos <= 2);
  }

  esconderDicaDeSaque(): void {
    this.dicaDeAcao.classList.add('hidden');
  }

  // --------------------------------------------------- o que anda com o lance

  /**
   * Onde esta' o atleta na tela: o MEIO do corpo em pixels, a altura dele, e de
   * que lado dele ha' espaco pra escrever (-1 a' esquerda, 1 a' direita).
   *
   * Chamado todo quadro, depois da camera. O medidor abraca o corpo, e o aviso
   * do toque dado neste quadro nasce do lado dele.
   */
  ancorar(x: number, y: number, altura: number, livre: -1 | 1): void {
    const tamanho = clamp(altura * MEDIDOR.porAltura, MEDIDOR.minimo, MEDIDOR.maximo);
    this.medidor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(tamanho / 200).toFixed(3)})`;

    const a = this.porNascer;
    if (!a) return;
    this.porNascer = null;
    this.textoDoGolpe.textContent = a.texto;
    this.detalheDoGolpe.textContent = a.detalhe;
    this.oGolpe.className = `${a.tom} ${livre < 0 ? 'esq' : 'dir'}`;
    // Perto da borda o texto sairia da tela com o atleta.
    const cabe = this.caixaDoGolpe.offsetWidth + 14;
    const px = livre < 0 ? Math.max(x - altura * 0.4, cabe) : Math.min(x + altura * 0.4, window.innerWidth - cabe);
    const py = Math.max(y - altura * 0.36, 60);
    this.oGolpe.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    reanimar(this.oGolpe, 'vivo');
  }

  /**
   * A zona e o excesso, pintados no arco uma vez. Saem dos MESMOS numeros que
   * `lerCarga` usa: um arco que promete a zona num lugar e cobra noutro e' pior
   * que arco nenhum.
   */
  private desenharTrechos(): void {
    const zona = (100 * ATAQUE.zonaIdeal) / ATAQUE.cargaMaxima;
    const topo = 100 / ATAQUE.cargaMaxima;
    const trecho = (seletor: string, de: number, ate: number): void => {
      const p = this.arcoDaForca.querySelector<SVGPathElement>(seletor)!;
      p.style.strokeDasharray = `${ate - de} 200`;
      p.style.strokeDashoffset = String(-de);
    };
    trecho('.med-zona', zona, topo);
    trecho('.med-excesso', topo, 100);
  }

  /**
   * O arco da forca, que e' um QTE.
   *
   * `fracao` e' o percurso inteiro da varredura, de 0 a 1 — zona e excesso
   * incluidos. O que vem aqui e' ONDE o nivel esta' e o que isso significou.
   * Menos de zero esconde. Sem transicao: o nivel e' a leitura do dedo, e
   * suavizar faria ele mentir no instante da soltada.
   *
   * Com a SUPER pronta a zona muda de cor: e' o mesmo lugar, valendo outra coisa.
   */
  carga(fracao: number, naZona = false, passou = false, superPronta = false): void {
    this.arcoDaForca.classList.toggle('hidden', fracao < 0);
    if (fracao < 0) return;
    this.arcoDaForca.classList.toggle('super', superPronta);
    this.nivelDaForca.style.strokeDasharray = `${100 * clamp01(fracao)} 200`;
    this.arcoDaForca.classList.toggle('na-zona', naZona);
    this.arcoDaForca.classList.toggle('passou', passou);
  }

  /**
   * O poder de camera lenta: a reserva no pe' do placar, e o arco do lado do
   * corpo so' enquanto gasta.
   *
   * `fracao` negativa esconde — e' o caso de quem esta' na areia, onde nao ha'
   * toque pra salvar. O veu sai junto: um mundo lento sem aviso na tela e' um
   * jogo que parece ter travado.
   */
  tempo(fracao: number, ativo: boolean): void {
    const visivel = fracao >= 0;
    this.barraDoTempo.classList.toggle('hidden', !visivel);
    this.veuDoLento.classList.toggle('visivel', visivel && ativo);
    this.arcoDoLento.classList.toggle('hidden', !visivel || !ativo);
    if (!visivel) return;

    const cheio = clamp01(fracao);
    this.nivelDoTempo.style.transform = `scaleX(${cheio.toFixed(3)})`;
    this.nivelDoLento.style.strokeDasharray = `${100 * cheio} 200`;
    // "Vazia" e' nao dar pra LIGAR, e nao estar em zero: e' o mesmo degrau que
    // o `Tempo` usa, e os dois tem que contar a mesma historia.
    this.barraDoTempo.classList.toggle('vazia', !ativo && fracao < TEMPO.minimoParaLigar);
  }

  /**
   * Como saiu o golpe, escrito do lado de quem bateu. Sem isto a dificuldade
   * fica muda: a bola vai pro lugar errado e o jogador nao tem como saber se
   * errou a mira ou o tempo.
   */
  toqueDado(t: ToqueVisto): void {
    this.porNascer = avisoDoToque(t);
  }

  /**
   * O que o parceiro gritou. O novo apaga o velho: so' o ultimo ainda vale.
   *
   * `chamando` e' com voce: uma ordem, no azul do seu lado. `lado` poe uma seta pra
   * esquerda (-1) ou pra direita (1).
   */
  grito(texto: string, chamando: boolean, lado = 0): void {
    this.dizer(texto, SEGUNDOS_DO_GRITO);
    this.oGrito.classList.toggle('chamando', chamando);
    this.oGrito.dataset.lado = lado < 0 ? 'esquerda' : lado > 0 ? 'direita' : '';
  }

  /** O comentario dele depois do ponto. */
  fala(texto: string): void {
    this.dizer(texto, SEGUNDOS_DA_FALA);
    this.oGrito.classList.remove('chamando');
    this.oGrito.dataset.lado = 'fala';
  }

  private dizer(texto: string, segundos: number): void {
    this.textoDoGrito.textContent = texto;
    this.gritando = segundos;
    reanimar(this.oGrito, 'vivo');
  }

  /** O alto da cabeca do parceiro na tela, em pixels. Null: nao ha' parceiro, ou nao se joga. */
  ancorarOGrito(x: number | null, y = 0): void {
    if (this.gritando <= 0) return;
    if (x === null) {
      this.gritando = 0;
      this.oGrito.classList.remove('vivo');
      return;
    }
    // Parceiro fora do quadro ainda grita: o balao fica na borda, do lado dele.
    const metade = this.textoDoGrito.offsetWidth / 2 + 10;
    const px = clamp(x, metade, window.innerWidth - metade);
    const py = clamp(y, 64, window.innerHeight - 40);
    this.oGrito.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
  }

  /** Um aviso avulso no mesmo lugar. Dois no mesmo quadro: vale o ultimo. */
  golpe(texto: string, tom: Tom, detalhe = ''): void {
    this.porNascer = { texto, tom, detalhe };
  }

  /**
   * A bola saiu por cima da tela: onde ela esta' (x em pixels) e a que altura.
   * Null esconde. Com a camera de ombro isso e' metade dos levantamentos, e sem
   * o aviso a bola simplesmente some.
   */
  bolaFora(x: number | null, metros = 0): void {
    this.bolaDeFora.classList.toggle('hidden', x === null);
    if (x === null) return;
    const dentro = clamp(x, 60, window.innerWidth - 60);
    this.bolaDeFora.style.transform = `translateX(${dentro.toFixed(1)}px) translateX(-50%)`;
    const texto = `${Math.round(metros)} M`;
    if (this.alturaDaBola.textContent !== texto) this.alturaDaBola.textContent = texto;
  }

  // ------------------------------------------------------------ os avisos

  /**
   * O ponto: a onda do calcadao na cor de quem fez, entrando pelo lado dele.
   * O que se escreve nela e' de `textosDoPonto`.
   */
  ponto(ponto: Ponto, chamada: string): void {
    const { lado, destaque, virada } = ponto;
    const [grande, pequeno] = textosDoPonto(ponto, chamada);
    this.avisoTexto.textContent = grande;
    this.avisoMotivo.textContent = pequeno;
    this.aviso.classList.toggle('destaque', destaque !== null || virada === 'FIM DE JOGO');
    this.aviso.style.setProperty('--cor', corCss(this.cores[lado]));
    this.aviso.style.setProperty('--sobre', corCss(tintaSobre(this.cores[lado])));
    this.aviso.classList.toggle('away', lado === 'away');
    reanimar(this.aviso, 'visivel');
    this.tempoDoAviso = MATCH.esperaDoAviso + MATCH.announcement;
  }

  /** Uma dica da primeira partida (ver `core/dicas.ts`). Some sozinha. */
  dica(texto: string, segundos: number): void {
    this.dicaDeAprendiz.textContent = texto;
    this.dicaDeAprendiz.classList.add('visivel');
    this.tempoDaDica = segundos;
  }

  /**
   * Avisa qual quadra a camera esta' mostrando.
   *
   * So' aparece quando se esta' ASSISTINDO. Na propria quadra, o aviso seria
   * ruido permanente dizendo o obvio.
   */
  avisoDeQuadra(nome: string, ehMinhaQuadra: boolean): void {
    this.quadra.classList.toggle('hidden', ehMinhaQuadra);
    if (!ehMinhaQuadra) this.nomeDaQuadra.textContent = `QUADRA ${nome}`;
  }

  /** Esconde o aviso de quadra sem dizer que quadra e' a sua. */
  esconderAvisoDeQuadra(): void {
    this.quadra.classList.add('hidden');
  }

  /**
   * O aviso de quem esta' andando pela areia: a tecla e o que ela faz. Null
   * esconde.
   *
   * Fica separado da dica de saque de proposito: uma diz o que fazer com a
   * bola, a outra diz o que ha' em volta. Misturar as duas num elemento so'
   * faria o estado de uma apagar a outra em algum caminho que ninguem testou.
   */
  dicaDaPraia(texto: string | null, tecla = ''): void {
    this.dicaDaAreia.classList.toggle('hidden', texto === null);
    if (texto === null) return;
    this.teclaDaAreia.textContent = tecla;
    this.teclaDaAreia.classList.toggle('hidden', tecla === '');
    this.textoDaAreia.textContent = texto;
  }

  /** Os relogios dos avisos que somem sozinhos. */
  update(dt: number): void {
    if (this.gritando > 0) {
      this.gritando -= dt;
      if (this.gritando <= 0) this.oGrito.classList.remove('vivo');
    }

    if (this.tempoDaDica > 0) {
      this.tempoDaDica -= dt;
      if (this.tempoDaDica <= 0) this.dicaDeAprendiz.classList.remove('visivel');
    }

    if (this.tempoDoAviso > 0) {
      this.tempoDoAviso -= dt;
      if (this.tempoDoAviso <= 0) this.aviso.classList.remove('visivel');
    }
  }
}
