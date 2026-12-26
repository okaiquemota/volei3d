import * as THREE from 'three';

/**
 * Montagem de peca parada: geometria sem indice e sem UV, com cor por
 * TRIANGULO, ja' no lugar dela no mundo — pronta pra ser juntada com todas as
 * outras numa malha so'. Roda na carga, uma vez.
 */
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _cima = new THREE.Vector3(0, 1, 0);

export type Pintura = (centro: THREE.Vector3, triangulo: number) => THREE.ColorRepresentation;

/** O visual e' facetado de proposito, como o resto do jogo: cada triangulo tem a sua cor. */
export function peca(geo: THREE.BufferGeometry, matriz: THREE.Matrix4 | null, pintura: Pintura): THREE.BufferGeometry {
  const solta = geo.index ? geo.toNonIndexed() : geo;
  if (solta !== geo) geo.dispose();
  solta.deleteAttribute('uv');
  solta.deleteAttribute('normal');
  const pos = solta.getAttribute('position') as THREE.BufferAttribute;
  const cores = new Float32Array(pos.count * 3);
  for (let t = 0; t < pos.count / 3; t++) {
    _a.fromBufferAttribute(pos, t * 3);
    _b.fromBufferAttribute(pos, t * 3 + 1);
    _d.fromBufferAttribute(pos, t * 3 + 2);
    _p.copy(_a).add(_b).add(_d).multiplyScalar(1 / 3);
    _c.set(pintura(_p, t));
    for (let k = 0; k < 3; k++) _c.toArray(cores, (t * 3 + k) * 3);
  }
  solta.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  if (matriz) solta.applyMatrix4(matriz);
  return solta;
}

export function lugar(x: number, y: number, z: number, giroY: number, escala: number, incX = 0, incZ = 0): THREE.Matrix4 {
  _e.set(incX, giroY, incZ, 'YXZ');
  _q.setFromEuler(_e);
  return _m.compose(_p.set(x, y, z), _q, _s.setScalar(escala)).clone();
}

export const cor = (hex: number, variacao: number): THREE.Color => new THREE.Color(hex).multiplyScalar(1 + variacao);

/** Um cano reto de um ponto a outro. */
export function cano(ax: number, ay: number, az: number, bx: number, by: number, bz: number, raio: number, lados = 5, raioNaPonta = raio): THREE.BufferGeometry {
  _a.set(ax, ay, az);
  _b.set(bx, by, bz);
  _d.subVectors(_b, _a);
  const comprimento = _d.length();
  const geo = new THREE.CylinderGeometry(raioNaPonta, raio, comprimento, lados, 1);
  _q.setFromUnitVectors(_cima, _d.normalize());
  return geo.applyMatrix4(_m.compose(_p.addVectors(_a, _b).multiplyScalar(0.5), _q, _s.setScalar(1)));
}

/** Um gerador com semente: a mesma praia, a mesma torcida, em toda carga. */
export function sorteio(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}
