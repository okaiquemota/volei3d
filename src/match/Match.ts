import * as THREE from 'three';
import { MATCH } from '../config';
import type { Ball, Tocador } from '../ball/Ball';
import type { EstadoDoRally } from '../players/Athlete';
import type { Acao } from '../players/Hitter';
import { oposto, type Court, type Side } from '../world/Court';
import { Estatisticas, type Virada } from './estatisticas';
import { destaqueDoPonto, golpeQueMatou, type Destaque } from './jogadas';

export type EstadoDaPartida = 'parada' | 'esperandoSaque' | 'rally' | 'intervalo' | 'acabou';

/** Por que o ponto aconteceu. Vira texto no HUD. */
export type MotivoDoPonto = 'BOLA NO CHAO' | 'BOLA FORA' | 'QUATRO TOQUES' | 'DEMOROU NO SAQUE';

/**
 * Quem tem `meus` pontos, contra `dele`, ja' ganhou um set de `alvo`?
 *
 * Fora da classe porque a pergunta tambem se faz sobre um placar que ainda nao
 * existe — "se ele fizer o proximo, acaba?" — e por quem nem tem partida, que e'
 * o visitante do online: ele so' tem o placar que chegou pela rede.
 */
export function fechouOSet(meus: number, dele: number, alvo: number): boolean {
  // O teto existe pra uma partida no 24 a 24 nao virar eterna.
  const teto = MATCH.hardCap > 0 ? alvo + (MATCH.hardCap - MATCH.pointsToWin) : 0;
  if (teto > 0 && meus >= teto) return true;
  if (meus < alvo) return false;
  if (!MATCH.winByTwo) return true;
  return meus - dele >= 2;
}

/**
 * De quem e' o ponto de jogo: quem fecha o set se fizer o proximo.
 *
 * `ambos` existe de verdade, e so' no teto: no 24 a 24 de um set de 15, o
 * proximo ponto acaba o jogo pra qualquer lado.
 */
export function pontoDeJogo(home: number, away: number, alvo: number): Side | 'ambos' | null {
  if (fechouOSet(home, away, alvo) || fechouOSet(away, home, alvo)) return null;
  const doHome = fechouOSet(home + 1, away, alvo);
  const doAway = fechouOSet(away + 1, home, alvo);
  if (doHome && doAway) return 'ambos';
  return doHome ? 'home' : doAway ? 'away' : null;
}

/** O minimo que a partida precisa saber sobre um atleta. Um ou dois de cada lado. */
export interface AtletaDaPartida {
  readonly side: Side;
  readonly nome: string;
  readonly ancoraDeSaque: THREE.Object3D;
  prepararSaque(): void;
  aoComecarORally(): void;
  /** Hora de voltar pra base. `parceiroSaca`: o saque que vem e' do parceiro deste atleta. */
  aoTerminarOPonto(parceiroSaca: boolean): void;
  /** Placar zerado: o que o atleta guardou da partida anterior nao vale mais. */
  aoComecarAPartida?(): void;
}

/** Tudo que se diz de um ponto. */
export interface Ponto {
  lado: Side;
  motivo: MotivoDoPonto;
  /** O nome do ponto quando o golpe foi que matou a bola, ou null. */
  destaque: Destaque | null;
  /** O que ele fez com o jogo (EMPATOU, VIROU O JOGO...), ou null. */
  virada: Virada | null;
}

export interface EventosDaPartida {
  placarMudou?(home: number, away: number): void;
  saqueMudou?(lado: Side): void;
  pontoFeito?(ponto: Ponto): void;
  partidaAcabou?(vencedor: Side): void;
  estadoMudou?(estado: EstadoDaPartida): void;
}

/**
 * As regras: placar, saque, contagem de toques e fim de jogo.
 *
 * Cuida de UMA partida em UMA quadra, recebida por injecao. Nao tem estado
 * global nem singleton, e nao sabe como a cena foi montada — instanciar um por
 * quadra, num mundo aberto, seria imediato.
 *
 * Nao importa nada de render: e' logica pura e testavel sem navegador.
 */
