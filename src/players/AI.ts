import * as THREE from 'three';
import { AI, AI_SKILL, ATHLETE, BALL, BLOQUEIO, HIT, LARGADA, MERGULHO, PLAYER, type AiSkill } from '../config';
import { clamp, randomInCircle } from '../core/math';
import { CORPO_PADRAO, fichaDe } from '../match/habilidade';
import type { Personagem } from '../match/personagens';
import { oposto, sinalDe } from '../world/Court';
import { Athlete } from './Athlete';
import { visualDePraia, type Visual } from './corpos';
import type { Acao } from './Hitter';

const _pouso = new THREE.Vector3();
const _julgado = new THREE.Vector3();
const _desejado = new THREE.Vector3();
const _paraOAlvo = new THREE.Vector3();
const _paraABola = new THREE.Vector3();
const _alvo = new THREE.Vector3();
const _direcao = new THREE.Vector3();
const _local = new THREE.Vector3();

/**
 * O oponente.
 *
 * Ele preve onde a bola cai, corre pra la' com um erro, arma e ataca. As
 * jogadas (bloqueio, largada, viagem, peixinho) sao SORTEIOS, com a chance de
 * cada um: o que ele le' do outro e' so' o que se ve' da quadra — se ele pulou,
 * e se esta' na rede ou no fundo.
 *
 * A dificuldade e' so' um punhado de numeros — tempo de reacao, erro de
 * posicao, erro de mira, chances. Nenhum deles e' trapaca: a IA usa
 * exatamente a mesma fisica de toque do humano, e erra por ter erro, nao por
 * ter regra propria.
 */
export class AIPlayer extends Athlete {
  private habilidade: AiSkill = AI_SKILL.normal;
  /**
   * A CPU sem nome tem um corpo qualquer, sorteado quando ela nasce. Sem isso
   * as quatro CPUs das quadras seriam o mesmo boneco repetido.
   */
  protected override visualPadrao: Visual = visualDePraia(Math.random);
  private alvoDeCorrida = new THREE.Vector3();
  private esperaDoSaque = 0;
  private esperaDeDecisao = 0;
  private querCortar = false;

  /**
   * Este toque fica em casa (armacao) ou cruza a rede (acabamento)?
   *
   * Antes disto existir a IA devolvia TUDO de primeira, sempre num balao alto
   * mirado no fundo do campo adversario. Contra um humano passava — ele ataca,
   * e o ataque termina o ponto. Entre dois bots nao passava: o balao sempre
   * chega, sempre e' alcancado e sempre volta. Medido, dava rally eterno, 0 a
   * 0 depois de dois minutos, e uma praia inteira de quadras congeladas.
   */
  private armando = false;
  /** Qual toque desta bola ja' foi lido (`Ball.toques`). Um toque novo e' uma bola nova. */
  private toqueLido = -1;

  /** Nesta posse do outro eu vou pra rede? E ja' estou na frente da bola dele? */
  private vaiBloquear = false;
  private naRede = false;
  /** Ha' quanto tempo estou vendo ele no ar, na rede. */
  private vendoElePular = 0;
  /** Se correndo nao der, eu me jogo nesta bola? */
  private podeMergulhar = false;
  /** Este saque e' pulando? */
  private deViagem = false;

  /**
   * Julguei que esta bola vai cair fora, e por isso NAO vou nela.
   *
   * Decidido junto com o resto da jogada, uma vez por bola lida — julgar fora e
   * mudar de ideia a cada quadro daria o pior dos dois mundos: a IA sairia do
   * lugar, voltaria, e ainda tocaria na bola no fim.
   */
  private deixarSair = false;

