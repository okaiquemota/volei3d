import * as THREE from 'three';
import { AI, BALL, CONTATO, COURT, DUPLA, FESTA, HIT, INTERVALO, LARGADA, MAOS, MERGULHO, PLAYER, PREPARO, VIAGEM } from '../config';
import { aberturaDoAnel, anelDaHora, horaDoToque, tempoAteOAlcance, type Hora } from '../core/contato';
import { clamp, clamp01 } from '../core/math';
import type { NaQuadra } from '../match/dupla';
import { energiaDoToque, lerBloqueio, type Bloqueio } from '../match/jogadas';
import type { Ball, Tocador } from '../ball/Ball';
import { Court, oposto, sinalDe, type Side } from '../world/Court';
import { BOLA_NA_MAO, construirAtleta, type AtletaVisual } from './buildAthlete';
import { Corpos } from './montarCorpo';
import { VISUAL_PADRAO, chaveDoVisual, comACamisa, type Visual } from './corpos';
import { Animador, estadoDoMotor } from './Animador';
import type { Dupla } from './Dupla';
import { A_TOA, type EstadoDoCorpo, type Humor, type Postura, type Preparo } from './animacoes';
import { Hitter, type Acao } from './Hitter';
import { duracaoDoToque } from './poses';
import { MaosNaBola, type PedidoDeToque } from './maosNaBola';
import { Motor } from './Motor';
import { Olhar } from './olhar';

const _direcao = new THREE.Vector3();
const _ponto = new THREE.Vector3();
const _local = new THREE.Vector3();
const _palma = new THREE.Vector3();
const _dedos = new THREE.Vector3();
/** Onde a bola do saque viagem esta' no alto do salto, no espaco do corpo. */
const _ALTO_DA_VIAGEM = new THREE.Vector3(VIAGEM.lado, VIAGEM.acima, VIAGEM.frente);
const _defesa: NaQuadra[] = [{ x: 0, rede: 0 }, { x: 0, rede: 0 }];
const _defesaDeUm: NaQuadra[] = [_defesa[0]!];
/** Do osso da palma ate' a pele, com a mao virada pra cima. */
const MEIA_MAO = 0.02;
const _estado: EstadoDoCorpo = { ...A_TOA };

const _hora: Hora = { em: 0, x: 0, y: 0, z: 0 };
const _pedido: PedidoDeToque = { bola: new THREE.Vector3(), acao: 'manchete', maos: 0, corpo: 0, sobe: 0, apoio: 'chao' };
/** De 0 a 1 sem quina. Fora disso, para nas pontas. */
const suave = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
/** O toque que falta menos que isto (s) e' agora: o quadro que vem ja' passaria dele. */
const MEIO_QUADRO = 0.01;

/** Pra onde o corpo vai sozinho entre um ponto e outro. Quem manda e' `EntrePontos`. */
export interface Tarefa {
  /** Onde ficar, e pra onde olhar chegando la', em mundo. */
  readonly lugar: THREE.Vector3;
  readonly olhar: THREE.Vector3;
  /** Fracao da corrida dele. Zero: fica onde esta'. */
  passo: number;
  /** Nem quem esta' jogando muda isto: a partida espera por ele. */
  semEscolha: boolean;
}

/** A esta distancia (m) do lugar o corpo ja' chegou; e nos ultimos `VIRA` ele freia e se vira. */
const CHEGOU = 0.14;
const VIRA = 0.7;
/** Segundos que a arrancada e a freada somam a' corrida. */
const FREIO = 0.35;
/** Quem vai sacar a menos disto do lugar saca de onde esta'. */
const PERTO_DO_SAQUE = 0.9;

/** O que o atleta precisa saber sobre o rally, sem conhecer o Match inteiro. */
export interface EstadoDoRally {
  /** Quantos toques o lado ja' deu na jogada atual. */
  toquesDoLado(lado: Side): number;
  /** Este atleta pode encostar na bola agora? Em dupla, nao duas vezes seguidas. */
  podeTocar(quem: Tocador): boolean;
  readonly maxToques: number;
  /** A bola esta' em jogo? (nao e' intervalo nem fim de partida) */
  readonly rallyVivo: boolean;
  /** Ha' rally, ou alguem com a bola na mao pra comecar um? E' quando se fica pronto. */
  readonly emJogo: boolean;
  /** O proximo ponto pode acabar com o set, pra qualquer um dos lados? */
  readonly valeOSet: boolean;
}

/**
 * Base comum do jogador humano e da IA.
 *
 * Tudo que liga o atleta a' quadra passa pelo construtor. Nada aqui e' global
 * e nada e' posicao absoluta: o mesmo atleta serve pra qualquer quadra, que e'
 * o que vai permitir o mundo aberto sem refatorar.
 */
export abstract class Athlete implements Tocador {
  readonly motor: Motor;
  readonly hitter = new Hitter();
  readonly visual: AtletaVisual;

  /** Esta' esperando pra sacar? */
  sacando = false;

  /** O medidor da SUPER, de 0 a 1. Enche jogando bem (`energiaDoToque`) e zera na partida nova. */
  energia = 0;

