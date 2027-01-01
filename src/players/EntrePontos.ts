import * as THREE from 'three';
import { COURT, INTERVALO, REDE } from '../config';
import type { Ball } from '../ball/Ball';
import { arcoPorTempo, corrigirArrasto, ondeCruzaARede } from '../core/ballistics';
import { clamp } from '../core/math';
import type { AtletaDaPartida, Match } from '../match/Match';
import type { Court, Side } from '../world/Court';
import type { Athlete } from './Athlete';
import { BOLA_NA_MAO } from './buildAthlete';
import type { Dupla } from './Dupla';

/**
 * O que os corpos fazem entre um ponto e o proximo saque: reagem, a dupla bate as maos,
 * cada um volta ANDANDO pro lugar, e a bola volta pra mao de quem saca.
 *
 * Antes eles reagiam parados e, dois segundos depois, apareciam no lugar — um corte de
 * cena a cada ponto, com a camera parada em cima dele.
 *
 * Aqui so' se decide pra onde cada um vai, e quando. Quem anda e' o corpo, com as pernas
 * de sempre (`Athlete.andarSozinho`), e quem esta' jogando manda no dele: segurando um
 * direcional, ele vai pra onde quiser. So' nao na hora de ir sacar, que a partida espera
 * por isso.
 */

type Fase = 'nada' | 'indo' | 'batendo' | 'feito';

/** Dois parceiros indo bater as maos. */
interface Encontro {
  fase: Fase;
  /** Segundos desde que os dois chegaram. */
  ha: number;
  bateu: boolean;
  /** Onde fica cada um, e onde as maos se encontram. */
  readonly lugares: readonly [THREE.Vector3, THREE.Vector3];
  readonly maos: THREE.Vector3;
  /** Do primeiro pro segundo. */
  readonly rumo: THREE.Vector3;
}

const _lugar = new THREE.Vector3();
const _olhar = new THREE.Vector3();
const _mao = new THREE.Vector3();
const _de = new THREE.Vector3();
const _para = new THREE.Vector3();
const _velocidade = new THREE.Vector3();
const _cruza = new THREE.Vector3();
const _lado = new THREE.Vector3();
const _PARADO = new THREE.Vector3();

/**
 * Onde a mao direita encontra a do parceiro: a este tanto pra direita e pra frente de cada
 * corpo, nesta altura. Um ombro na frente do outro, e nao um rosto: com os dois no mesmo
 * eixo, a mao de um tapava a cara do outro.
 */
const MAO = { lado: 0.19, frente: 0.42, altura: 1.8 } as const;
/** Quem chega andando para este tanto (m) antes do lugar: a folga de `Athlete.andarSozinho`. */
const PARA_ANTES = 0.13;

const distancia = (a: Athlete, lugar: THREE.Vector3): number => Math.hypot(lugar.x - a.posicao.x, lugar.z - a.posicao.z);

const novoEncontro = (): Encontro => ({
  fase: 'nada', ha: 0, bateu: false,
  lugares: [new THREE.Vector3(), new THREE.Vector3()], maos: new THREE.Vector3(), rumo: new THREE.Vector3(),
});

/**
 * Um atleta, `ha` segundos depois do ponto, com `falta` pro saque: reage parado, e depois
 * vai pro lugar dele. Sozinha porque quem entrou numa sala online anda com o proprio corpo,
 * e nao tem partida nenhuma do lado dele.
 */
export function levarProLugar(a: Athlete, vaiSacar: boolean, saqueNosso: boolean, ha: number, falta: number): void {
  a.direcaoParaRede(_olhar);
  if (ha < INTERVALO.reacao) {
    a.mandarPara(a.posicao, _olhar, 0);
    return;
  }
  // Chegando no lugar ele nao comemora de novo.
  a.reagir(null);
  a.lugarDoProximoPonto(vaiSacar, saqueNosso, _lugar);
  const metros = Math.hypot(_lugar.x - a.posicao.x, _lugar.z - a.posicao.z);
  const { calmo, depressa } = INTERVALO.passo;
  // Chega um pouco antes da hora: quem saca ainda recebe a bola.
  const passo = clamp(metros / Math.max(0.2, falta - INTERVALO.folga) / a.motor.corrida, calmo, depressa);
  a.mandarPara(_lugar, _olhar, passo, vaiSacar);
}