  /**
   * O erro de leitura desta bola, em metros. Um por bola, nao um por quadro.
   *
   * O alvo de corrida e' recalculado 12 vezes por segundo, e sortear o erro
   * junto o transformava em RUIDO: doze desvios aleatorios em torno do ponto
   * certo se cancelam, e a IA chegava exatamente onde a bola ia cair por mais
   * alto que fosse o `positionError`. Era por isso que dois bots dificeis
   * rebatiam pra sempre — nao por serem rapidos, mas por nao errarem nunca.
   *
   * Sorteado uma vez por bola lida, o erro vira o que deveria ser desde o
   * comeco: uma leitura errada, que se paga.
   */
  private readonly erroDeLeitura = new THREE.Vector2();

  /**
   * Quem este bot e'. Null e' a CPU sem nome, que joga na dificuldade do menu.
   *
   * Publico pra leitura: e' por ele que o `Game` sabe quais bots NAO devem
   * receber a dificuldade do menu — um personagem joga com a ficha dele, e o
   * menu mudando por baixo apagaria ela sem ninguem ver.
   */
  private _personagem: Personagem | null = null;
  get personagem(): Personagem | null { return this._personagem; }

  definirHabilidade(habilidade: AiSkill): void {
    this.habilidade = habilidade;
    this.hitter.ruidoDeMira = habilidade.aimError;
    this.hitter.defesa = habilidade.defesa;
  }

  /**
   * Vira um personagem do elenco, ou volta a ser a CPU sem nome.
   *
   * Tudo de uma vez, porque as quatro coisas andam juntas: o NOME (que o HUD e
   * os avisos leem), a CABECA (a habilidade), as PERNAS (corrida e pulo) e a
   * ROUPA. Uma delas esquecida daria o pior tipo de defeito — o VELOCISTA com
   * nome e cor certos correndo como qualquer um.
   */
  assumir(p: Personagem | null, semNome: AiSkill): void {
    this._personagem = p;
    if (p) {
      const ficha = fichaDe(p.notas);
      this.nome = p.nome;
      this.definirHabilidade(ficha.habilidade);
      this.motor.definirCorpo(ficha.corpo);
      this.vestir(p.visual);
    } else {
      this.nome = 'CPU';
      this.definirHabilidade(semNome);
      this.motor.definirCorpo(CORPO_PADRAO);
      this.vestir(null);
    }
  }

  override prepararSaque(): void {
    super.prepararSaque();
    this.esperaDoSaque = this.habilidade.serveDelay + (this.rally.valeOSet ? AI.respiroNoPontoDeJogo : 0);
    this.deViagem = Math.random() < this.habilidade.chanceDeViagem;
    this.alvoDeCorrida.copy(this.motor.posicao);
    this.esquecerAJogada();
  }

  override aoTerminarOPonto(): void {
    super.aoTerminarOPonto();
    this.alvoDeCorrida.copy(this.motor.posicao);
    this.esquecerAJogada();
  }

  private esquecerAJogada(): void {
    this.querCortar = false;
    this.armando = false;
    this.toqueLido = -1;
    this.deixarSair = false;
    this.vaiBloquear = false;
    this.naRede = false;
    this.podeMergulhar = false;
  }

  override update(dt: number): void {
    this.hitter.update(dt);
    this.hitter.estendido = this.motor.mergulhando;

    if (this.sacando) this.atualizarSaque(dt);
    else if (this.humor && !this.rally.rallyVivo) this.mostrarOHumor(dt);
    else {
      this.atualizarAlvoDeCorrida(dt);
      this.atualizarMovimento();
      this.pularNoBloqueio(dt);
      this.atualizarToque();
    }

    this.motor.update(dt);
    this.sincronizarVisual(dt);
  }

  /** Comemorando ou lamentando, ele fica onde esta', de frente pro outro lado. */
  private mostrarOHumor(dt: number): void {
    this.motor.moverPara(_direcao.set(0, 0, 0));
    this.motor.encarar(this.direcaoParaRede(_direcao));
    this.festejar(dt);
  }

