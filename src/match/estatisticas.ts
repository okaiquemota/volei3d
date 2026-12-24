import { TOQUE } from '../config';
import type { Acao } from '../players/Hitter';
import type { Side } from '../world/Court';
import type { Ponto } from './Match';

/**
 * Os NUMEROS da partida, e o que cada ponto faz com ela. Logica pura, com teste.
 *
 * Quem alimenta e' o `Match`, toque a toque e ponto a ponto. Nada aqui entra em
 * regra nenhuma: e' o que a tela do fim mostra, e a linha de baixo da faixa.
 */

export interface NumerosDeUmLado {
  pontos: number;
  /** Pontos de saque, de ataque (cortada, SUPER, largada) e de bloqueio. O resto foi erro do outro. */
  aces: number;
  ataques: number;
  bloqueios: number;
  /** A bola mais forte que saiu da mao dele, em m/s. */
  maisForte: number;
  toques: number;
  /** Quantos dos toques sairam limpos (`TOQUE.perfeito`). */
  limpos: number;
  /** A maior sequencia de pontos seguidos. */
  sequencia: number;
}

/** O que um ponto fez com o jogo. */
export type Virada = 'FIM DE JOGO' | 'VIROU O JOGO' | 'EMPATOU' | `${number} SEGUIDOS`;

/**
 * Antes de quantos pontos ninguem "vira" nem "empata" nada: no 1 a 1 e no 2 a 1
 * a frase e' verdade e nao quer dizer coisa nenhuma.
 */
const CEDO = 4;
/** Quantos pontos seguidos viram noticia. */
const SEGUIDOS = 3;

const zerado = (): NumerosDeUmLado => ({
  pontos: 0, aces: 0, ataques: 0, bloqueios: 0, maisForte: 0, toques: 0, limpos: 0, sequencia: 0,
});

export class Estatisticas {
  readonly home = zerado();
  readonly away = zerado();
  private seguidos = 0;
  private ultimo: Side | null = null;
  /** Quem esteve na frente por ultimo. Empatado continua sendo ele: e' ele que se vira. */
  private lider: Side | null = null;

  zerar(): void {
    Object.assign(this.home, zerado());
    Object.assign(this.away, zerado());
    this.seguidos = 0;
    this.ultimo = null;
    this.lider = null;
  }

  toque(lado: Side, acao: Acao | null, qualidade: number, velocidade: number): void {
    const n = this[lado];
    // O bloqueio devolve a forca do OUTRO: nao e' golpe de quem bloqueou, nem toque.
    if (acao === 'bloqueio') return;
    n.toques++;
    if (qualidade >= TOQUE.perfeito) n.limpos++;
    n.maisForte = Math.max(n.maisForte, velocidade);
  }

  /** Um ponto. `golpe` e' o que matou a bola (`golpeQueMatou`), ou null se foi erro. */
  ponto(lado: Side, golpe: Acao | null, acabou = false): Virada | null {
    const n = this[lado];
    const dele = lado === 'home' ? this.away : this.home;
    n.pontos++;
    if (golpe === 'saque' || golpe === 'viagem') n.aces++;
    else if (golpe === 'bloqueio') n.bloqueios++;
    else if (golpe === 'cortada' || golpe === 'super' || golpe === 'largada' || golpe === 'ataque') n.ataques++;

    this.seguidos = this.ultimo === lado ? this.seguidos + 1 : 1;
    this.ultimo = lado;
    n.sequencia = Math.max(n.sequencia, this.seguidos);

    const virou = n.pontos > dele.pontos && this.lider !== null && this.lider !== lado;
    if (n.pontos > dele.pontos) this.lider = lado;

    if (acabou) return 'FIM DE JOGO';
    if (n.pontos >= CEDO) {
      if (virou) return 'VIROU O JOGO';
      if (n.pontos === dele.pontos) return 'EMPATOU';
    }
    return this.seguidos >= SEGUIDOS ? `${this.seguidos} SEGUIDOS` : null;
  }
}

