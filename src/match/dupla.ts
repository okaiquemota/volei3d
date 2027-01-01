import { BLOQUEIO, DUPLA, HIT } from '../config';
import { clamp } from '../core/math';

/**
 * A DUPLA, so' a conta: de quem e' a bola, pra onde se passa, onde cada um espera.
 * Logica pura, com teste. Quem a aplica em quadra e' `players/Dupla.ts`.
 *
 * Tudo visto do campo de QUEM JOGA, igual pros dois lados da rede: `x` e' o x
 * local da quadra e `rede` e' a distancia ate' a rede (0 nela, 8 na linha de
 * fundo).
 */
export interface NaQuadra { x: number; rede: number }

/** Um dos dois, na disputa de uma bola. */
export interface Candidato extends NaQuadra {
  /** Corrida, em m/s. */
  velocidade: number;
  /** De pe' e com o pe' no chao: da' pra sair correndo agora. */
  livre: boolean;
  /** E' quem esta' com o controle na mao? */
  humano: boolean;
}

/** Do braco esticado ate' o contato bom: a corrida acaba antes da bola. */
const BRACO = HIT.reachRadius * 0.6;

/** Segundos ate' este corpo estar com a bola na mao, se ela cair em `queda`. */
export function tempoAteABola(c: Candidato, queda: NaQuadra): number {
  const falta = Math.max(0, Math.hypot(queda.x - c.x, queda.rede - c.rede) - BRACO);
  return falta / Math.max(0.1, c.velocidade) + (c.livre ? 0 : DUPLA.dono.caido);
}

/**
 * De quem e' esta bola: 0 ou 1.
 *
 * `atual` e' de quem ela era ate' agora (null: ninguem leu ainda), e `emQuanto`,
 * os segundos ate' ela cair. Ver `DUPLA.dono`.
 */
export function donoDaBola(
  queda: NaQuadra, emQuanto: number, a: Candidato, b: Candidato, atual: 0 | 1 | null,
): 0 | 1 {
  const ta = tempoAteABola(a, queda);
  const tb = tempoAteABola(b, queda);

  // Em cima da hora so' troca pra salvar: um nao chega, e o outro chega.
  if (atual !== null && emQuanto <= DUPLA.dono.decidida) {
    const [dele, doOutro] = atual === 0 ? [ta, tb] : [tb, ta];
    return dele > emQuanto && doOutro <= emQuanto ? (atual === 0 ? 1 : 0) : atual;
  }

  const custo = (t: number, c: Candidato, eu: 0 | 1): number => t
    - (c.humano ? DUPLA.dono.quemJoga : 0)
    - (atual === eu ? DUPLA.dono.troca : 0);
  return custo(ta, a, 0) <= custo(tb, b, 1) ? 0 : 1;
}

/** Pra onde vai o primeiro toque: o meio da rede, ao alcance de quem vai levantar. */
export function alvoDoPasse(quemPassa: NaQuadra, quemLevanta: NaQuadra, out: NaQuadra): NaQuadra {
  const { rede, doPassador, doLevantador, limite, espera } = DUPLA.passe;
  out.x = clamp(quemPassa.x * doPassador + quemLevanta.x * doLevantador, -limite, limite);
  // Quem vai levantar esta' la' atras? A bola espera um pouco por ele.
  out.rede = rede + Math.max(0, quemLevanta.rede - rede) * espera;
  return out;
}

/** Pra onde vai o segundo toque: a faixa de quem corta, longe do corpo de quem levantou. */
export function alvoDoLevantamento(quemCorta: NaQuadra, quemLevanta: NaQuadra, out: NaQuadra): NaQuadra {
  const { rede, afasta, limite } = DUPLA.levantamento;
  let x = clamp(quemCorta.x, -limite, limite);
  if (Math.abs(x - quemLevanta.x) < afasta) {
    const lado = quemCorta.x >= quemLevanta.x ? 1 : -1;
    x = quemLevanta.x + lado * afasta;
    // Espremido na lateral: por tras de quem levantou tambem serve.
    if (Math.abs(x) > limite) x = quemLevanta.x - lado * afasta;
  }
  out.x = clamp(x, -limite, limite);
  out.rede = rede;
  return out;
}