  /** Quem esta' do outro lado da rede. Quem liga e' a arena, e religa quando alguem troca. */
  adversarios: readonly Athlete[] = [];
  /** O jogo a dois deste lado, ou null sozinho. Tambem da arena: ver `jogarEmDupla`. */
  protected dupla: Dupla | null = null;

  /** O corpo de modelo, quando ha' um. Null enquanto o atleta e' capsula. */
  private corpo: THREE.Object3D | null = null;
  /** As pecas do pack, quando chegam. */
  private corpos: Corpos | null = null;
  /** De que combinacao e' o corpo montado agora: vestir de novo o mesmo nao remonta. */
  private montado = '';
  /**
   * As pecas ainda estao chegando. Enquanto isso o atleta NAO aparece: a
   * capsula e' o corpo de quem ficou sem modelo (o arquivo falhou), e mostrar
   * ela no carregamento parecia o boneco antigo voltando.
   */
  private esperandoCorpo = true;

  /**
   * Quem este atleta parece, ou null pro corpo de sempre dele (`visualPadrao`).
   *
   * Guardado, e nao so' aplicado: as pecas chegam DEPOIS (carregam em segundo
   * plano), e um personagem vestido enquanto ainda era capsula tem que
   * continuar vestido quando o boneco aparecer.
   */
  private aparencia: Visual | null = null;
  /** O corpo de quem nao e' personagem. A CPU sorteia o dela. */
  protected visualPadrao: Visual = VISUAL_PADRAO;
  /** A camisa do time, por cima da dele. Quem uniformiza e' a arena (`uniformizar`). */
  private camisaDoTime: number | null = null;
  private animador: Animador | null = null;
  private olhar: Olhar | null = null;
  private maos: MaosNaBola | null = null;
  /** Os dois ossos que marcam a palma esquerda: a bola do saque vai em cima. */
  private palma: readonly [THREE.Object3D, THREE.Object3D] | null = null;

  /**
   * O gesto de toque tocando agora, e quanto falta dele.
   *
   * Existe porque o `Hitter` resolve o toque num quadro so' e some: a bola sai
   * e nada no estado do atleta lembra que houve uma batida. Sem este relogio o
   * gesto apareceria por 1/60 de segundo e nunca seria visto.
   */
  private gesto: Acao | null = null;
  private tempoDoGesto = 0;
  private toquesVistos = 0;
  /** O ultimo contato: onde foi, e ha' quantos segundos. As maos ainda estao la' por um instante. */
  private readonly contato = new THREE.Vector3();
  private desdeOContato = Infinity;

  /** O que fazer enquanto o ponto nao vale, ou null. */
  tarefa: Tarefa | null = null;
  private readonly minhaTarefa: Tarefa = { lugar: new THREE.Vector3(), olhar: new THREE.Vector3(), passo: 0, semEscolha: false };
  /** A bola vem vindo pra minha mao: ela ja' sobe. */
  vaiPegarABola = false;
  /** Batendo a mao na do parceiro: onde, e ha' quantos segundos. */
  private readonly maoDoParceiro = new THREE.Vector3();
  private cumprimentandoHa = Infinity;

  /** O salto de agora e' pra bater? Null no chao. Ver `lerOSalto`. */
  private saltoDeAtaque: boolean | null = null;

  /** Comemorando ou lamentando o ultimo ponto. Dura ate' a partida recomecar. */
  protected humor: Humor | null = null;
  /** Segundos ate' o proximo pulo de alegria, ou null pra quem nao pula. */
  private ateOPulo: number | null = null;

  constructor(
    /**
     * Mutavel por um motivo so': o CIRCUITO da' nome ao adversario. Os avisos
     * de saque e de ponto ja' leem o nome daqui, entao renomear o bot faz
     * "PONTO DE NANDO SAQUE" sair em todo lugar sem tocar no HUD.
     */
    public nome: string,
    readonly side: Side,
    private readonly cor: number,
    protected court: Court,
    protected ball: Ball,
    protected rally: EstadoDoRally,
  ) {
    this.visual = construirAtleta(cor, COURT.serveBallHeight);
    this.visual.capsulas.visible = false;
    /**
     * A area de corrida muda durante o saque.
     *
     * Sacando, o limite e' a faixa atras da linha de fundo; em jogo, a meia
     * quadra inteira. O Motor nao sabe disso — ele recebe uma funcao de limite
     * e pergunta a cada quadro, que e' exatamente pra isso que a abstracao
     * existe.
     */
    // O CORPO usa `limitarCorpo`, que deixa entrar na rede; alvo de corrida e
    // mira continuam em `limitarArea`, que para antes dela.
    this.motor = new Motor((posicao, out) => (this.sacando
      ? this.court.limitarAreaDeSaque(posicao, this.side, out)
      : this.court.limitarCorpo(posicao, this.side, out)));
    this.voltarParaOSpawn();
  }

  /** Tem alguem com o controle na mao deste corpo? */
  get ehHumano(): boolean { return false; }

  /** Joga junto com alguem, ou sozinho. Os arcos e o erro ao armar mudam junto: ver `DUPLA`. */
  jogarEmDupla(dupla: Dupla | null): void {
    this.dupla = dupla;
    this.hitter.erroAoArmar = dupla ? DUPLA.erroAoArmar : 1;
    this.hitter.apices = dupla
      ? { passe: DUPLA.apiceDoPasse, levantamento: DUPLA.apiceDoLevantamento }
      : { passe: HIT.bumpApex, levantamento: HIT.setApex };
  }

