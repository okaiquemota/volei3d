import type * as THREE from 'three';
import { FESTA } from '../config';
import { clamp, clamp01 } from './math';

/**
 * O fim do set: quando cada coisa acontece, e onde a camera fica. Logica pura,
 * com teste. Quem mexe na camera, na tela e nos atletas e' o `Game`.
 *
 * A camera de jogo e' presa a' quadra de proposito (a mira e' um pixel da tela).
 * Aqui ninguem mais mira: e' a unica hora em que ela pode ir ate' a pessoa.
 *
 * Tudo no espaco da QUADRA: chao em y = 0, rede em z = 0.
 */

/** Quanto do voo da camera ja' foi, de 0 a 1, `t` segundos depois da ultima bola. */
export function vooDaFesta(t: number): number {
  const k = clamp01((t - FESTA.camera) / FESTA.viagem);
  // Saida e chegada bem macias: e' um plano de cinema, e nao a camera do jogo.
  return k * k * k * (k * (6 * k - 15) + 10);
}

interface Lugar { x: number; z: number }

const quadro = (aspecto: number): { distancia: number; olhar: number; noQuadro: number } =>
  aspecto < 1 ? FESTA.emPe : FESTA.deitado;

/** A camera a este angulo em volta do corpo: cabe na zona livre, e do lado certo da rede? */
function cabe(eu: Lugar, angulo: number, distancia: number): boolean {
  const lado = eu.z < 0 ? -1 : 1;
  const x = eu.x + Math.sin(angulo) * distancia;
  const z = (eu.z + Math.cos(angulo) * distancia) * lado;
  return Math.abs(x) <= FESTA.limiteX && z <= FESTA.limiteZ && z >= FESTA.daRede;
}

/**
 * De que lado do corpo a camera fica: o angulo em volta dele, 0 = +Z.
 *
 * Quase atras de quem jogou, na linha que vem do adversario, e aberta o bastante
 * pra ele aparecer do lado DIREITO do corpo — a esquerda da tela e' do resultado.
 * Quem ganhou se vira pra ca', com a rede e o outro ao fundo; quem perdeu fica de
 * costas, olhando o outro comemorar. A camera e' a mesma nos dois.
 *
 * No fundo da quadra ela nao cabe atras de ninguem: ai' gira em volta do corpo
 * ate' o primeiro angulo em que cabe.
 */
export function anguloDaFesta(eu: Lugar, ele: Lugar, aspecto: number): number {
  const { distancia } = quadro(aspecto);
  const dx = eu.x - ele.x;
  const dz = eu.z - ele.z;
  const entre = Math.max(0.5, Math.hypot(dx, dz));
  // Lei dos senos no triangulo camera, eu e ele: o angulo no corpo que faz os
  // dois aparecerem separados por `doOutro` na tela.
  const abre = FESTA.doOutro + Math.asin(clamp((distancia * Math.sin(FESTA.doOutro)) / entre, 0, 1));
  const queria = Math.atan2(dx, dz) + abre;

  const passo = Math.PI / 36;
  for (let i = 0; i <= 36; i++) {
    if (cabe(eu, queria + i * passo, distancia)) return queria + i * passo;
    if (cabe(eu, queria - i * passo, distancia)) return queria - i * passo;
  }
  return queria;
}

/**
 * A camera a este angulo, e o ponto pra onde ela olha.
 *
 * O corpo fica a' direita do meio porque ela mira DO LADO dele: `k` e' a
 * distancia, no plano do corpo, que vale `noQuadro` da meia largura da tela.
 */
export function cameraDaFesta(
  eu: Lugar, angulo: number, fov: number, aspecto: number, posicao: THREE.Vector3, alvo: THREE.Vector3,
): void {
  const { distancia, olhar, noQuadro } = quadro(aspecto);
  const s = Math.sin(angulo);
  const c = Math.cos(angulo);
  posicao.set(eu.x + s * distancia, FESTA.altura, eu.z + c * distancia);

  const k = noQuadro * Math.tan((fov * Math.PI) / 360) * aspecto * distancia;
  // A direita da tela, pra quem olha de `angulo` pro corpo, e' (cos, 0, -sen).
  alvo.set(eu.x - c * k, olhar, eu.z + s * k);
}
