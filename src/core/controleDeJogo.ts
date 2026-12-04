import { CONTROLE_DE_JOGO } from '../config';

/**
 * O controle de videogame, na parte que nao depende do navegador. Logica
 * pura, com teste.
 *
 * Mesma regra do toque (ver CLAUDE.md, "Toque e Android"): o controle NAO
 * ganha caminho proprio pra nenhuma acao. Cada botao aperta uma tecla do
 * teclado, o analogico esquerdo escreve o mesmo eixo do joystick de toque, e o
 * direito move a mesma mira do mouse. O `Human` nao sabe que existe controle.
 */

/** Botao do mapeamento "standard" -> tecla do jogo. */
export const BOTOES_DO_JOGO: Readonly<Record<number, string>> = {
  0: 'Space',      // A / X: pular
  1: 'KeyR',       // B / O: levantar
  2: 'KeyC',       // X / quadrado: mergulhar
  3: 'KeyF',       // Y / triangulo: forcar (segurado junto do gatilho)
  6: 'ShiftLeft',  // LT / L2: camera lenta — gatilho e' "segurar", como o Shift
  7: 'KeyE',       // RT / R2: tocar e carregar (e entrar na quadra, na areia)
  8: 'KeyQ',       // Back / Select: sair da quadra
  9: 'Escape',     // Start: pausa
};

/** LB e RB trocam o enquadramento da camera (o que a roda do mouse faz). */
export const BOTAO_CAMERA_PERTO = 4;
export const BOTAO_CAMERA_LONGE = 5;

/** O direcional (12 a 15) nos menus. */
export const DIRECIONAL: Readonly<Record<number, string>> = {
  12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight',
};

/** O nome de cada acao no controle, pras dicas e pra legenda. */
export const NOME_NO_CONTROLE: Readonly<Record<string, string>> = {
  tocar: 'RT', entrar: 'RT', pular: 'A', levantar: 'B', mergulho: 'X', forcar: 'Y', lento: 'LT', sair: 'SELECT', pausa: 'START',
};

/** O que mudou entre duas leituras dos botoes. */
export function bordas(antes: readonly boolean[], agora: readonly boolean[]): { apertados: number[]; soltos: number[] } {
  const apertados: number[] = [];
  const soltos: number[] = [];
  const n = Math.max(antes.length, agora.length);
  for (let i = 0; i < n; i++) {
    const a = antes[i] ?? false;
    const b = agora[i] ?? false;
    if (b && !a) apertados.push(i);
    else if (a && !b) soltos.push(i);
  }
  return { apertados, soltos };
}

/**
 * A direcao de menu que o analogico esquerdo esta' pedindo, ou null. So' a
 * dominante: na diagonal, o eixo maior ganha — menu anda em grade, e duas
 * setas de uma vez fariam a selecao pular na diagonal.
 */
export function direcaoDoAnalogico(x: number, y: number): string | null {
  const l = CONTROLE_DE_JOGO.limiarDoMenu;
  if (Math.abs(x) < l && Math.abs(y) < l) return null;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'ArrowRight' : 'ArrowLeft';
  return y > 0 ? 'ArrowDown' : 'ArrowUp';
}

/**
 * Repeticao de direcao segurada, como num console: uma vez na hora, de novo
 * depois de um atraso, e dai em diante num ritmo fixo. Sem isso, segurar o
 * direcional andaria um item por quadro — sessenta por segundo.
 */
export class Repetidor {
  private atual: string | null = null;
  private espera = 0;

  /** Devolve a direcao a disparar NESTE quadro, ou null. */
  passo(direcao: string | null, dt: number): string | null {
    if (direcao !== this.atual) {
      this.atual = direcao;
      this.espera = CONTROLE_DE_JOGO.atrasoDaRepeticao;
      return direcao;
    }
    if (direcao === null) return null;
    this.espera -= dt;
    if (this.espera > 0) return null;
    this.espera += CONTROLE_DE_JOGO.intervaloDaRepeticao;
    return direcao;
  }
}