/** O texto que veio pelo fio, se for mesmo uma virada. */
export function lerVirada(x: unknown): Virada | null {
  return typeof x === 'string' && /^(FIM DE JOGO|VIROU O JOGO|EMPATOU|\d{1,2} SEGUIDOS)$/.test(x) ? x as Virada : null;
}

/**
 * As duas linhas da faixa do ponto. `chamada` e' o "PONTO SEU!".
 *
 * A virada so' toma o lugar do que nao diz nada: a bola no chao se viu. Por que
 * o ponto foi PERDIDO (fora, quatro toques) nao se tira da tela — quem errou
 * precisa saber no que errou. E no ultimo ponto a noticia e' que acabou.
 */
export function textosDoPonto(p: Ponto, chamada: string): [grande: string, pequeno: string] {
  if (p.virada === 'FIM DE JOGO') return p.destaque ? [p.destaque, p.virada] : [p.virada, p.motivo];
  if (p.destaque) return [p.destaque, p.virada ?? chamada];
  return [chamada, p.motivo === 'BOLA NO CHAO' ? p.virada ?? p.motivo : p.motivo];
}

// ------------------------------------------------------------- tela do fim

/** Uma linha da tabela do fim: o meu numero, o dele, e quanto da barra e' meu (0 a 1). */
export interface LinhaDoFim {
  rotulo: string;
  meu: string;
  dele: string;
  /** Null: nenhum dos dois leva a linha. */
  melhor: 'meu' | 'dele' | null;
  parte: number;
}

const kmh = (v: number): number => Math.round(v * 3.6);
const limpo = (n: NumerosDeUmLado): number => (n.toques > 0 ? Math.round((n.limpos / n.toques) * 100) : 0);

/**
 * A tabela, do MEU lado. Linha em que ninguem fez nada nao entra: um zero contra
 * zero ocupa o lugar de um numero que conta a partida.
 */
export function linhasDoFim(meu: NumerosDeUmLado, dele: NumerosDeUmLado): LinhaDoFim[] {
  const linha = (rotulo: string, a: number, b: number, escreve: (n: number) => string = String): LinhaDoFim | null => {
    if (a === 0 && b === 0) return null;
    return {
      rotulo, meu: escreve(a), dele: escreve(b), melhor: a === b ? null : a > b ? 'meu' : 'dele', parte: a / (a + b),
    };
  };
  return [
    linha('PONTOS DE ATAQUE', meu.ataques, dele.ataques),
    linha('ACES', meu.aces, dele.aces),
    linha('BLOQUEIOS', meu.bloqueios, dele.bloqueios),
    linha('GOLPE MAIS FORTE', kmh(meu.maisForte), kmh(dele.maisForte), (n) => `${n} KM/H`),
    linha('TOQUES LIMPOS', limpo(meu), limpo(dele), (n) => `${n}%`),
    linha('PONTOS SEGUIDOS', meu.sequencia, dele.sequencia),
  ].filter((l): l is LinhaDoFim => l !== null);
}

// --------------------------------------------------------------------- fio

const CAMPOS = ['pontos', 'aces', 'ataques', 'bloqueios', 'maisForte', 'toques', 'limpos', 'sequencia'] as const;
export const TAMANHO_DOS_NUMEROS = CAMPOS.length;

/** Um lado achatado num vetor, pro online. */
export const numerosParaFio = (n: NumerosDeUmLado): number[] => CAMPOS.map((c) => n[c]);

/** De volta. O vetor ja' foi conferido (`lerMensagem`); aqui so' nao entra negativo. */
export function numerosDoFio(v: readonly number[]): NumerosDeUmLado {
  const n = zerado();
  CAMPOS.forEach((c, i) => { n[c] = Math.max(0, v[i] ?? 0); });
  return n;
}
