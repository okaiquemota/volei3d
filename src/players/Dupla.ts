import * as THREE from 'three';
import { DUPLA } from '../config';
import type { Ball } from '../ball/Ball';
import {
  alvoDoLevantamento, alvoDoPasse, chamarOAtaque, donoDaBola, lugarDaCobertura, lugarDaPassada, lugarNaDefesa,
  tempoAteABola, type Candidato, type Chamada, type NaQuadra,
} from '../match/dupla';
import { oposto, sinalDe, type Court, type Side } from '../world/Court';
import type { Athlete, EstadoDoRally } from './Athlete';

const _pouso = new THREE.Vector3();
const _local = new THREE.Vector3();
const _queda: NaQuadra = { x: 0, rede: 0 };
const _eu: NaQuadra = { x: 0, rede: 0 };
const _ele: NaQuadra = { x: 0, rede: 0 };
const _bola: NaQuadra = { x: 0, rede: 0 };
const _lugar: NaQuadra = { x: 0, rede: 0 };
const _a: Candidato = { x: 0, rede: 0, velocidade: 0, livre: true, humano: false };
const _b: Candidato = { x: 0, rede: 0, velocidade: 0, livre: true, humano: false };

/**
 * Os dois de um lado da rede, jogando JUNTOS.
 *
 * E' aqui, e nao na cabeca de cada um, que se decide de quem e' a bola: cada CPU
 * tem o proprio erro de leitura e o proprio tempo de reacao, e decidindo sozinhas
 * as duas iam na mesma bola — ou nenhuma. Quem joga le' daqui tambem: e' o anel
 * que diz "e' sua" e o grito do parceiro.
 *
 * As contas sao de `match/dupla.ts`; esta classe so' sabe quem sao os dois e
 * converte da quadra pra elas.
 */
export class Dupla {
  /** De quem e' a bola que vem cair deste lado. Null: nao vem, ou nao e' de ninguem. */
  dono: Athlete | null = null;
  /**
   * Quem ficou la' na frente, pra bloquear. Enquanto ha' alguem, o outro cuida do
   * fundo sozinho.
   */
  frente: Athlete | null = null;
  /** Quantas vezes uma bola do OUTRO lado ganhou dono aqui. E' o grito: "minha!", "sua!". */
  gritos = 0;
  /** Quanto os dois demoram pra se entender nesta bola, em segundos. Ver `DUPLA.hesita`. */
  hesitacao = 0;
  /**
   * O que a CPU que levantou gritou pra quem corta, e pra que lado da tela dele isso
   * fica (-1 esquerda, 1 direita, 0 nenhum). Null: nada, nesta bola.
   */
  chamada: { readonly qual: Chamada; readonly lado: number } | null = null;

  private toqueLido = -1;
  /** Ver `DUPLA.torta`: -1, 0 ou 1. */
  private torta = 0;

  constructor(
    readonly lado: Side,
    private readonly court: Court,
    private readonly ball: Ball,
    private readonly rally: EstadoDoRally,
    readonly jogadores: readonly [Athlete, Athlete],
  ) {}

  parceiroDe(a: Athlete): Athlete {
    return a === this.jogadores[0] ? this.jogadores[1] : this.jogadores[0];
  }