/** Quem vai cortar espera aqui o levantamento sair: na faixa dele, com espaco pra passada. */
export function lugarDaPassada(quemCorta: NaQuadra, out: NaQuadra): NaQuadra {
  const { rede, limite } = DUPLA.passada;
  out.x = clamp(quemCorta.x, -limite, limite);
  out.rede = rede;
  return out;
}

/** Quem nao vai cortar cobre: atras do ataque, puxado pro meio. */
export function lugarDaCobertura(quemCorta: NaQuadra, out: NaQuadra): NaQuadra {
  out.x = quemCorta.x * DUPLA.cobertura.meio;
  out.rede = DUPLA.cobertura.rede;
  return out;
}

/**
 * Onde esperar o ataque do outro lado.
 *
 * O parceiro na rede cobre a linha na frente da bola; quem sobrou cuida do fundo,
 * na diagonal dela. Com os dois atras, meia quadra pra cada um — e cada um fica na
 * metade em que ja' esta', sem cruzar com o outro. `pista` desempata, e `torta` puxa
 * os dois pra um lado, de -1 a 1 (`DUPLA.torta`).
 */
export function lugarNaDefesa(
  eu: NaQuadra, parceiro: NaQuadra, xDaBola: number, parceiroNaRede: boolean, pista: number, torta: number, out: NaQuadra,
): NaQuadra {
  if (parceiroNaRede) {
    out.x = -xDaBola * DUPLA.fundo.diagonal + torta * DUPLA.torta.sozinho;
    out.rede = DUPLA.fundo.rede;
    return out;
  }
  const dx = eu.x - parceiro.x;
  const lado = Math.abs(dx) < 0.6 ? pista : Math.sign(dx);
  out.x = lado * DUPLA.base.x + torta * DUPLA.torta.osDois;
  out.rede = DUPLA.base.rede;
  return out;
}

/**
 * Quantos metros ate' o defensor mais perto de `alvo`, descontado o bloqueio: bola que
 * cruza a rede na frente das maos de alguem nao chega la'.
 *
 * Tudo visto do campo de quem DEFENDE; a bola, que ainda esta' do outro lado, tem
 * `rede` negativa.
 */
export function quaoVazio(alvo: NaQuadra, bola: NaQuadra, eles: readonly NaQuadra[]): number {
  const xNaRede = bola.x + (alvo.x - bola.x) * (-bola.rede / (alvo.rede - bola.rede));
  let perto = Infinity;
  let tapado = false;
  for (const e of eles) {
    perto = Math.min(perto, Math.hypot(e.x - alvo.x, e.rede - alvo.rede));
    tapado ||= e.rede < BLOQUEIO.distancia && Math.abs(e.x - xNaRede) < BLOQUEIO.largura;
  }
  return perto - (tapado ? DUPLA.contraOBloqueio : 0);
}

/** O que quem levantou grita pra quem vai cortar: onde esta' vazio do outro lado. */
export type Chamada = 'PARALELA' | 'DIAGONAL' | 'FUNDO' | 'LARGA';
const CHAMADAS = Object.keys(DUPLA.chamada) as Chamada[];

/**
 * Olha a defesa e escolhe a chamada: a que cai mais longe de quem ficou no fundo.
 * Escreve em `out` o ponto de que ela fala. Mesmas coordenadas de `quaoVazio`.
 */
export function chamarOAtaque(bola: NaQuadra, eles: readonly NaQuadra[], out: NaQuadra): Chamada {
  const lado = bola.x >= 0 ? 1 : -1;
  const temNaRede = eles.some((e) => e.rede < DUPLA.naRede);
  let melhor = -Infinity;
  let qual: Chamada = 'DIAGONAL';
  for (const c of CHAMADAS) {
    const { x, rede, desconto, comBloqueio } = DUPLA.chamada[c];
    if (comBloqueio !== null && comBloqueio !== temNaRede) continue;
    let perto = Infinity;
    for (const e of eles) if (e.rede >= DUPLA.naRede) perto = Math.min(perto, Math.hypot(e.x - x * lado, e.rede - rede));
    if (perto - desconto <= melhor) continue;
    melhor = perto - desconto;
    qual = c;
    out.x = x * lado;
    out.rede = rede;
  }
  return qual;
}