  /** Os adversarios, vistos do campo deles. O vetor e' reaproveitado: leia e largue. */
  lerADefesa(): readonly NaQuadra[] {
    const la = oposto(this.side);
    const eles = this.adversarios.length > 1 ? _defesa : _defesaDeUm;
    for (let i = 0; i < eles.length; i++) this.court.vistoDe(la, this.adversarios[i]!.posicao, eles[i]!);
    return eles;
  }

  get parceiro(): Athlete | null { return this.dupla?.parceiroDe(this) ?? null; }
  /** A bola que vem e' minha? Sozinho, toda bola e'. */
  get bolaEhMinha(): boolean { return !this.dupla || this.dupla.dono === this; }

  get objeto(): THREE.Object3D { return this.visual.root; }
  get posicao(): THREE.Vector3 { return this.motor.posicao; }
  get ancoraDeSaque(): THREE.Object3D { return this.visual.ancoraDeSaque; }

  abstract update(dt: number): void;

  /** Chamado pelo Match quando este atleta vai sacar. */
  prepararSaque(): void {
    this.reagir(null);
    this.sacando = true;
    this.vaiPegarABola = false;
    this.dupla?.aoComecarOSaque(this);
    this.hitter.zerarEspera();
    const lugar = this.court.posicaoDeSaque(this.side, _ponto);
    // Ele veio andando: aparecer no lugar agora seria um tranco de um palmo.
    const jaEsta = this.tarefa !== null && this.motor.livre && this.motor.noChao
      && Math.hypot(lugar.x - this.posicao.x, lugar.z - this.posicao.z) < PERTO_DO_SAQUE;
    this.tarefa = null;
    if (!jaEsta) this.motor.colocarEm(lugar, this.court.direcaoParaRede(this.side, _direcao));
    this.sincronizarVisual();
  }

  // ------------------------------------------------------ entre um ponto e outro

  /** Vai pra la', no passo pedido, e vira pra `olhar`. */
  mandarPara(lugar: THREE.Vector3, olhar: THREE.Vector3, passo: number, semEscolha = false): void {
    const t = this.minhaTarefa;
    t.lugar.copy(lugar);
    t.olhar.copy(olhar);
    t.passo = passo;
    t.semEscolha = semEscolha;
    this.tarefa = t;
  }

  /** Esta' no lugar da tarefa, parado? */
  chegou(): boolean {
    const t = this.tarefa;
    if (!t) return true;
    const { posicao: p, velocidadeHorizontal: v } = this.motor;
    return Math.hypot(t.lugar.x - p.x, t.lugar.z - p.z) < CHEGOU * 1.5 && v.lengthSq() < 0.36;
  }

  /** Quantos segundos ate' chegar la', no passo de agora. */
  quantoFalta(lugar: THREE.Vector3): number {
    const passo = Math.max(0.3, this.tarefa?.passo ?? 1);
    const metros = Math.hypot(lugar.x - this.posicao.x, lugar.z - this.posicao.z);
    return metros < CHEGOU ? 0 : FREIO + metros / (this.motor.corrida * passo);
  }

  /** Quem joga esta' segurando um direcional? */
  get querAndar(): boolean { return false; }

  /** Anda ate' o lugar da tarefa, freando na chegada, e la' vira pra onde mandaram. */
  andarSozinho({ lugar, olhar, passo }: Tarefa): void {
    const caminho = _direcao.subVectors(lugar, this.motor.posicao).setY(0);
    const falta = caminho.length();
    this.motor.encarar(passo <= 0 || falta < VIRA ? olhar : caminho);
    if (passo <= 0 || falta < CHEGOU) this.motor.moverPara(_direcao.set(0, 0, 0));
    else this.motor.moverPara(caminho.multiplyScalar(Math.min(passo, falta * 0.8) / falta));
  }

  /** Onde este atleta espera o proximo saque: sacando, na rede com o parceiro sacando, ou recebendo. */
  lugarDoProximoPonto(vouSacar: boolean, saqueNosso: boolean, out: THREE.Vector3): THREE.Vector3 {
    if (vouSacar) return this.court.posicaoDeSaque(this.side, out);
    if (this.dupla) return this.dupla.lugarNoSaque(this, saqueNosso, out);
    return this.court.posicaoDeSpawn(this.side, out);
  }

  /** Bate a mao direita na do parceiro, neste ponto do mundo. */
  tocarAMao(onde: THREE.Vector3): void {
    this.maoDoParceiro.copy(onde);
    this.cumprimentandoHa = 0;
  }

  /** Chamado quando o saque sai e o rally comeca. */
  aoComecarORally(): void {
    this.sacando = false;
  }

  aoComecarAPartida(): void {
    this.energia = 0;
    this.reagir(null);
  }