  /** Uma vez por quadro, ANTES dos atletas: os dois leem a mesma resposta. */
  update(): void {
    const { ball, court } = this;
    if (!this.rally.rallyVivo || ball.presa) {
      this.dono = null;
      this.toqueLido = -1;
      return;
    }

    const novo = ball.toques !== this.toqueLido;
    this.toqueLido = ball.toques;
    if (novo) this.chamada = null;
    const emQuanto = ball.preverPouso(court.floorY + ball.raio, _pouso);

    if (court.ladoDe(_pouso) !== this.lado) {
      // Saiu daqui agora: quem esta' mais perto da rede fica nela.
      if (this.dono !== null) {
        this.escolherAFrente();
        this.entortar();
      }
      this.dono = null;
      this.lerOHumanoNaFrente();
      return;
    }

    const [a, b] = this.jogadores;
    const podeA = this.rally.podeTocar(a);
    const podeB = this.rally.podeTocar(b);
    if (podeA !== podeB) {
      this.dono = podeA ? a : b;
      if (emQuanto <= DUPLA.chamarFaltando) this.chamarOAtaque(this.dono);
      return;
    }
    if (!podeA) {
      this.dono = null;
      return;
    }

    const antes = this.dono;
    const atual = novo || antes === null ? null : antes === a ? 0 : 1;
    this.naQuadra(_pouso, _queda);
    this.dono = donoDaBola(_queda, emQuanto, this.candidato(a, _a), this.candidato(b, _b), atual) === 0 ? a : b;
    if (novo) {
      const { chamar, noMeio, folga } = DUPLA.hesita;
      const sobra = Math.abs(tempoAteABola(_a, _queda) - tempoAteABola(_b, _queda)) / folga;
      this.hesitacao = chamar + noMeio * Math.max(0, 1 - sobra);
    }
    if (this.dono !== antes) this.gritos++;
  }

  /**
   * Quem corta esta' de olho na bola. Quem levantou nao tem mais o que fazer, e ve' a
   * defesa por ele. Uma vez por bola, e so' da CPU pra quem joga: entre duas CPUs quem
   * bate olha sozinho (`AiSkill.visao`).
   */
  private chamarOAtaque(corta: Athlete): void {
    if (this.chamada || !corta.ehHumano || this.parceiroDe(corta).ehHumano) return;
    if (this.rally.toquesDoLado(this.lado) !== 2) return;
    this.court.vistoDe(oposto(this.lado), this.ball.posicao, _bola);
    const qual = chamarOAtaque(_bola, corta.lerADefesa(), _lugar);
    // A camera de quem joga fica atras do lado dele: a direita da tela e' o +X do away
    // e o -X do home.
    const lado = Math.sign(_lugar.x) * sinalDe(this.lado);
    this.chamada = { qual, lado };
  }

  /** O ponto comecou de novo: quem nao saca fica na frente, se for a CPU. */
  aoComecarOSaque(sacador: Athlete | null): void {
    this.dono = null;
    this.chamada = null;
    this.toqueLido = -1;
    this.frente = sacador ? this.parceiroDe(sacador) : null;
    this.entortar();
  }

  /** Pra que lado a defesa puxa na bola que vai voltar. Com alguem jogando, nenhum: ele nao foi avisado. */
  private entortar(): void {
    const sorteia = !this.jogadores.some((j) => j.ehHumano) && Math.random() < DUPLA.torta.chance;
    this.torta = !sorteia ? 0 : Math.random() < 0.5 ? -1 : 1;
  }

  /** Onde `a` espera o saque, no mundo: na rede se o parceiro e' quem saca, ou recebendo. */
  lugarNoSaque(a: Athlete, parceiroSaca: boolean, out: THREE.Vector3): THREE.Vector3 {
    const p = this.pista(a);
    const base = parceiroSaca ? DUPLA.frente : DUPLA.base;
    _lugar.x = p * base.x;
    _lugar.rede = base.rede;
    return this.noMundo(_lugar, out);
  }