export class EntrePontos {
  /** Quantas vezes dois parceiros bateram as maos, e quantas a bola chegou na mao de alguem. So' crescem: e' o som. */
  batidas = 0;
  pegadas = 0;
  /** Quantas vezes a bola saiu da areia de volta pra quem saca. */
  arremessos = 0;

  /** Segundos desde o ponto; negativo fora do intervalo. */
  private ha = -1;
  private readonly encontros: Record<Side, Encontro> = { home: novoEncontro(), away: novoEncontro() };
  /** Segundos ate' a bola que esta' no ar chegar na mao de quem saca, ou null. */
  private chega: number | null = null;

  constructor(private readonly court: Court, private readonly ball: Ball, private readonly match: Match) {}

  /** A bola esta' voltando pro sacador, pelo ar? Nao e' jogo: sem cauda nem anel. */
  get devolvendo(): boolean { return this.chega !== null; }

  /** Quem saca esta' no lugar, com a bola na mao? A partida espera por isto. */
  pronto = false;

  update(dt: number, atletas: readonly Athlete[], duplas: readonly Dupla[]): void {
    const { match } = this;
    this.pronto = false;
    if (match.estadoAtual !== 'intervalo') {
      this.ha = -1;
      this.chega = null;
      // O saque ja' vale, mas quem ainda vem vindo termina de chegar.
      for (const a of atletas) if (a.tarefa && (!match.emJogo || match.rallyVivo || a.chegou())) a.tarefa = null;
      return;
    }
    if (this.ha < 0) this.comecar(atletas);
    this.ha += dt;

    const saca = match.atletaDoSaque;
    for (const a of atletas) {
      levarProLugar(a, a === (saca as AtletaDaPartida), a.side === saca.side, this.ha, match.segundosPraSacar);
    }
    if (this.ha >= INTERVALO.reacao) for (const d of duplas) this.baterAsMaos(d, this.encontros[d.lado], dt);
    for (const a of atletas) {
      if (a !== (saca as AtletaDaPartida)) continue;
      this.devolverABola(a, dt);
      this.pronto = this.ball.estaCom(a.ancoraDeSaque) && a.chegou();
    }
  }

  private comecar(atletas: readonly Athlete[]): void {
    this.ha = 0;
    this.chega = null;
    this.encontros.home.fase = this.encontros.away.fase = 'nada';
    // Quem perdeu o ponto por demorar ainda esta' com a bola na mao, e preso atras da linha.
    for (const a of atletas) a.aoComecarORally();
  }

  /**
   * Os dois se encontram no meio do caminho e batem as maos. Quem ganhou o ponto, sempre
   * que da'; quem perdeu, as vezes. Quem sai andando por conta propria desfaz o encontro.
   */
  private baterAsMaos(dupla: Dupla, e: Encontro, dt: number): void {
    const [a, b] = dupla.jogadores;
    const { ateOnde, perdendo, desiste, dura, contato } = INTERVALO.maos;
    if (e.fase === 'feito') return;
    if (e.fase === 'nada') {
      const perto = Math.hypot(a.posicao.x - b.posicao.x, a.posicao.z - b.posicao.z);
      const querem = dupla.lado === this.match.quemSaca || Math.random() < perdendo;
      e.fase = querem && perto > 0.1 && perto < ateOnde ? 'indo' : 'feito';
      if (e.fase === 'feito') return;
      this.marcarOEncontro(a, b, e);
    }
    const { corrida } = a.motor;
    const some = this.ha > desiste && e.fase === 'indo';
    if (some || a.querAndar || b.querAndar || !a.motor.livre || !b.motor.livre) {
      // Cair do peixinho nao desfaz: ele levanta e vai.
      if (some || a.querAndar || b.querAndar) e.fase = 'feito';
      return;
    }
    a.mandarPara(e.lugares[0], e.rumo, INTERVALO.maos.passo / corrida);
    b.mandarPara(e.lugares[1], _lado.copy(e.rumo).negate(), INTERVALO.maos.passo / b.motor.corrida);
    if (e.fase === 'indo') {
      // O braco sobe nos ultimos passos: subindo so' depois de parado, sao dois gestos.
      const { braco } = INTERVALO.maos;
      if (distancia(a, e.lugares[0]) > braco || distancia(b, e.lugares[1]) > braco) return;
      e.fase = 'batendo';
      e.ha = 0;
      e.bateu = false;
      a.tocarAMao(e.maos);
      b.tocarAMao(e.maos);
    }
    e.ha += dt;
    if (!e.bateu && e.ha >= contato) {
      e.bateu = true;
      this.batidas++;
    }
    if (e.ha >= dura) e.fase = 'feito';
  }