  /**
   * O que o corpo mostra do ultimo ponto. Null: volta ao normal.
   *
   * E' so' desenho, e por isso nao tira o controle de ninguem: quem sai andando
   * no intervalo anda, e a comemoracao aparece quando ele para. `pulando` e' de
   * quem ganhou o SET (`festejar`).
   */
  reagir(humor: Humor | null, pulando = false): void {
    this.humor = humor;
    this.ateOPulo = pulando ? FESTA.primeiroPulo : null;
  }

  /** Os pulos de alegria. Quem chama e' quem nao esta' mandando no corpo: a CPU, e o jogador na festa. */
  festejar(dt: number): void {
    if (this.ateOPulo === null) return;
    this.ateOPulo -= dt;
    if (this.ateOPulo > 0 || !this.motor.noChao) return;
    this.motor.pular();
    this.ateOPulo = FESTA.entrePulos;
  }

  ganharEnergia(quanto: number): void {
    this.energia = clamp01(this.energia + quanto);
  }

  /** O toque que acabou de sair: a SUPER gasta o medidor inteiro, o resto enche. */
  contarOToque(): void {
    const h = this.hitter;
    if (h.ultimaAcao === null) return;
    if (h.ultimaAcao === 'super') this.energia = 0;
    else {
      this.ganharEnergia(energiaDoToque({
        acao: h.ultimaAcao, qualidade: h.ultimaQualidade, leitura: h.ultimaLeitura, chegada: h.ultimaChegada,
      }));
    }
  }

  /**
   * As maos estao la' em cima? No ar, de pe' e livre pra tocar.
   *
   * Bloquear nao tem botao: e' pular na rede na hora em que o outro bate. Onde
   * o corpo esta' e se a bola passa por ele, quem responde e' `lerBloqueio`.
   */
  get podeBloquear(): boolean {
    return !this.motor.noChao && !this.motor.mergulhando && !this.sacando && this.hitter.pronto;
  }

  bloquear(b: Bloqueio): void {
    this.hitter.bloquear(this.ball, this.court, this, b);
  }

  /**
   * O proximo saque vai sair, e nao sou eu que saco. Ver `AtletaDaPartida`. Quem vem
   * andando termina de chegar; quem nao vem (entrou agora na quadra) aparece no lugar.
   */
  aoTerminarOPonto(parceiroSaca = false): void {
    this.reagir(null);
    this.sacando = false;
    this.vaiPegarABola = false;
    this.hitter.zerarEspera();
    if (!parceiroSaca) this.dupla?.aoComecarOSaque(null);
    if (!this.tarefa) this.voltarParaOSpawn(parceiroSaca);
  }

  /** Em dupla, quem nao saca espera na rede se o saque e' do parceiro, e no fundo se nao e'. */
  private voltarParaOSpawn(parceiroSaca = false): void {
    this.motor.colocarEm(
      this.lugarDoProximoPonto(false, parceiroSaca, _ponto),
      this.court.direcaoParaRede(this.side, _direcao),
    );
    this.sincronizarVisual();
  }

  /**
   * Troca a capsula por um corpo de modelo. `null` volta pra capsula.
   *
   * A raiz do visual NAO muda: ela e' o que o `Motor` posiciona e gira, e a
   * pele entra dentro dela. Por isso o tombo do mergulho, o giro do corpo e o
   * limite de area continuam funcionando sem saber que o desenho mudou.
   */
  usarModelo(corpos: Corpos | null): void {
    this.corpos = corpos;
    this.esperandoCorpo = false;
    this.montado = '';
    this.remontar();
  }

  /** Veste um corpo. `null` volta pro corpo de sempre deste atleta. */
  vestir(visual: Visual | null): void {
    this.aparencia = visual;
    this.visual.pintar(this.visualAtual.camisa ?? this.cor);
    this.remontar();
  }

  /** Joga com a camisa do time em vez da dele. `null` devolve a dele. */
  usarCamisa(cor: number | null): void {
    if (cor === this.camisaDoTime) return;
    this.camisaDoTime = cor;
    this.vestir(this.aparencia);
  }

  /** O corpo que este atleta esta' usando agora. */
  get visualAtual(): Visual {
    return this.camisaDoTime === null ? this.visualProprio : comACamisa(this.visualProprio, this.camisaDoTime);
  }

  /** O corpo com a roupa DELE, sem a camisa do time. */
  get visualProprio(): Visual {
    return this.aparencia ?? this.visualPadrao;
  }

  private remontar(): void {
    const v = this.visualAtual;
    const chave = this.corpos ? chaveDoVisual(v) : '';
    if (chave === this.montado && (this.corpo !== null) === (this.corpos !== null)) return;
    this.montado = chave;

    if (this.corpo) {
      this.visual.root.remove(this.corpo);
      Corpos.descartar(this.corpo);
      this.corpo = null;
    }
    this.animador?.dispose();
    this.animador = null;
    this.olhar = null;
    this.maos = null;
    this.palma = null;
    this.visual.ancoraDeSaque.position.set(BOLA_NA_MAO.lado, COURT.serveBallHeight, BOLA_NA_MAO.frente);

    if (this.corpos) {
      this.corpo = this.corpos.montar(v);
      this.visual.root.add(this.corpo);
      this.animador = new Animador(this.corpo, this.corpos.animacoes(v.familia));
      // Depois de pendurar na raiz: o olhar mede a frente da cabeca contra ela.
      this.olhar = new Olhar(this.visual.root, this.corpo);
      this.maos = new MaosNaBola(this.visual.root, this.corpo);
      const base = this.corpo.getObjectByName('Middle1L');
      const ponta = this.corpo.getObjectByName('Middle2L');
      this.palma = base && ponta ? [base, ponta] : null;
    }

    this.visual.capsulas.visible = this.corpos === null && !this.esperandoCorpo;
  }