  /** Onde `a` fica quando a bola nao e' dele. */
  lugarDe(a: Athlete, out: THREE.Vector3): THREE.Vector3 {
    const p = this.parceiroDe(a);
    const eu = this.naQuadra(a.posicao, _eu);
    const ele = this.naQuadra(p.posicao, _ele);

    if (this.dono === p) {
      const toques = this.rally.toquesDoLado(this.lado);
      if (toques === 0) {
        // Ele recebe, eu levanto: vou esperar onde o passe vai chegar.
        this.ball.preverPouso(this.court.floorY + this.ball.raio, _pouso);
        alvoDoPasse(this.naQuadra(_pouso, _queda), eu, _lugar);
      } else if (toques === 1) lugarDaPassada(eu, _lugar);
      else lugarDaCobertura(ele, _lugar);
      return this.noMundo(_lugar, out);
    }

    const { x: xDaBola, rede: daBola } = this.naQuadra(this.ball.posicao, _bola);
    if (this.frente === a) {
      // Com a bola ainda deste lado (o saque saindo) ele nao atravessa na frente dela.
      _lugar.x = daBola > 0 ? this.pista(a) * DUPLA.frente.x : xDaBola * 0.5;
      _lugar.rede = DUPLA.frente.rede;
    } else {
      lugarNaDefesa(eu, ele, xDaBola, this.frente === p, this.pista(a), this.torta, _lugar);
    }
    return this.noMundo(_lugar, out);
  }

  /** Pra onde `a` arma a jogada: o passe no primeiro toque, o levantamento no segundo. */
  alvoDeArmar(a: Athlete, out: THREE.Vector3): THREE.Vector3 {
    const eu = this.naQuadra(a.posicao, _eu);
    const ele = this.naQuadra(this.parceiroDe(a).posicao, _ele);
    if (this.rally.toquesDoLado(this.lado) === 0) alvoDoPasse(eu, ele, _lugar);
    else alvoDoLevantamento(ele, eu, _lugar);
    return this.noMundo(_lugar, out);
  }

  /** `a` e' quem sobe pro bloqueio, se alguem subir? */
  bloqueiaEste(a: Athlete): boolean {
    if (this.frente) return this.frente === a;
    const outro = this.parceiroDe(a);
    // Quem joga decide sozinho se sobe: a CPU so' sobe se ele ficou atras.
    if (outro.ehHumano) return this.naQuadra(outro.posicao, _ele).rede > DUPLA.naRede;
    return this.naQuadra(a.posicao, _eu).rede <= this.naQuadra(outro.posicao, _ele).rede;
  }

  /** Resolvido se `a` sobe pro bloqueio. Sem ninguem na frente, os dois cuidam do fundo. */
  decidirAFrente(a: Athlete, vai: boolean): void {
    if (vai) this.frente = a;
    else if (this.frente === a) this.frente = null;
  }

  private escolherAFrente(): void {
    const [a, b] = this.jogadores;
    const ra = this.naQuadra(a.posicao, _eu).rede;
    const rb = this.naQuadra(b.posicao, _ele).rede;
    this.frente = ra <= rb ? a : b;
  }

  /**
   * Quem joga nao recebe ordem: ele esta' na frente se FOI pra frente. Saiu de la',
   * a frente fica vaga, e a CPU decide se vai.
   */
  private lerOHumanoNaFrente(): void {
    for (const j of this.jogadores) {
      if (!j.ehHumano) continue;
      if (this.naQuadra(j.posicao, _eu).rede < DUPLA.naRede) this.frente = j;
      else if (this.frente === j) this.frente = null;
    }
  }

  /** O lado da quadra de cada um: o primeiro fica a' esquerda de quem olha pra rede. */
  private pista(a: Athlete): number {
    return (a === this.jogadores[0] ? -1 : 1) * sinalDe(this.lado);
  }

  private candidato(a: Athlete, out: Candidato): Candidato {
    this.naQuadra(a.posicao, out);
    out.velocidade = a.motor.corrida;
    out.livre = a.motor.livre && a.motor.noChao;
    out.humano = a.ehHumano;
    return out;
  }

  private naQuadra<T extends NaQuadra>(mundo: THREE.Vector3, out: T): T {
    return this.court.vistoDe(this.lado, mundo, out);
  }

  private noMundo(p: NaQuadra, out: THREE.Vector3): THREE.Vector3 {
    return this.court.paraMundo(_local.set(p.x, 0, p.rede * sinalDe(this.lado)), out);
  }
}