  private atualizarSaque(dt: number): void {
    this.motor.moverPara(_direcao.set(0, 0, 0));
    this.motor.encarar(this.direcaoParaRede(_direcao));

    this.esperaDoSaque -= dt;
    if (this.esperaDoSaque > 0) return;

    if (this.deViagem) {
      if (this.motor.noChao) {
        this.motor.pular();
        return;
      }
      if (this.motor.velocidadeVertical > 0 && this.motor.fracaoDoSalto < AI.alturaDaViagem) return;
    }

    // De tras da linha, em linha reta, so' o fundo da quadra se alcanca com forca.
    this.escolherAlvoDeAtaque(_alvo, this.deViagem ? AI.attackDepthMax * 0.65 : AI.attackDepthMin);
    // A IA nao carrega: saca sempre com a mesma forca, a do SAQUE dela.
    if (this.hitter.sacar(this.ball, this.court, this, _alvo, this.habilidade.forcaDoSaque, 0, null, this.deViagem)) {
      this.esperaDoSaque = this.habilidade.serveDelay;
    }
  }

  /**
   * Pra onde correr.
   *
   * Se a bola vem pro meu campo, vou pra onde ela vai cair; senao, volto pra
   * posicao base. O erro de posicao entra aqui, uma vez por decisao — e nao a
   * cada quadro, senao ele vira tremor em vez de imprecisao.
   */
  private atualizarAlvoDeCorrida(dt: number): void {
    if (this.esperaDeDecisao > 0) {
      this.esperaDeDecisao -= dt;
      return;
    }

    /**
     * Tempo de reacao: logo depois do adversario bater, a IA ainda "nao viu".
     *
     * E' o que a torna bativel. Sem isso ela ja' esta' embaixo da bola no
     * instante do toque, e nao existe cortada que passe.
     */
    const meu = this.ball.ultimoTocador?.side === this.side;
    if (!meu && this.ball.tempoDesdeOToque < this.habilidade.reactionDelay) return;

    this.decidirAJogada();

    // Mesmo alvo do marcador: o centro da bola no contato, nao o chao.
    const emQuanto = this.ball.preverPouso(this.court.floorY + BALL.radius, _pouso);

    const vemPraMim = this.court.ladoDe(_pouso) === this.side || this.bolaNoMeuLado();
    this.naRede = !vemPraMim && this.irPraRede();
    if (!vemPraMim) {
      if (!this.naRede) this.court.posicaoDeSpawn(this.side, this.alvoDeCorrida);
      this.querCortar = false;
      return;
    }

    /**
     * Vai cair fora? Entao nao e' minha.
     *
     * A LEITURA e' que erra, nao a conta: o julgamento sai do pouso previsto
     * mais o mesmo erro de leitura que ela ja' usa pra correr, e so' conta como
     * fora se passar da margem da dificuldade. Julgar pela previsao exata daria
     * um juiz de linha perfeito, que e' pior que um que salva tudo.
     *
     * Bola que EU toquei nao se julga: um levantamento meu que sobra pra fora
     * ainda e' meu problema, e largar ele seria largar a jogada inteira.
     */
    if (this.deixarSair) {
      this.court.posicaoDeSpawn(this.side, this.alvoDeCorrida);
      this.querCortar = false;
      this.esperaDeDecisao = AI.decisionCooldown;
      return;
    }

    _desejado.set(_pouso.x + this.erroDeLeitura.x, 0, _pouso.z + this.erroDeLeitura.y);
    this.court.limitarArea(_desejado, this.side, this.alvoDeCorrida);
    this.talvezMergulhar(emQuanto);

    // Bola alta e perto da rede: vale tentar uma cortada. Armando, nao: quem
    // arma toca pra cima e fica no chao.
    const pertoDaRede = Math.abs(this.court.distanciaAteRede(this.alvoDeCorrida)) < this.court.halfLength * 0.45;
    const bolaAlta = this.ball.posicao.y > this.court.netTopY + 0.4;

    // Se a bola que vem e' o MEU proprio levantamento, a cortada nao e' um
    // sorteio: foi pra isso que ela subiu.
    const eOMeuLevantamento = this.rally.toquesDoLado(this.side) > 0;
    this.querCortar = !this.armando && pertoDaRede && bolaAlta
      && (eOMeuLevantamento || Math.random() < this.habilidade.spikeChance);

    this.esperaDeDecisao = AI.decisionCooldown;
  }

