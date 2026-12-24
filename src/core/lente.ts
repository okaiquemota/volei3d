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
