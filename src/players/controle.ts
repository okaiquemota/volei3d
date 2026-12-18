import * as THREE from 'three';
import type { Input } from '../core/Input';
import { clamp } from '../core/math';

const _ndc = new THREE.Vector2();
const _raio = new THREE.Raycaster();
const _planoDoChao = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const _frente = new THREE.Vector3();
const _direita = new THREE.Vector3();

/**
 * A direcao que o teclado esta' pedindo, em espaco de MUNDO.
 *
 * Relativa a' CAMERA, nao ao corpo: com a camera mantendo o rumo, "pra frente"
 * e' sempre pra frente na tela, e o controle nao inverte quando o personagem
 * vira pra pegar uma bola lateral.
 *
 * Mora aqui porque quem joga e quem passeia leem o mesmo teclado, e duas copias
 * desta conta e' exatamente uma a mais do que se pode manter certa.
 */
export function direcaoDoTeclado(
  input: Input,
  camera: THREE.PerspectiveCamera | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  const x = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0)
          - (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
  const z = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0)
          - (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
  // O joystick de toque soma por cima do teclado. Os dois juntos passam de 1
  // na diagonal, e quem corta e' o `Motor.moverPara`, que normaliza.
  const ax = clamp(x + input.eixoX, -1, 1);
  const az = clamp(z + input.eixoZ, -1, 1);

  if (camera) {
    camera.getWorldDirection(_frente);
    _frente.y = 0;
    _frente.normalize();
    /**
     * `cross(frente, cima)` JA' e' a direita da tela — nao inverta.
     *
     * Com a camera olhando pra -Z (o caso canonico) a conta devolve +X, que e'
     * a direita. Com a nossa camera, que fica atras do jogador Home e olha pra
     * +Z, ela devolve -X — e -X e' mesmo a direita de quem olha naquela
     * direcao. Um negate() aqui troca o A com o D, e como o D passa a andar pra
     * esquerda o erro parece "o controle esta' espelhado" em vez de "a conta
     * esta' errada".
     */
    _direita.crossVectors(_frente, THREE.Object3D.DEFAULT_UP);
  } else {
    _frente.set(0, 0, 1);
    _direita.set(1, 0, 0);
  }

  return out.set(0, 0, 0)
    .addScaledVector(_frente, az)
    .addScaledVector(_direita, ax);
}

/**
 * O ponto do chao embaixo do cursor (ou do dedo, ou da mira do controle — tudo
 * vira `pointerX/Y` no `Input`). False se o ponteiro ainda nao andou ou se o
 * raio nao bate no chao (cursor no ceu).
 *
 * Mora aqui pelo mesmo motivo da direcao: o `Human` mira com isto, e o
 * visitante do jogo online tambem — duas copias da conta seriam duas miras.
 */
export function miraDoPonteiro(
  input: Input,
  camera: THREE.PerspectiveCamera,
  alturaDoChao: number,
  out: THREE.Vector3,
): boolean {
  if (!input.pointerMoved) return false;
  _ndc.set(
    (input.pointerX / window.innerWidth) * 2 - 1,
    -(input.pointerY / window.innerHeight) * 2 + 1,
  );
  _raio.setFromCamera(_ndc, camera);
  _planoDoChao.constant = -alturaDoChao;
  return _raio.ray.intersectPlane(_planoDoChao, out) !== null;
}
