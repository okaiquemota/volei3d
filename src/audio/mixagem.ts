import { SOM, VIBRACAO } from '../config';

/**
 * As contas do som que nao dependem de Web Audio. Logica pura, com teste.
 *
 * Separado de `Som.ts` pelo mesmo motivo do resto do projeto: o que traduz um
 * evento de jogo em "quanto" e "quando" soar e' onde a mixagem erra calada, e
 * isso roda no Node.
 */

export type NivelDeSom = keyof typeof SOM.niveis;

export function volumeDoNivel(nivel: NivelDeSom): number {
  return SOM.niveis[nivel] ?? SOM.niveis.medio;
}

const entre01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Forca do som de um toque, de 0,25 a 1, pela velocidade com que a bola SAIU.
 *
 * O piso e' 0,25 e nao zero: um passe manso tem que ser ouvido. A diferenca
 * entre um passe e uma cortada e' o que o ouvido aprende, nao a existencia do
 * som.
 */
export function intensidadeDoToque(velocidade: number): number {
  const t = (velocidade - SOM.toqueMinimo) / (SOM.toqueMaximo - SOM.toqueMinimo);
  return 0.25 + 0.75 * entre01(t);
}

/** Forca do quique na areia, de 0 a 1. Zero quer dizer "nao soa". */
export function intensidadeDoQuique(velocidadeDeChegada: number): number {
  if (velocidadeDeChegada < SOM.quiqueMinimo) return 0;
  return entre01((velocidadeDeChegada - SOM.quiqueMinimo) / (SOM.quiqueMaximo - SOM.quiqueMinimo)) * 0.85 + 0.15;
}

/** Os toques que a mao sente como golpe. */
const FORTES: ReadonlySet<string> = new Set(['ataque', 'cortada', 'saque', 'viagem', 'bloqueio']);

/**
 * Quanto o celular vibra num toque seu. Ataque vibra mais: e' o golpe que o
 * jogador carregou, e a mao merece sentir que saiu.
 */
export function vibracaoDoToque(acao: string): number {
  if (acao === 'super') return VIBRACAO.super;
  return FORTES.has(acao) ? VIBRACAO.ataque : VIBRACAO.toque;
}

/**
 * Bip do relogio de saque: devolve o segundo que deve apitar AGORA, ou null.
 *
 * Recebe o que estava na tela no quadro anterior e o de agora, em segundos
 * restantes, e apita uma vez por segundo inteiro cruzado — dentro dos ultimos
 * `SOM.bipDoSaque`. Comparar inteiros, e nao "faltam menos de 3", e' o que
 * impede o bip de tocar todo quadro.
 */
export function bipDoSaque(antes: number | null, agora: number | null): number | null {
  if (antes === null || agora === null) return null;
  const a = Math.ceil(antes);
  const b = Math.ceil(agora);
  if (b >= a || b > SOM.bipDoSaque || b < 1) return null;
  return b;
}

/**
 * O compasso das palmas do ponto de jogo: quanto falta pra proxima, com a bola na
 * mao de quem saca ha' `espera` segundos. Comeca arrastado e aperta, que e' como
 * uma arquibancada empurra quem vai sacar.
 */
export function compassoDasPalmas(espera: number): number {
  const { devagar, depressa, aperta } = SOM.palmas;
  return devagar + (depressa - devagar) * entre01(espera / aperta);
}

/**
 * Quantos sons do mesmo tipo podem sair em seguida. Ver `SOM.intervaloMinimo`.
 *
 * O relogio entra por parametro (segundos), e nao `performance.now()` direto,
 * pra o teste nao depender do tempo de verdade.
 */
export class Limitador {
  private ultimo = new Map<string, number>();

  pode(tipo: string, agora: number): boolean {
    const intervalo = SOM.intervaloMinimo[tipo] ?? 0;
    const antes = this.ultimo.get(tipo);
    if (antes !== undefined && agora - antes < intervalo) return false;
    this.ultimo.set(tipo, agora);
    return true;
  }
}
