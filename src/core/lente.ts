import { CAMERA } from '../config';

/**
 * O campo de visao VERTICAL pra um formato de tela (largura / altura).
 *
 * E' o vertical que o three pede, e numa tela em pe' isso corta os lados: um
 * celular via 21 graus de largura, e a quadra precisa de uns 58. O jogador saia do
 * quadro andando pro lado. De `aspectoMinimo` pra baixo quem fica parado e' o campo
 * HORIZONTAL: a quadra ocupa a largura da tela, no mesmo tamanho em que apareceria
 * numa tela deitada daquela largura, e o que sobra em cima e embaixo e' ceu e areia
 * — onde o placar e os botoes ja' moram.
 */
export function campoVertical(aspecto: number): number {
  if (aspecto >= CAMERA.aspectoMinimo) return CAMERA.fov;
  const meia = Math.tan((CAMERA.fov * Math.PI) / 360) * (CAMERA.aspectoMinimo / aspecto);
  return (Math.atan(meia) * 360) / Math.PI;
}

/** Um pedaco da altura da tela, em fracoes dela: 0 em cima, 1 embaixo. */
export interface VaoDaTela {
  topo: number;
  base: number;
}

/**
 * A lente e a inclinacao que poem um corpo em pe' EXATAMENTE num vao da tela.
 *
 * E' o criador num celular em pe': as opcoes ficam embaixo, perto do dedo, e o boneco
 * no que sobra acima delas — um tanto que muda de aparelho pra aparelho. Um angulo
 * escrito a' mao acertava um celular e cortava a cabeca no outro.
 *
 * `altura` e' a da camera, `distancia` a dela ate' o corpo no chao, `corpo` o alto da
 * cabeca. Devolve o campo vertical em graus e a inclinacao em radianos (negativa olha
 * pra baixo).
 */
export function caberNoVao(
  vao: VaoDaTela, altura: number, distancia: number, corpo: number, saida: { campo: number; inclinacao: number },
): void {
  const pes = Math.atan2(-altura, distancia);
  const cabeca = Math.atan2(corpo - altura, distancia);
  const emCima = 1 - 2 * vao.topo;
  const embaixo = 1 - 2 * vao.base;
  let p = (pes + cabeca) / 2;
  let meia = 1;
  // Inclinar muda o tamanho e abrir a lente muda o lugar: meia duzia de voltas
  // e os dois assentam.
  for (let i = 0; i < 12; i++) {
    const c = Math.tan(cabeca - p);
    const b = Math.tan(pes - p);
    meia = (c - b) / (emCima - embaixo);
    p += Math.atan((c + b) / 2) - Math.atan((meia * (emCima + embaixo)) / 2);
  }
  saida.campo = (Math.atan(meia) * 360) / Math.PI;
  saida.inclinacao = p;
}