  /**
   * O bloqueio: pra frente da bola do outro, colado na rede.
   *
   * So' quando ela vai DESCER perto da rede, que e' de onde se corta. O lugar
   * sai da bola e nao do corpo dele: e' a bola que ele vai buscar.
   *
   * E' uma aposta, e e' por isso que tem chance: quem sobe na rede deixa o
   * campo inteiro atras. Bater em volta das maos ou largar por cima delas e' a
   * resposta, e as duas valem ponto.
   */
  private irPraRede(): boolean {
    if (!this.vaiBloquear || !this.rally.rallyVivo) return false;

    this.ball.preverPouso(this.court.floorY + HIT.spikeMinHeight + ATHLETE.jumpHeight, _alvo);
    this.court.paraLocal(_alvo, _local);
    if (Math.abs(_local.z) > AI.bloqueio.perto) return false;

    const x = clamp(_local.x + this.erroDeLeitura.x * 0.5, -this.court.halfWidth, this.court.halfWidth);
    _local.set(x, 0, sinalDe(this.side) * AI.bloqueio.daRede);
    this.court.paraMundo(_local, this.alvoDeCorrida);
    return true;
  }

  /** Na rede, pula quando ELE pula: a reacao e' ao corpo, que da' pra ver saindo do chao. */
  private pularNoBloqueio(dt: number): void {
    const ele = this.adversario;
    const vendo = this.naRede && ele !== null && !ele.motor.noChao && !ele.motor.mergulhando;
    this.vendoElePular = vendo ? this.vendoElePular + dt : 0;
    if (!vendo || !this.motor.noChao) return;
    if (Math.abs(this.court.distanciaAteRede(this.motor.posicao)) > BLOQUEIO.distancia) return;
    if (this.vendoElePular >= this.habilidade.reactionDelay * AI.bloqueio.reacao) this.motor.pular();
  }

  /**
   * O peixinho: a bola cai ja', e correndo nao da'.
   *
   * Vale o que vale pra voce — depois ele fica caido, e uma segunda bola rapida
   * o encontra no chao.
   */
  private talvezMergulhar(emQuanto: number): void {
    if (!this.podeMergulhar || !this.rally.rallyVivo || !this.motor.noChao || !this.motor.livre) return;
    if (emQuanto > AI.mergulho.cedo || emQuanto < AI.mergulho.tarde) return;

    _paraOAlvo.subVectors(_desejado, this.motor.posicao);
    _paraOAlvo.y = 0;
    const falta = _paraOAlvo.length();
    if (falta <= HIT.reachRadius + ATHLETE.moveSpeed * emQuanto) return;
    if (falta > MERGULHO.impulso * emQuanto + AI.mergulho.folga) return;
    this.podeMergulhar = false;
    this.motor.mergulhar(_paraOAlvo);
  }

