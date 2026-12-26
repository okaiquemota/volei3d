import { BALL, BLOQUEIO, COURT, SUPER, TOQUE } from '../config';
import type { Humor } from '../players/animacoes';
import type { Acao, Leitura } from '../players/Hitter';

/**
 * As JOGADAS, so' a conta: o que o bloqueio pega e pra onde devolve, o que
 * enche a SUPER, e o nome que um ponto merece. Logica pura, com teste.
 *
 * Tudo em espaco LOCAL da quadra: a rede e' z = 0, e `lado` e' o sinal de quem
 * defende (-1 e' o home).
 */

interface Ponto { x: number; y: number; z: number }

/** Onde a bola encontrou as maos, e se foi em cheio. */
export interface Bloqueio extends Ponto { limpo: boolean }

/**
 * A bola vai encontrar as maos deste corpo dentro de `horizonte` segundos?
 *
 * E' uma VARREDURA, e nao "a bola esta' perto da mao": a 24 m/s ela anda 40 cm
 * por quadro, e olhando so' onde ela esta' metade das cortadas atravessaria o
 * bloqueio sem encostar.
 *
 * Quem chama garante que ha' o que bloquear (corpo no ar, bola do outro lado,
 * que nao e' saque). Aqui e' so' geometria.
 */
export function lerBloqueio(bola: Ponto, v: Ponto, pes: Ponto, lado: number, horizonte: number): Bloqueio | null {
  if (Math.abs(pes.z) > BLOQUEIO.distancia) return null;
  if (v.z * lado < BLOQUEIO.velocidadeMinima) return null;
  // Ja' cruzou a rede: agora e' defesa.
  if (bola.z * lado > 0) return null;

  const plano = -lado * BLOQUEIO.plano;
  const t = Math.max(0, (plano - bola.z) / v.z);
  if (t > horizonte) return null;

  const x = bola.x + v.x * t;
  const y = bola.y + v.y * t - 0.5 * BALL.gravity * t * t;
  const dx = Math.abs(x - pes.x);
  const topo = pes.y + BLOQUEIO.alcance;
  // Abaixo da fita quem para a bola e' a rede.
  if (dx > BLOQUEIO.largura || y > topo || y < COURT.netHeight) return null;

  return { x, y, z: bola.z + v.z * t, limpo: dx <= BLOQUEIO.limpo && y <= topo - BLOQUEIO.dedos };
}

/**
 * Pra onde a bola vai depois das maos (m/s, local).
 *
 * Em cheio, ela volta pro chao de quem atacou. Na ponta, morre pra cima no
 * campo de quem bloqueou — e ai' a jogada continua, com ele.
 */
export function voltaDoBloqueio<P extends Ponto>(v: Ponto, lado: number, limpo: boolean, sorte: () => number, out: P): P {
  const desvio = sorte() * 2 - 1;
  if (limpo) {
    out.x = v.x * 0.35 + desvio;
    out.y = -BLOQUEIO.queda;
    out.z = -lado * Math.max(BLOQUEIO.voltaMinima, Math.abs(v.z) * BLOQUEIO.volta);
  } else {
    out.x = v.x * 0.25 + desvio * 1.5;
    out.y = BLOQUEIO.sobe;
    out.z = lado * BLOQUEIO.entra;
  }
  return out;
}

/** O que um toque foi, pra contar energia. */
export interface ToqueDado {
  acao: Acao;
  qualidade: number;
  /** Null na CPU, que nao tem barra. */
  leitura: Leitura | null;
  /** A quanto a bola vinha (m/s). */
  chegada: number;
}

/** Quanto este toque enche a SUPER. */
export function energiaDoToque({ acao, qualidade, leitura, chegada }: ToqueDado): number {
  const g = SUPER.ganho;
  if (acao === 'super') return 0;
  if (acao === 'bloqueio') return qualidade >= 1 ? g.bloqueio : g.bloqueio / 2;

  const limpo = qualidade >= TOQUE.perfeito;
  if (acao === 'manchete' || acao === 'levantamento') {
    const defendeu = chegada >= SUPER.defesa && qualidade >= TOQUE.qualidadeMinima;
    return (limpo ? g.limpo : 0) + (defendeu ? g.defesa : 0);
  }
  // A CPU nao segura barra: a cortada limpa dela vale como solta no ponto.
  const noPonto = leitura === 'zona' || (leitura === null && acao === 'cortada' && limpo);
  return noPonto ? g.naZona : 0;
}

/** O nome do ponto, quando ele merece um. */
export type Destaque = 'ACE!' | 'BLOQUEIO!' | 'SUPER CORTADA!' | 'LARGADA!' | 'QUE RALLY!' | 'CORTADA!';
export const DESTAQUES: readonly Destaque[] = ['ACE!', 'BLOQUEIO!', 'SUPER CORTADA!', 'LARGADA!', 'QUE RALLY!', 'CORTADA!'];

/** Quantas vezes a bola tem que cruzar a rede pra um ponto virar QUE RALLY! */
export const RALLY_LONGO = 8;

export interface LanceDoPonto {
  /** A ultima acao de quem fez o ponto, ou null se ele nao tocou na bola. */
  acao: Acao | null;
  /** Quantos toques o outro deu DEPOIS dela. */
  respostas: number;
  /** Quantas vezes a bola cruzou a rede neste rally. */
  travessias: number;
}

/**
 * O golpe que MATOU a bola, ou null se o ponto veio de um erro.
 *
 * Matou quando o outro nao encostou, ou encostou uma vez e nao segurou. Dali em
 * diante o erro e' de quem errou.
 */
export function golpeQueMatou({ acao, respostas }: Pick<LanceDoPonto, 'acao' | 'respostas'>): Acao | null {
  return acao !== null && respostas <= 1 ? acao : null;
}

/** O golpe so' leva o nome do ponto se a bola morreu nele. */
export function destaqueDoPonto({ acao, respostas, travessias }: LanceDoPonto): Destaque | null {
  const matou = golpeQueMatou({ acao, respostas }) !== null;
  if (matou) {
    if (acao === 'saque' || acao === 'viagem') return 'ACE!';
    if (acao === 'bloqueio') return 'BLOQUEIO!';
    if (acao === 'super') return 'SUPER CORTADA!';
    if (acao === 'largada') return 'LARGADA!';
  }
  if (travessias >= RALLY_LONGO) return 'QUE RALLY!';
  return matou && (acao === 'cortada' || acao === 'ataque') ? 'CORTADA!' : null;
}

/** Os pontos que valem abrir os bracos. Os outros valem um soco no ar. */
const GRANDES: ReadonlySet<Destaque> = new Set(['ACE!', 'BLOQUEIO!', 'SUPER CORTADA!', 'QUE RALLY!']);

/**
 * O que cada corpo mostra depois do ponto.
 *
 * Quem LEVOU so' poe as maos na cabeca quando ha' por que: errou sozinho, ou
 * tomou um golpe grande. Em todo ponto, o gesto viraria o jeito normal de ficar
 * parado — e no ultimo do set nao diria nada.
 */
export function reacoesAoPonto(
  { destaque, erro, acabou }: { destaque: Destaque | null; erro: boolean; acabou: boolean },
): { fez: Humor; levou: Humor | null } {
  const grande = destaque !== null && GRANDES.has(destaque);
  return {
    fez: acabou || grande ? 'comemora' : 'vibra',
    levou: acabou || grande || erro ? 'lamenta' : null,
  };
}
