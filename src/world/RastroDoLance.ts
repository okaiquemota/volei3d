import * as THREE from 'three';
import { RASTRO } from '../config';
import type { GravadorDoLance } from '../core/rastro';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _cor = new THREE.Color();

/**
 * O desenho do rastro: bolinhas ao longo do caminho, um `InstancedMesh` so'.
 *
 * Bolinhas, e nao uma linha: `LineBasicMaterial` desenha 1 pixel de largura em
 * qualquer distancia, e a 15 m de camera isso some na areia. E elas crescem do
 * toque pra queda — o olho le a direcao do lance sem seta nenhuma.
 *
 * Sem sombra e sem escrever profundidade: o rastro e' leitura, e nao objeto da
 * cena — nao pode tapar a bola nem os atletas.
 */
export class RastroDoLance {
  readonly objeto: THREE.InstancedMesh;
  private readonly pontos = new Float32Array(RASTRO.pontos * 3);

  constructor() {
    const geo = new THREE.SphereGeometry(RASTRO.raio, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false });
    this.objeto = new THREE.InstancedMesh(geo, mat, RASTRO.pontos);
    this.objeto.frustumCulled = false;
    this.objeto.castShadow = false;
    this.objeto.receiveShadow = false;
    this.objeto.renderOrder = 5;
    this.objeto.count = 0;
  }

  /**
   * Uma instancia so', escondida embaixo da areia: e' o que deixa o
   * `aquecerShaders` compilar o programa de instancia antes da partida (ver
   * CLAUDE.md). O primeiro `mostrar` nao trava o quadro.
   */
  prepararAquecimento(): void {
    if (this.objeto.count > 0) return;
    _m.makeTranslation(0, -50, 0);
    this.objeto.setMatrixAt(0, _m);
    this.objeto.instanceMatrix.needsUpdate = true;
    this.objeto.count = 1;
  }

  /** Depois do aquecimento: some de vez ate' o primeiro ponto. */
  esconder(): void {
    this.objeto.count = 0;
  }

  /** Desenha o lance gravado, na cor de quem bateu por ultimo. */
  mostrar(gravador: GravadorDoLance, cor: number): void {
    const n = gravador.amostrar(RASTRO.pontos, this.pontos);
    if (n < 2) { this.esconder(); return; }
    _cor.setHex(cor);
    (this.objeto.material as THREE.MeshBasicMaterial).color.copy(_cor);
    for (let i = 0; i < n; i++) {
      _p.set(this.pontos[i * 3]!, this.pontos[i * 3 + 1]!, this.pontos[i * 3 + 2]!);
      // Do toque (pequena) pra queda (do tamanho cheio): a direcao do lance.
      const k = 0.45 + 0.55 * (i / (n - 1));
      _s.setScalar(i === n - 1 ? 1.8 : k);
      _m.compose(_p, _q, _s);
      this.objeto.setMatrixAt(i, _m);
    }
    this.objeto.count = n;
    this.objeto.instanceMatrix.needsUpdate = true;
  }
}
