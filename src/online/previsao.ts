import * as THREE from 'three';
import { PASSO, novoContatoNaRede, simularBola, type ContatoNaRede } from '../world/Physics';
import type { Colisores } from '../world/buildCourt';
import type { Court } from '../world/Court';

const _contato = new THREE.Vector3();
const _rede: ContatoNaRede = novoContatoNaRede();
const ZERO: Readonly<ContatoNaRede> = novoContatoNaRede();

/**
 * A bola de uma foto, levada `segundos` pra frente. Logica pura, com teste.
 *
 * Entra em espaco LOCAL da quadra (como vem no fio) e sai em MUNDO (como se
 * desenha). A conta e' `simularBola`, a mesma que o anfitriao roda — chao,
 * rede, postes e tudo — em passos de `PASSO`, a regra que sustenta o projeto
 * (ver CLAUDE.md). Por isso adiantar a bola nao inventa nada: enquanto ninguem
 * toca nela, a bola daqui e a de la' sao a mesma.
 *
 * O resto que nao cabe num passo inteiro vai num passo menor, pra bola andar
 * liso entre os quadros em vez de em degraus de um centesimo.
 */
export function preverBola(
  court: Court,
  colisores: Colisores,
  posLocal: readonly [number, number, number],
  velLocal: readonly [number, number, number],
  segundos: number,
  posOut: THREE.Vector3,
  velOut: THREE.Vector3,
): void {
  court.paraMundo(posOut.set(posLocal[0], posLocal[1], posLocal[2]), posOut);
  velOut.set(velLocal[0], velLocal[1], velLocal[2]).applyQuaternion(court.quaternion);
  // Sem o lado de entrada da malha: a foto nao traz, e a bola dentro da rede
  // e' rara e curta. Comeca do zero a cada previsao.
  Object.assign(_rede, ZERO);
  let resta = Math.max(0, segundos);
  while (resta >= PASSO) {
    simularBola(posOut, velOut, court, colisores, PASSO, _contato, _rede);
    resta -= PASSO;
  }
  if (resta > 1e-6) simularBola(posOut, velOut, court, colisores, resta, _contato, _rede);
}