  /** Leva a posicao do motor pro objeto da cena. Chamar no fim do update. */
  sincronizarVisual(dt = 0): void {
    this.visual.root.position.copy(this.motor.posicao);
    if (dt > 0) {
      this.motor.aplicarRotacao(this.visual.root, dt);
      this.animar(dt);
      if (this.sacando || this.vaiPegarABola) this.levarABola();
    }
  }

  private animar(dt: number): void {
    if (!this.animador) return;

    if (this.hitter.toques !== this.toquesVistos) {
      this.toquesVistos = this.hitter.toques;
      this.gesto = this.hitter.ultimaAcao;
      this.tempoDoGesto = this.gesto ? duracaoDoToque(this.gesto) : 0;
      this.contato.copy(this.ondeToquei);
      this.desdeOContato = 0;
    } else {
      this.desdeOContato += dt;
      if (this.tempoDoGesto > 0) {
        this.tempoDoGesto -= dt;
        if (this.tempoDoGesto <= 0) this.gesto = null;
      }
    }

    this.cumprimentandoHa += dt;

    const estado = estadoDoMotor(this.motor, _estado);
    estado.gesto = this.gesto;
    estado.marcaDoGesto = this.toquesVistos;
    estado.segurandoBola = this.sacando || this.vaiPegarABola;
    estado.cumprimentando = this.cumprimentandoHa < INTERVALO.maos.dura;
    estado.humor = this.humor;
    estado.vaiBater = this.lerOSalto();
    estado.postura = this.lerAPostura();
    estado.preparo = this.lerOPreparo();

    this.olhar?.antesDoClipe();
    this.maos?.antesDoClipe();
    this.animador.update(estado, dt);
    this.levarAsMaos(estado.vaiBater, dt);
    this.olhar?.depoisDoClipe(this.paraOndeOlha(), dt);
  }

  /**
   * As maos na bola: indo, no ultimo instante antes do toque, e ficando nela o instante
   * seguinte. No quadro do toque o peso e' cheio, tenha dado pra prever ou nao.
   */
  private levarAsMaos(vaiBater: boolean, dt: number): void {
    if (!this.maos) return;
    const { motor } = this;
    const p = _pedido;
    p.apoio = motor.noChao ? 'chao' : motor.mergulhando ? 'peixinho' : 'ar';
    const alto = p.apoio === 'ar' ? clamp01((motor.posicao.y - this.court.floorY) / motor.pulo) : 0;
    p.sobe = alto * (vaiBater ? MAOS.saltoDeAtaque : MAOS.salto);

    p.acao = this.hitter.ultimaAcao ?? 'manchete';
    p.maos = p.corpo = 1 - suave((this.desdeOContato - MAOS.segura) / MAOS.volta);
    if (p.maos > 0) p.bola.copy(this.contato);
    else if (this.cumprimentandoHa < 0.6) {
      const { contato, dura } = INTERVALO.maos;
      p.acao = 'tocaAqui';
      p.bola.copy(this.maoDoParceiro);
      p.maos = p.corpo = suave(this.cumprimentandoHa / contato) * (1 - suave((this.cumprimentandoHa - contato - 0.08) / (dura - contato)));
    } else if (this.lerAsMaosNaRede(p)) {
      p.acao = 'bloqueio';
    } else {
      const vem = this.vaiTocar ? this.toqueQueVem() : null;
      if (vem) {
        p.acao = p.apoio === 'ar' ? 'cortada' : vem.y <= HIT.bumpMaxHeight ? 'manchete' : this.querAtacar ? 'ataque' : 'levantamento';
        p.maos = suave(1 - vem.em / (p.acao === 'cortada' || p.acao === 'ataque' ? MAOS.antesDeBater : MAOS.antes));
        p.corpo = suave(1 - vem.em / MAOS.corpoAntes);
        p.bola.set(vem.x, vem.y, vem.z).add(motor.posicao);
      }
    }
    this.maos.depoisDoClipe(p, dt);
  }

  /** O ataque deles vem nas minhas maos? E' a pergunta do bloqueio, feita um instante antes. */
  private lerAsMaosNaRede(p: PedidoDeToque): boolean {
    if (!this.podeBloquear || this.ball.presa || this.bolaNoMeuLado()) return false;
    const v = _direcao.copy(this.ball.velocidade).applyQuaternion(this.court.quaternionInv);
    const bola = this.court.paraLocal(this.ball.posicao, _local);
    const deOnde = bola.z;
    const b = lerBloqueio(bola, v, this.court.paraLocal(this.motor.posicao, _ponto), sinalDe(this.side), MAOS.antes);
    if (!b) return false;
    p.maos = p.corpo = suave(1 - Math.abs((b.z - deOnde) / v.z) / MAOS.antes);
    p.bola.set(b.x, b.y, b.z);
    this.court.paraMundo(p.bola, p.bola);
    return true;
  }