export class Match implements EstadoDoRally {
  private homeScore = 0;
  private awayScore = 0;
  private toquesHome = 0;
  private toquesAway = 0;

  private sacador: Side = 'home';
  /** Quem esta' em quadra, por lado: um, ou a dupla. O primeiro e' quem abre o saque. */
  private readonly times: Record<Side, AtletaDaPartida[]>;
  /**
   * A vez de sacar de cada lado. Quem faz o ponto sacando continua sacando; quem
   * TOMA o saque passa a vez pro parceiro. E' a regra da praia, e e' o que faz os
   * dois sacarem.
   */
  private readonly vez: Record<Side, number> = { home: 0, away: 0 };
  private ladoDaBola: Side = 'home';
  private estado: EstadoDaPartida = 'parada';
  private tempoDeIntervalo = 0;
  /**
   * Quem saca ja' esta' no lugar, com a bola? O intervalo espera por isto, ate' um limite
   * (`MATCH.esperaPeloSacador`). Quem liga e' a arena; sem ninguem, vale so' o relogio.
   */
  prontoPraSacar: (() => boolean) | null = null;
  /** Segundos que restam pro sacador bater. Vale so' em 'esperandoSaque'. */
  private tempoDeSaque = 0;

  /**
   * Um rally marca UM ponto. Sem esta trava, a bola que quica duas vezes no
   * chao dentro da quadra marcaria dois — e o placar andaria sozinho.
   */
  private pontoResolvido = false;

  /**
   * O rally contado pro NOME do ponto (`destaqueDoPonto`): a ultima acao de cada
   * lado, quantos toques o outro deu depois dela, e quantas vezes a bola cruzou
   * a rede. Nao entra em regra nenhuma.
   */
  private readonly ultimaAcao: Record<Side, Acao | null> = { home: null, away: null };
  private readonly respostas: Record<Side, number> = { home: 0, away: 0 };
  private travessias = 0;

  vencedor: Side | null = null;

  /** Os numeros da partida, pra tela do fim. */
  readonly numeros = new Estatisticas();
  /** O ultimo ponto, ou null antes do primeiro. */
  ultimoPonto: Ponto | null = null;

  /**
   * Ate' quantos pontos vai ESTA partida. O amistoso deixa escolher (7, 11 ou
   * 15); o circuito e as quadras de bots ficam no `MATCH.pointsToWin`.
   *
   * O teto acompanha: `MATCH.hardCap` e' escrito pro set de 15, e o que vale
   * dele e' a FOLGA (10 pontos alem do alvo). Num set de 7 com teto fixo em 25,
   * o 2-de-vantagem poderia esticar um amistoso curto ate' virar um longo.
   */
  pontosParaVencer: number = MATCH.pointsToWin;

  constructor(
    private court: Court,
    private ball: Ball,
    home: AtletaDaPartida,
    away: AtletaDaPartida,
    readonly eventos: EventosDaPartida = {},
  ) {
    this.times = { home: [home], away: [away] };
    this.ball.aoTocarOChao = (tipo, ponto) => this.aoTocarOChao(tipo, ponto);
  }

  // ---- EstadoDoRally ---------------------------------------------------
  get maxToques(): number { return MATCH.maxTouches; }
  get rallyVivo(): boolean { return this.estado === 'rally'; }
  get emJogo(): boolean { return this.estado === 'rally' || this.estado === 'esperandoSaque'; }
  get valeOSet(): boolean { return pontoDeJogo(this.homeScore, this.awayScore, this.pontosParaVencer) !== null; }

  toquesDoLado(lado: Side): number {
    return lado === 'home' ? this.toquesHome : this.toquesAway;
  }