  /** No meio dos dois, de frente um pro outro, cada um com a direita na direita do outro. */
  private marcarOEncontro(a: Athlete, b: Athlete, e: Encontro): void {
    e.rumo.subVectors(b.posicao, a.posicao).setY(0).normalize();
    e.maos.addVectors(a.posicao, b.posicao).multiplyScalar(0.5).setY(this.court.floorY);
    // A direita de quem olha pro rumo.
    _lado.set(-e.rumo.z, 0, e.rumo.x).multiplyScalar(MAO.lado);
    const frente = MAO.frente - PARA_ANTES;
    e.lugares[0].copy(e.maos).addScaledVector(e.rumo, -frente).sub(_lado);
    e.lugares[1].copy(e.maos).addScaledVector(e.rumo, frente).add(_lado);
    e.maos.y += MAO.altura;
  }

  /**
   * Um arremesso de onde ela parou ate' a mao de quem saca, pra chegar junto com ele. E'
   * voo de bola de verdade: quem entrou na sala online ve' o mesmo, so' com as fotos.
   */
  private devolverABola(saca: Athlete, dt: number): void {
    const { ball, court } = this;
    if (this.chega !== null) {
      this.chega -= dt;
      saca.vaiPegarABola = this.chega < INTERVALO.arremesso.maoNoAlto;
      // Pega no quadro em que ela passaria pela mao, e nao no seguinte.
      if (this.chega > dt / 2) return;
      this.chega = null;
      ball.prender(saca.ancoraDeSaque, INTERVALO.arremesso.assenta);
      this.pegadas++;
      return;
    }
    // Quem ainda vai bater a mao do parceiro nem comecou a voltar.
    const ocupado = this.encontros[saca.side].fase === 'indo' || this.encontros[saca.side].fase === 'batendo';
    if (this.ha < INTERVALO.reacao || ocupado || ball.estaCom(saca.ancoraDeSaque)) return;

    // A mao dele, ja' la' atras da linha e virado pra rede.
    court.posicaoDeSaque(saca.side, _mao);
    court.direcaoParaRede(saca.side, _olhar);
    _mao.addScaledVector(_olhar, BOLA_NA_MAO.frente).add(_lado.set(_olhar.z, 0, -_olhar.x).multiplyScalar(BOLA_NA_MAO.lado));
    _mao.y = court.floorY + COURT.serveBallHeight;

    const { base, porMetro, minimo, maximo } = INTERVALO.arremesso;
    const longe = Math.hypot(ball.posicao.x - _mao.x, ball.posicao.z - _mao.z);
    const voo = clamp(base + longe * porMetro, minimo, maximo);
    if (Math.max(this.match.segundosPraSacar, saca.quantoFalta(court.posicaoDeSaque(saca.side, _lugar))) > voo) return;

    ball.soltar();
    this.chega = this.arremessar(voo);
  }

  /** Lanca a bola pra `_mao` em uns `voo` segundos, por cima da rede ou por baixo. Devolve quando ela chega. */
  private arremessar(voo: number): number {
    const { ball, court } = this;
    const { fita, malha, lado } = INTERVALO.arremesso.daRede;
    court.paraLocal(ball.posicao, _de);
    for (let t = voo; t < voo + 0.8; t += 0.1) {
      if (!corrigirArrasto(ball.posicao, _mao, _velocidade, (de, para, out) => arcoPorTempo(de, para, t, out))) break;
      if (!ondeCruzaARede(_de, _para.copy(_velocidade).applyQuaternion(court.quaternionInv), _cruza)) break;
      const { x, y } = _cruza;
      if (Math.abs(x) > REDE.meiaLargura + lado || y > COURT.netHeight + fita || y < COURT.netHeight - COURT.netDepth - malha) break;
    }
    ball.lancar(_velocidade);
    this.arremessos++;
    return ball.preverPouso(_mao.y, _PARADO);
  }
}