  /**
   * O proximo toque, medido dos pes: no chao, `minhaHora`; no ar, quando a bola desce ate'
   * a mao; no peixinho, quando ela passa mais perto ou chega na areia.
   */
  private toqueQueVem(): Hora | null {
    if (this.ball.presa || !this.hitter.pronto || !this.bolaEhMinha || !this.bolaNoMeuLado() || !this.rally.podeTocar(this)) return null;
    const { motor } = this;
    if (motor.noChao) return this.minhaHora();
    const { posicao: p, velocidade: v } = this.ball;
    const x = p.x - motor.posicao.x;
    const y = p.y - motor.posicao.y;
    const z = p.z - motor.posicao.z;
    const vx = v.x - motor.velocidadeHorizontal.x;
    const vz = v.z - motor.velocidadeHorizontal.z;
    let em = 0;
    if (motor.mergulhando) {
      const passa = -(x * vx + z * vz) / Math.max(1e-3, vx * vx + vz * vz);
      em = Math.min(passa, this.ball.preverPouso(this.court.floorY + MERGULHO.ultimaChance, _ponto));
      if (em < 0) return null;
      _hora.y = y + v.y * em - (BALL.gravity * em * em) / 2;
    } else {
      const caindo = motor.velocidadeVertical - v.y;
      if (y > HIT.maoNoAlto) {
        if (caindo <= 0) return null;
        em = (y - HIT.maoNoAlto) / caindo;
      }
      _hora.y = Math.min(y, HIT.maoNoAlto);
    }
    _hora.em = em;
    _hora.x = x + vx * em;
    _hora.z = z + vz * em;
    const alcance = HIT.reachRadius + (motor.mergulhando ? MERGULHO.alcanceExtra : 0);
    return Math.hypot(_hora.x, _hora.z) <= alcance ? _hora : null;
  }

  /** Vou tocar nesta bola, se ela chegar? As maos so' vao na bola que vai ser tocada. */
  protected get vaiTocar(): boolean { return false; }
  /** Onde foi o meu ultimo toque. O fantoche nao tocou em nada: a bola dele esta' onde a foto diz. */
  protected get ondeToquei(): THREE.Vector3 { return this.hitter.contato; }

  /**
   * Este salto e' pra bater, ou pra bloquear? Decidido na saida do chao, e vale o
   * salto todo: a bola que passa do bloqueio nao vira cortada no meio do voo.
   */
  private lerOSalto(): boolean {
    if (this.motor.noChao) this.saltoDeAtaque = null;
    else this.saltoDeAtaque ??= this.sacando || (!this.ball.presa && this.bolaNoMeuLado() && this.bolaEhMinha);
    return this.saltoDeAtaque ?? false;
  }

  /** Parado com a bola em jogo ninguem fica a' toa: quem esta' na rede poe as maos no alto. */
  private lerAPostura(): Postura {
    if (!this.rally.emJogo || this.sacando) return 'solta';
    const naRede = Math.abs(this.court.distanciaAteRede(this.motor.posicao)) < PREPARO.naRede;
    return naRede && (this.ball.presa || !this.bolaNoMeuLado()) ? 'rede' : 'pronta';
  }

  /** O que os bracos vao armando pro toque que vem. E' so' desenho: quem toca e' o `Hitter`. */
  private lerOPreparo(): Preparo | null {
    if (!this.rally.emJogo) return null;
    if (this.sacando) return this.armandoOSaque ? 'saque' : null;
    if (this.naUltimaPassada) return 'passada';
    if (this.armandoOAtaque) return 'ataque';
    if (this.ball.presa || this.deixaPassar || !this.bolaEhMinha || !this.rally.podeTocar(this)) return null;
    const hora = this.minhaHora();
    if (!hora || hora.em > PREPARO.antes) return null;
    if (hora.y <= HIT.bumpMaxHeight) return 'manchete';
    return this.querAtacar ? 'ataque' : 'levantamento';
  }

  // O que so' quem manda no corpo sabe. Ver `lerOPreparo`.
  protected get armandoOSaque(): boolean { return false; }
  protected get armandoOAtaque(): boolean { return false; }
  protected get naUltimaPassada(): boolean { return false; }
  /** Julguei que ela vai fora, e nao vou nela. */
  protected get deixaPassar(): boolean { return false; }

  /** O ponto que a cabeca segue. Null e' "pra frente". */
  private paraOndeOlha(): THREE.Vector3 | null {
    // Quem vai sacar olha pra frente, e nao pra bola na propria mao.
    if (this.sacando) return null;
    if (this.cumprimentandoHa < INTERVALO.maos.dura) return this.maoDoParceiro;
    // Quem levou o ponto olha a areia na frente do pe'; quem fez, levanta o rosto.
    if (this.humor === 'lamenta') return _ponto.copy(this.motor.posicao).addScaledVector(this.motor.frente, 0.7);
    // Voltando pro lugar, ninguem encara a bola parada na areia.
    return this.humor || (this.tarefa && this.ball.parada) ? null : this.ball.posicao;
  }