  /**
   * Armar ou acabar — decidido UMA vez por posse, nao a cada decisao.
   *
   * O alvo de corrida e' recalculado a cada 0,08 s; sortear aqui dentro faria
   * a intencao piscar entre um quadro e outro, e o toque sairia com a moeda
   * que caiu no ultimo instante. A contagem de toques do lado zera quando a
   * bola cruza a rede, entao ela serve de relogio da posse: uma decisao por
   * valor novo.
   */
  private decidirAJogada(): void {
    /**
     * Uma decisao por TOQUE, e nao por contagem de toques do meu lado.
     *
     * A contagem zera quando a bola cruza a rede, entao ela vale 0 durante a
     * posse inteira do adversario E no comeco da minha. Decidir por ela fazia a
     * jogada ser resolvida enquanto a bola ainda estava do outro lado — e nunca
     * mais revista. Pro julgamento de bola fora isso e' fatal: a previsao de
     * pouso naquele instante apontava pra quadra do adversario, entao a resposta
     * era sempre "esta' dentro", e a IA ia buscar tudo.
     *
     * O toque do adversario e' o instante em que a bola passa a ser legivel: e'
     * de la' que sai a trajetoria inteira.
     *
     * E e' o TOQUE, contado na bola, e nao QUEM tocou: quem passa, levanta e
     * corta e' a mesma pessoa tres vezes. Pelo tocador, a leitura era feita no
     * passe dele e nunca mais — a cortada que ia sair um metro ja' tinha sido
     * julgada "dentro" quando ainda era um passe.
     */
    if (this.ball.toques === this.toqueLido) return;
    this.toqueLido = this.ball.toques;

    const toques = this.rally.toquesDoLado(this.side);
    randomInCircle(this.habilidade.positionError, this.erroDeLeitura);
    this.armando = toques === 0
      && this.rally.rallyVivo
      && !this.precisaCruzarARede()
      && Math.random() < this.habilidade.chanceDeArmar;

    // Bola que EU toquei nao se julga: um levantamento meu que sobra pra fora
    // ainda e' meu problema, e largar ele seria largar a jogada inteira.
    const minha = this.ball.ultimoTocador?.side === this.side;
    this.deixarSair = !minha && this.rally.rallyVivo && this.vaiCairFora();

    this.podeMergulhar = Math.random() < this.habilidade.chanceDeMergulhar;
    // Bloquear se decide no PRIMEIRO toque dele, e vale a posse toda: sorteado a
    // cada toque, ele iria ate' a rede no passe e desistiria no levantamento.
    const dele = this.rally.toquesDoLado(oposto(this.side));
    if (dele <= 1) this.vaiBloquear = dele === 1 && Math.random() < this.habilidade.chanceDeBloquear;
  }

  /** O pouso previsto, lido COM erro, cai fora das linhas por uma margem? */
  private vaiCairFora(): boolean {
    this.ball.preverPouso(this.court.floorY + BALL.radius, _pouso);
    _julgado.set(_pouso.x + this.erroDeLeitura.x, _pouso.y, _pouso.z + this.erroDeLeitura.y);

    return this.court.distanciaParaFora(_julgado) > this.habilidade.margemDeFora;
  }

  private atualizarMovimento(): void {
    _paraOAlvo.subVectors(this.alvoDeCorrida, this.motor.posicao);
    _paraOAlvo.y = 0;

    if (_paraOAlvo.length() <= AI.arriveThreshold) this.motor.moverPara(_direcao.set(0, 0, 0));
    else this.motor.moverPara(_paraOAlvo.normalize());

    if (this.bolaNoMeuLado()) {
      _paraABola.subVectors(this.ball.posicao, this.motor.posicao);
      this.motor.encarar(_paraABola);
    } else {
      this.motor.encarar(this.direcaoParaRede(_paraABola));
    }
  }

  private atualizarToque(): void {
    if (!this.rally.rallyVivo) return;
    if (!this.bolaNoMeuLado()) return;
    if (!this.hitter.pronto) return;

    if (this.querCortar && this.motor.noChao && this.devePularAgora()) {
      this.motor.pular();
    }

    if (this.deixarSair) return;
    if (!this.hitter.alcanca(this.ball, this.motor.posicao)) return;
    if (this.esperarPelaBola()) return;

    // De peixinho, o que der pra manter em casa fica em casa: quem esta' no chao
    // nao ataca, e devolver de graca e' dar a bola boa pro outro.
    const armar = this.armando || (!this.motor.livre && !this.precisaCruzarARede());
    const acao = this.escolherToque();
    if (armar) this.alvoDeArmacao(PLAYER.setSetupDepth, _alvo);
    else if (acao === 'largada') this.escolherAlvoDaLargada(_alvo);
    else this.escolherAlvoDeAtaque(_alvo);

    // A IA nao carrega: bate sempre com a forca da dificuldade. Mesma fisica
    // do humano, mesma funcao — o que muda e' o numero.
    if (this.hitter.bater(this.ball, this.court, this, acao, _alvo, this.motor.posicao, this.habilidade.attackForce)) {
      this.querCortar = false;
      this.armando = false;
    }
  }