  /**
   * Este atleta pode encostar na bola agora?
   *
   * Em dupla ninguem toca duas vezes seguidas (menos depois de bloquear), e o
   * saque que bateu na rede e voltou nao se joga. Nenhuma das duas e' falta aqui:
   * o toque simplesmente nao sai, e a bola segue. Perder o ponto por um clique a
   * mais no meio do rally ensinaria a nao clicar.
   */
  podeTocar(quem: Tocador): boolean {
    const acao = this.ultimaAcao[quem.side];
    if ((acao === 'saque' || acao === 'viagem') && this.respostas[quem.side] === 0) return false;
    if (this.times[quem.side].length < 2) return true;
    return this.ball.ultimoTocador !== quem || acao === 'bloqueio';
  }

  // ---- leitura ---------------------------------------------------------
  get placar(): { home: number; away: number } {
    return { home: this.homeScore, away: this.awayScore };
  }
  get quemSaca(): Side { return this.sacador; }
  /** O atleta com a bola na mao, ou o que vai sacar se o ponto comecasse agora. */
  get atletaDoSaque(): AtletaDaPartida {
    const time = this.times[this.sacador];
    return time[this.vez[this.sacador] % time.length]!;
  }
  get estadoAtual(): EstadoDaPartida { return this.estado; }

  /** No intervalo, quanto falta pro proximo saque valer. */
  get segundosPraSacar(): number {
    return this.estado === 'intervalo' ? Math.max(0, this.tempoDeIntervalo) : 0;
  }

  /** Segundos restantes pro saque, ou null fora da espera. O HUD le' daqui. */
  get segundosParaSacar(): number | null {
    return this.estado === 'esperandoSaque' ? Math.max(0, this.tempoDeSaque) : null;
  }

  /**
   * Troca quem joga de um lado.
   *
   * Existe pra um humano ocupar o lugar de um bot sem derrubar a partida: o
   * placar, o saque e a contagem de toques continuam de pe'. O atleta novo
   * assume no proximo saque, e ate' la' fica onde nasceu.
   */
  trocarAtleta(lado: Side, quem: AtletaDaPartida, posto = 0): void {
    this.times[lado][posto] = quem;
  }

  /** Um ou dois deste lado. Quem ja' estava em quadra continua onde esta'. */
  escalar(lado: Side, atletas: readonly AtletaDaPartida[]): void {
    this.times[lado].splice(0, this.times[lado].length, ...atletas);
  }

  private cada(f: (a: AtletaDaPartida) => void): void {
    this.times.home.forEach(f);
    this.times.away.forEach(f);
  }

  /** Zera tudo e comeca a partida. */
  comecar(): void {
    this.homeScore = 0;
    this.awayScore = 0;
    this.vencedor = null;
    this.numeros.zerar();
    this.ultimoPonto = null;
    this.sacador = 'home';
    // O primeiro saque de cada lado e' do primeiro da lista: o de casa ja' esta'
    // na vez, e o de fora chega nela tomando o saque.
    this.vez.home = 0;
    this.vez.away = this.times.away.length - 1;
    this.cada((a) => a.aoComecarAPartida?.());

    // Sair de "acabou" ANTES de sacar: iniciarSaque recusa nesse estado, e o
    // botao de jogar novamente ficaria sem efeito.
    this.mudarEstado('parada');

    this.avisarPlacar();
    this.iniciarSaque();
  }

  /**
   * Para a partida aqui, com um vencedor: alguem desistiu no meio.
   *
   * Sem evento nenhum: quem chama ja' sabe que acabou. O que nao pode sobrar e' a
   * bola na mao de um sacador que nao vai mais sacar.
   */
  encerrar(vencedor: Side): void {
    this.vencedor = vencedor;
    this.cada((a) => a.aoComecarORally());
    this.ball.soltar();
    this.mudarEstado('acabou');
  }