  /**
   * O mundo congelou no contato, e so' o gesto anda, no relogio.
   *
   * O gesto comeca na mistura (o braco ainda vem vindo) e a congelada pega
   * justamente esse quadro: parado junto, o corpo ficaria os oito centesimos
   * mais visiveis do golpe com a mao longe da bola.
   */
  terminarGesto(dt: number): void {
    if (!this.gesto) return;
    const desde = this.desdeOContato;
    this.animar(dt);
    // A bola esta' parada, e a mao fica nela.
    this.desdeOContato = desde;
  }

  /**
   * A bola do saque vai EM CIMA DA PALMA, e nao num ponto fixo do corpo.
   *
   * O ponto fixo (`BOLA_NA_MAO`) e' a palma com o corpo em repouso. Mas o
   * `Idle` curva o tronco e desce a mao 5 cm, e andando ela ainda sobe e desce
   * outros 5: a bola boiava acima da mao. Seguindo o osso ela fica apoiada
   * seja qual for o clipe de baixo — e sobe junto com a mao quando o sacador
   * ergue a bola. O saque sai de onde a bola estiver (`Hitter.sacar` le' a
   * posicao dela), entao nada na mira muda. Sem modelo, fica o ponto fixo.
   */
  private levarABola(): void {
    const ancora = this.visual.ancoraDeSaque.position;
    if (this.palma) {
      const [base, ponta] = this.palma;
      ponta.updateWorldMatrix(true, false);
      _palma.setFromMatrixPosition(base.matrixWorld)
        .add(_dedos.setFromMatrixPosition(ponta.matrixWorld)).multiplyScalar(0.5);
      // Sacando o corpo esta' de pe': o "cima" da raiz e' o do mundo.
      this.visual.root.worldToLocal(_palma);
      ancora.set(_palma.x, _palma.y + BALL.radius + MEIA_MAO, _palma.z);
    } else {
      ancora.set(BOLA_NA_MAO.lado, COURT.serveBallHeight, BOLA_NA_MAO.frente);
    }

    /**
     * O saque VIAGEM: pulando, a bola sobe da palma ate' acima da cabeca e
     * volta, no compasso do corpo — e' o lancamento, sem um segundo botao pra
     * ele. Sai do salto e nao de um relogio, entao quem pousar sem bater esta'
     * com ela de novo na mao, e pode pular outra vez.
     */
    const f = this.motor.fracaoDoSalto;
    if (f > 0) ancora.lerp(_ALTO_DA_VIAGEM, f * f * (3 - 2 * f));
  }

  /**
   * Quao aberto esta' o anel em volta da bola, de 1 (ela vem vindo) a 0 (bata
   * agora). Null: nao ha' toque a caminho. Ver `core/contato.ts`.
   *
   * No chao e' a mesma hora que o toque espera (`minhaHora`); no ar, dentro do
   * alcance, a qualidade que o `Hitter` vai cobrar. Nunca uma estimativa parecida:
   * um anel que promete uma conta e o jogo que faz outra e' pior que anel nenhum.
   *
   * Em dupla, so' na bola que e' MINHA: o anel e' o que diz "vai voce". Quem quiser
   * tomar a do parceiro chega antes dele, e ela muda de dono (`Dupla`).
   *
   * Mora aqui, e nao no `Human`, porque no online quem entrou na sala le' o
   * proprio lance por um `Fantoche`. Se ha' rally ou nao, quem chama e' que sabe.
   */
  get aberturaDoToque(): number | null {
    if (this.sacando || this.ball.presa || !this.hitter.pronto || !this.bolaEhMinha || !this.rally.podeTocar(this)) return null;
    const eu = this.motor;
    if (eu.noChao) {
      const hora = this.minhaHora();
      return hora && anelDaHora(hora.em);
    }
    if (this.hitter.alcanca(this.ball, eu.posicao)) {
      return aberturaDoAnel(this.hitter.qualidadeDoContato(this.ball, eu.posicao), 0);
    }
    const p = this.ball.posicao;
    const v = this.ball.velocidade;
    return aberturaDoAnel(-1, tempoAteOAlcance(
      p.x - eu.posicao.x, p.y - eu.posicao.y, p.z - eu.posicao.z,
      v.x - eu.velocidadeHorizontal.x, v.y - eu.velocidadeVertical, v.z - eu.velocidadeHorizontal.z,
    ));
  }

  /**
   * A bola que vem e' pra passar por cima da rede? Entao ela se pega mais alta. Ver
   * `CONTATO`.
   */
  protected get querAtacar(): boolean { return this.precisaCruzarARede(); }

  /** O meu toque nesta bola, com os pes no chao. O objeto e' reaproveitado: leia e largue. */
  protected minhaHora(): Hora | null {
    const { posicao: eu, velocidadeHorizontal: corro } = this.motor;
    const { posicao: p, velocidade: v } = this.ball;
    return horaDoToque(
      p.x - eu.x, p.y - eu.y, p.z - eu.z, v.x, v.y, v.z, corro.x, corro.z,
      this.querAtacar ? CONTATO.atacar : CONTATO.levantar, _hora,
    );
  }

  /** Direcao horizontal, em mundo, que aponta deste atleta pra rede. */
  direcaoParaRede(out: THREE.Vector3): THREE.Vector3 {
    return this.court.direcaoParaRede(this.side, out);
  }