  /**
   * O toque, dado o que se quer fazer com a bola.
   *
   * O contexto (altura da bola, pes no chao ou nao) decide quase tudo — e' a
   * mesma funcao do humano. Desvios:
   *
   * - acabando, de pe', com a bola na altura das maos, o contexto diria
   *   `levantamento`, e levantamento mirado no fundo do campo adversario e' o
   *   balao lento que nunca termina ponto. Ali cabe `ataque`: a mesma batida de
   *   pe' que o jogador da' segurando o botao;
   * - na cortada, a SUPER quando o medidor encheu, ou a largada.
   */
  private escolherToque(): Acao {
    if (!this.motor.livre) return 'manchete';
    const acao = this.hitter.escolherAcao(this.ball, this.motor.posicao, this.motor.noChao);
    if (this.armando) return acao;
    if (acao === 'levantamento') return 'ataque';
    if (acao !== 'cortada') return acao;

    // Nem sempre: quem crava fraco acerta menos vezes o tempo dela.
    if (this.energia >= 1 && Math.random() < 0.35 + 0.65 * this.habilidade.attackForce) return 'super';
    return this.daPraLargar() && Math.random() < this.chanceDeLargarAgora() ? 'largada' : 'cortada';
  }

  /** A chance dele, mais alta quando o outro esta' vendido: no ar na rede, ou plantado no fundo. */
  private chanceDeLargarAgora(): number {
    const base = this.habilidade.chanceDeLargada;
    const ele = this.adversario;
    if (!ele) return base;
    const daRede = Math.abs(this.court.distanciaAteRede(ele.posicao));
    const vezes = !ele.motor.noChao && daRede < BLOQUEIO.distancia * 2 ? AI.largada.contraBloqueio
      : daRede > AI.largada.fundo ? AI.largada.contraFundo
      : 1;
    return Math.min(AI.largada.teto, base * vezes);
  }

  /** Curta, e do lado em que o outro NAO esta'. */
  private escolherAlvoDaLargada(out: THREE.Vector3): THREE.Vector3 {
    this.court.paraLocal(this.adversario?.posicao ?? this.motor.posicao, _local);
    const foge = _local.x > 0 ? -1 : 1;
    const longe = LARGADA.perto + Math.random() * (LARGADA.longe - LARGADA.perto);
    _local.set(foge * this.court.halfWidth * (0.35 + Math.random() * 0.45), 0, sinalDe(oposto(this.side)) * longe);
    return this.court.paraMundo(_local, out);
  }

  /** Pula quando a bola ja' esta' em cima dele e alta o bastante pra virar ataque. */
  private devePularAgora(): boolean {
    const dx = this.ball.posicao.x - this.motor.posicao.x;
    const dz = this.ball.posicao.z - this.motor.posicao.z;
    if (Math.hypot(dx, dz) > 1.3 * 1.4) return false;

    const dy = this.ball.posicao.y - this.motor.posicao.y;
    return dy > 1.75 * 0.9 && dy < 2.7 + 0.9;
  }

  /** Um ponto aleatorio do campo adversario, longe das linhas. */
  private escolherAlvoDeAtaque(out: THREE.Vector3, minima: number = AI.attackDepthMin): THREE.Vector3 {
    const x = -0.72 + Math.random() * 1.44;
    const profundidade = minima + Math.random() * (AI.attackDepthMax - minima);

    this.court.pontoDaQuadra(oposto(this.side), x, profundidade, out);
    return this.court.limitarMira(out, oposto(this.side), 0.5, out);
  }
}
