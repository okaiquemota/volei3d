import type { Destaque } from './jogadas';

/**
 * O que o parceiro diz depois de cada ponto. Logica pura, com teste.
 *
 * Em dupla ninguem termina um ponto calado, e sem isto a CPU do lado era so' mais um
 * corpo em quadra. Curto: a fala dura menos que o intervalo, num balao em cima dele.
 */

/** Um ponto visto de quem fala. */
export interface PontoDaDupla {
  nosso: boolean;
  /** De quem foi o lance: quem fez o ponto, ou quem deixou escapar. Null: de nenhum dos dois. */
  dequem: 'voce' | 'ele' | null;
  /** O golpe que matou a bola, ou null. */
  destaque: Destaque | null;
  /** Falta um ponto pra alguem fechar o set? 'ambos' e' o empate no fim. */
  porUm: 'nos' | 'eles' | 'ambos' | null;
}

type Situacao = 'elogio' | 'golaco' | 'dele' | 'deGraca' | 'erroSeu' | 'erroDele' | 'tomamos' | 'falta1' | 'segura';

export const FALAS: Readonly<Record<Situacao, readonly string[]>> = {
  elogio: ['BOA!', 'LINDA!', 'ISSO AI!'],
  golaco: ['MONSTRO!', 'JOGA MUITO!', 'QUE JOGADA!'],
  dele: ['TOMA!', 'VAMO!', 'ESSA EU GUARDEI!'],
  deGraca: ['DE GRACA!', 'BORA!', 'VALEU O PRESENTE!'],
  erroSeu: ['ACONTECE!', 'NEM ESQUENTA!', 'A PROXIMA ENTRA!'],
  erroDele: ['FOI MAL!', 'CULPA MINHA!', 'ESSA ERA MINHA!'],
  tomamos: ['BORA BUSCAR!', 'CABECA NO LUGAR!', 'A PROXIMA E\' NOSSA!'],
  falta1: ['SO\' MAIS UMA!', 'FECHA COMIGO!'],
  segura: ['NAO ACABOU!', 'SEGURA AQUI!'],
};

/** Em que situacao este ponto cai. A bola do set fala mais alto que o ponto que passou. */
export function situacaoDoPonto({ nosso, dequem, destaque, porUm }: PontoDaDupla): Situacao {
  if (porUm === 'nos' && nosso) return 'falta1';
  if (porUm === 'eles' && !nosso) return 'segura';
  if (nosso) {
    // Sem golpe que matou, quem errou foram eles.
    if (destaque === null || dequem === null) return 'deGraca';
    if (dequem === 'ele') return 'dele';
    return destaque === 'CORTADA!' || destaque === 'QUE RALLY!' ? 'elogio' : 'golaco';
  }
  if (destaque !== null || dequem === null) return 'tomamos';
  return dequem === 'voce' ? 'erroSeu' : 'erroDele';
}

/** A fala da vez. `vez` so' cresce: a mesma situacao duas vezes seguidas nao repete a frase. */
export function falaDoParceiro(p: PontoDaDupla, vez: number): string {
  const falas = FALAS[situacaoDoPonto(p)];
  return falas[vez % falas.length]!;
}