  update(dt: number): void {
    if (this.estado === 'intervalo') {
      this.tempoDeIntervalo -= dt;
      if (this.tempoDeIntervalo > 0) return;
      const pronto = this.prontoPraSacar?.() ?? true;
      if (pronto || this.tempoDeIntervalo <= -MATCH.esperaPeloSacador) this.iniciarSaque();
      return;
    }

    /**
     * O relogio do saque.
     *
     * Sem ele, quem esta' perdendo simplesmente nao saca — e nao ha' nada no
     * jogo que o obrigue. E' a mesma razao pela qual a regra existe no volei de
     * verdade, onde o sacador tem 8 segundos depois do apito.
     */
    if (this.estado === 'esperandoSaque') {
      this.tempoDeSaque -= dt;
      if (this.tempoDeSaque <= 0) this.darPonto(oposto(this.sacador), 'DEMOROU NO SAQUE');
      return;
    }

    if (this.estado !== 'rally') return;

    this.acompanharCruzamentoDaRede();
  }

  /**
   * Cada vez que a bola cruza a rede, a contagem de toques recomeca.
   *
   * E' por CRUZAMENTO, nao por toque: e' o cruzamento que devolve a posse, e
   * um lado pode dar seus tres toques em qualquer ordem antes disso.
   */
  private acompanharCruzamentoDaRede(): void {
    const atual = this.court.ladoDe(this.ball.posicao);
    if (atual === this.ladoDaBola) return;

    this.ladoDaBola = atual;
    this.toquesHome = 0;
    this.toquesAway = 0;
    this.travessias++;
  }

  private iniciarSaque(): void {
    if (this.estado === 'acabou') return;

    this.toquesHome = 0;
    this.toquesAway = 0;
    this.pontoResolvido = false;
    this.ladoDaBola = this.sacador;
    this.tempoDeSaque = MATCH.tempoLimiteDeSaque;
    this.ultimaAcao.home = null;
    this.ultimaAcao.away = null;
    this.respostas.home = 0;
    this.respostas.away = 0;
    this.travessias = 0;

    const sacador = this.atletaDoSaque;
    sacador.prepararSaque();
    this.cada((a) => { if (a !== sacador) a.aoTerminarOPonto(a.side === sacador.side); });

    this.ball.esquecerToques();
    this.ball.prender(sacador.ancoraDeSaque);

    this.mudarEstado('esperandoSaque');
    this.eventos.saqueMudou?.(this.sacador);
  }

  /**
   * Registra um toque. Chamado pelo Game depois que um atleta bate na bola.
   *
   * Fica aqui, e nao num callback da bola, porque a bola nao deve saber o que
   * e' um saque nem o que e' o quarto toque.
   *
   * O BLOQUEIO nao conta toque, e zera a contagem dos dois: quem atacou e levou
   * a bola de volta tem tres toques de novo, e quem bloqueou tambem.
   *
   * `qualidade` so' entra nos numeros do fim. A velocidade tambem, e essa sai da
   * bola: quem chama ja' bateu nela.
   */
  registrarToque(lado: Side, acao: Acao | null = null, qualidade = 1): void {
    if (this.estado === 'esperandoSaque') {
      // So' o lado que saca inicia o rally. Um toque do outro lado antes disso
      // e' ruido, nao jogada.
      if (lado !== this.sacador) return;

      this.anotar(lado, acao, qualidade);
      this.ladoDaBola = this.sacador;
      this.toquesHome = 0;
      this.toquesAway = 0;
      this.mudarEstado('rally');

      this.cada((a) => a.aoComecarORally());
      return;
    }

    if (this.estado !== 'rally') return;

    this.anotar(lado, acao, qualidade);
    if (acao === 'bloqueio') {
      this.toquesHome = 0;
      this.toquesAway = 0;
      return;
    }

    const toques = lado === 'home' ? ++this.toquesHome : ++this.toquesAway;
    if (toques > MATCH.maxTouches) this.darPonto(oposto(lado), 'QUATRO TOQUES');
  }