  /** A bola esta' do meu lado da quadra? */
  protected bolaNoMeuLado(): boolean {
    return this.court.ladoDe(this.ball.posicao) === this.side;
  }

  /** E' o ultimo toque permitido? Entao a bola TEM que cruzar a rede. */
  protected precisaCruzarARede(): boolean {
    return this.rally.toquesDoLado(this.side) >= this.rally.maxToques - 1;
  }

  /**
   * Bate agora, ou deixa a bola chegar mais perto?
   *
   * `hitter.alcanca` responde "da' pra tocar", e o PRIMEIRO quadro em que ela
   * responde sim e' justamente o pior: a bola acabou de entrar no cilindro de
   * alcance, na ponta do braco, longe de qualquer mao. No chao quem diz o instante
   * bom e' `minhaHora`, e vale igual pra CPU e pro clique que ja' foi dado.
   *
   * No ar quase nao se espera: quem pulou pra cortar bate no alto, e esperar
   * significa ver a bola passar. So' o palmo que falta pra ela descer ate' a mao
   * (`acimaDaMao`). Deitado, sim: no peixinho o corpo ainda esta' indo pra bola, e
   * o quadro bom e' mais adiante no voo.
   */
  protected esperarPelaBola(): boolean {
    if (this.motor.mergulhando) return this.aindaChegando();
    // No ar, a bola que ainda sobe e' o passe do parceiro: a CPU deixa ela subir.
    if (!this.motor.noChao) return this.acimaDaMao() || (!this.ehHumano && this.ball.velocidade.y > 0);
    const hora = this.minhaHora();
    // Ela sobe e nao volta pra perto de mim: quem clicou quer agora, e a CPU corre atras.
    if (!hora) return !this.ehHumano && this.ball.velocidade.y > 0;
    return hora.em > MEIO_QUADRO;
  }

  /**
   * No ar, a bola ja' ao alcance mas ainda acima do braco esticado, e descendo.
   *
   * O alcance vai 40 cm alem da mao (`HIT.verticalReach`), e quem batia no primeiro
   * quadro dele batia no ar: a bola saia sem ninguem ter encostado. Sao uns 6
   * centesimos de espera, menos do que se sente no dedo.
   */
  private acimaDaMao(): boolean {
    const eu = this.motor;
    if (this.ball.posicao.y - eu.posicao.y <= HIT.maoNoAlto) return false;
    return this.ball.velocidade.y < eu.velocidadeVertical
      && this.hitter.qualidadeDoContato(this.ball, eu.posicao) >= AI.qualidadeParaBater;
  }

  /** No peixinho: a bola e o corpo ainda se aproximam, e ha' altura pra esperar. */
  private aindaChegando(): boolean {
    const eu = this.motor;
    if (this.hitter.qualidadeDoContato(this.ball, eu.posicao) >= MERGULHO.qualidadeParaBater) return false;
    const p = this.ball.posicao;
    const v = this.ball.velocidade;
    if (p.y - this.court.floorY <= MERGULHO.ultimaChance && v.y < 0) return false;
    return (p.x - eu.posicao.x) * (v.x - eu.velocidadeHorizontal.x)
      + (p.z - eu.posicao.z) * (v.z - eu.velocidadeHorizontal.z) < 0;
  }

  /** Perto da rede o bastante pra uma largada? */
  daPraLargar(): boolean {
    return Math.abs(this.court.distanciaAteRede(this.motor.posicao)) <= LARGADA.alcance;
  }

  /** Onde a largada cai: no lado da mira, e sempre curta. */
  protected alvoDaLargada(mira: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    this.court.paraLocal(mira, _local);
    _local.y = 0;
    _local.z = sinalDe(oposto(this.side)) * clamp(Math.abs(_local.z), LARGADA.perto, LARGADA.longe);
    return this.court.paraMundo(_local, out);
  }

  /**
   * Ponto de armacao no proprio campo, pra manchete e levantamento.
   *
   * O X acompanha a posicao do atleta (limitado a 75% da meia-largura, pra nao
   * armar em cima da linha) e a profundidade e' fixa por acao: a manchete sobe
   * mais atras, o levantamento mais perto da rede. Em dupla, quem manda e' onde o
   * parceiro esta' (`Dupla.alvoDeArmar`).
   */
  protected alvoDeArmacao(profundidade: number, out: THREE.Vector3): THREE.Vector3 {
    if (this.dupla) return this.dupla.alvoDeArmar(this, out);
    this.court.paraLocal(this.motor.posicao, _local);
    const normalizado = Math.max(-0.75, Math.min(0.75, _local.x / Math.max(0.01, this.court.halfWidth)));
    return this.court.pontoDaQuadra(this.side, normalizado, profundidade, out);
  }

  /** Alvo padrao no campo adversario, quando nao ha' mira resolvida. */
  protected alvoPadrao(out: THREE.Vector3): THREE.Vector3 {
    return this.court.pontoDaQuadra(oposto(this.side), 0, PLAYER.defaultAttackDepth, out);
  }

  dispose(): void {
    this.animador?.dispose();
    if (this.corpo) Corpos.descartar(this.corpo);
    this.visual.dispose();
  }
}