  private anotar(lado: Side, acao: Acao | null, qualidade: number): void {
    this.numeros.toque(lado, acao, qualidade, this.ball.velocidade.length());
    this.ultimaAcao[lado] = acao;
    this.respostas[lado] = 0;
    this.respostas[oposto(lado)]++;
  }

  private aoTocarOChao(tipo: 'chao' | 'fora', ponto: THREE.Vector3): void {
    if (this.estado !== 'rally') return;

    if (tipo === 'chao') {
      // Dentro das linhas: o ponto e' de quem NAO tem esse lado.
      this.darPonto(oposto(this.court.ladoDe(ponto)), 'BOLA NO CHAO');
      return;
    }

    // Fora: o ponto e' de quem NAO tocou por ultimo. Sem toque nenhum (saque
    // direto pra fora), e' de quem recebe.
    const ultimo = this.ball.ultimoTocador?.side ?? null;
    this.darPonto(ultimo ? oposto(ultimo) : oposto(this.sacador), 'BOLA FORA');
  }

  private darPonto(lado: Side, motivo: MotivoDoPonto): void {
    if (this.pontoResolvido) return;
    this.pontoResolvido = true;

    if (lado === 'home') this.homeScore++;
    else this.awayScore++;

    const lance = { acao: this.ultimaAcao[lado], respostas: this.respostas[lado], travessias: this.travessias };
    this.ultimoPonto = {
      lado, motivo, destaque: destaqueDoPonto(lance),
      virada: this.numeros.ponto(lado, golpeQueMatou(lance), this.venceu(lado)),
    };

    this.avisarPlacar();
    this.eventos.pontoFeito?.(this.ultimoPonto);

    // Rally point: quem faz o ponto passa a sacar.
    if (this.sacador !== lado) this.vez[lado] = (this.vez[lado] + 1) % this.times[lado].length;
    this.sacador = lado;

    if (this.venceu(lado)) {
      this.vencedor = lado;
      this.mudarEstado('acabou');
      this.eventos.partidaAcabou?.(lado);
      return;
    }

    this.tempoDeIntervalo = Math.max(0.2, MATCH.pointBreak);
    this.mudarEstado('intervalo');
  }

  private venceu(lado: Side): boolean {
    return lado === 'home'
      ? fechouOSet(this.homeScore, this.awayScore, this.pontosParaVencer)
      : fechouOSet(this.awayScore, this.homeScore, this.pontosParaVencer);
  }

  private mudarEstado(valor: EstadoDaPartida): void {
    if (this.estado === valor) return;
    this.estado = valor;
    this.eventos.estadoMudou?.(valor);
  }

  private avisarPlacar(): void {
    this.eventos.placarMudou?.(this.homeScore, this.awayScore);
  }
}

/**
 * Desfaz o no' entre o Match e os atletas.
 *
 * O Match precisa dos atletas pra saber quem saca; os atletas precisam do
 * estado do rally pra saber se podem tocar. Um depende do outro no construtor.
 *
 * Esta ligacao nasce vazia, e' passada aos atletas e aponta pro Match assim que
 * ele existe. Antes disso responde "rally parado, zero toques", que e'
 * exatamente a verdade naquele instante.
 */
export class LigacaoDoRally implements EstadoDoRally {
  match: Match | null = null;
  /** No navegador de quem entrou numa sala a partida daqui nao roda: quem diz se ha' jogo e' a foto. */
  emJogoLa: boolean | null = null;

  toquesDoLado(lado: Side): number {
    return this.match?.toquesDoLado(lado) ?? 0;
  }

  podeTocar(quem: Tocador): boolean { return this.match?.podeTocar(quem) ?? true; }

  get maxToques(): number { return MATCH.maxTouches; }
  get rallyVivo(): boolean { return this.match?.rallyVivo ?? false; }
  get emJogo(): boolean { return this.emJogoLa ?? this.match?.emJogo ?? false; }
  get valeOSet(): boolean { return this.match?.valeOSet ?? false; }
}
