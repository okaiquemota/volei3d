import * as THREE from 'three';
import { BALL, CAUDA } from '../config';
import { clamp01, lerp } from '../core/math';

const _tangente = new THREE.Vector3();
const _paraCamera = new THREE.Vector3();
const _lado = new THREE.Vector3();

/**
 * O risco atras da bola, na cor de quem bateu.
 *
 * Bola a 24 m/s anda quarenta centimetros por quadro: o olho ve' duas bolas
 * soltas, e nao uma bola indo. A cauda liga as duas, e conta de graca de quem e'
 * o golpe e o quanto ele foi forte. Num passe ela nao existe.
 *
 * Uma fita de poucos pontos, sempre de lado pra camera. O ponto da frente e' a
 * bola de agora; os outros sao guardados por TEMPO, e nao por quadro, senao a
 * 144 qps a cauda sairia com metade do tamanho.
 *
 * A FORMA sai do comprimento, e nao da idade: do tamanho da bola na frente, cheia
 * logo atras e em ponta no fim. So' com a idade, a cauda nova ainda nao tinha
 * ponto velho nenhum, e o golpe mais forte do jogo saia como uma barra cortada
 * reta nas duas pontas.
 */
export class CaudaDaBola {
  readonly objeto: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly n = CAUDA.pontos;
  /** x, y, z, idade, forca — do mais novo pro mais velho. */
  private readonly pontos = new Float32Array(CAUDA.pontos * 5);
  private usados = 0;
  private desdeOUltimo = 0;
  private readonly posicao: THREE.BufferAttribute;
  private readonly forca: THREE.BufferAttribute;
  private largura = 1;
  private dura: number = CAUDA.dura;

  constructor() {
    const geo = new THREE.BufferGeometry();
    this.posicao = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.forca = new THREE.BufferAttribute(new Float32Array(this.n * 4), 2).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    geo.setAttribute('position', this.posicao);
    geo.setAttribute('forca', this.forca);
    const indices: number[] = [];
    for (let i = 0; i < this.n - 1; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(indices);

    this.objeto = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { cor: { value: new THREE.Color(1, 1, 1) }, cobre: { value: CAUDA.cobre }, corpo: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec2 forca;
        varying vec2 vForca;
        void main() {
          vForca = forca;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 cor;
        uniform float cobre;
        uniform float corpo;
        varying vec2 vForca;
        void main() {
          float meio = 1.0 - vForca.y * vForca.y;
          float a = 1.0 - pow(1.0 - vForca.x * meio, corpo);
          if (a < 0.004) discard;
          // O miolo e' mais claro que a borda: brasa, e nao fita. So' a parte que
          // soma clareia: a que cobre existe pra guardar a cor.
          gl_FragColor = vec4(mix(cor, vec3(dot(cor, vec3(0.4)) + 0.7), meio * meio * (1.0 - cobre)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * cobre);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
    }));
    this.objeto.frustumCulled = false;
    this.objeto.renderOrder = 9;
  }

  /** Golpe novo: a cauda recomeca, na cor de quem bateu. */
  bater(cor: number, ehSuper = false): void {
    this.zerar();
    const { cor: tinta, cobre, corpo } = this.objeto.material.uniforms;
    // Clara demais a curva de cor lava o rosa. A comum soma, e precisa da folga.
    (tinta!.value as THREE.Color).setHex(cor).multiplyScalar(ehSuper ? 1.15 : 1.5);
    cobre!.value = ehSuper ? CAUDA.daSuper.cobre : CAUDA.cobre;
    corpo!.value = ehSuper ? CAUDA.daSuper.corpo : 1;
    this.largura = ehSuper ? CAUDA.daSuper.largura : 1;
    this.dura = ehSuper ? CAUDA.daSuper.dura : CAUDA.dura;
  }

  /** Visivel, mesmo sem nada pra mostrar: compila o programa no aquecimento. */
  prepararAquecimento(): void {
    this.objeto.visible = true;
  }

  zerar(): void {
    this.usados = 0;
    this.desdeOUltimo = 0;
    this.objeto.visible = false;
  }

  /** `dt` do JOGO: em camera lenta a cauda arrasta junto com a bola. */
  update(dt: number, bola: THREE.Vector3, velocidade: number, camera: THREE.Vector3): void {
    const forca = clamp01((velocidade - CAUDA.leve) / (CAUDA.cheia - CAUDA.leve));
    const p = this.pontos;
    for (let i = 0; i < this.usados; i++) p[i * 5 + 3]! += dt;
    while (this.usados > 0 && p[(this.usados - 1) * 5 + 3]! > this.dura) this.usados--;

    this.desdeOUltimo += dt;
    if (this.usados < 2 || this.desdeOUltimo >= this.dura / (this.n - 2)) {
      this.desdeOUltimo = 0;
      p.copyWithin(5, 0, (this.n - 1) * 5);
      this.usados = Math.min(this.n, this.usados + 1);
    }
    p[0] = bola.x; p[1] = bola.y; p[2] = bola.z; p[3] = 0; p[4] = forca;

    let comprimento = 0;
    for (let i = 1; i < this.usados; i++) comprimento += this.passo(i);

    let acesa = false;
    let ate = 0;
    for (let i = 0; i < this.n; i++) {
      if (i > 0 && i < this.usados) ate += this.passo(i);
      const j = Math.min(i, this.usados - 1) * 5;
      const antes = Math.max(0, Math.min(i, this.usados - 1) - 1) * 5;
      const depois = Math.min(this.usados - 1, i + 1) * 5;
      _tangente.set(p[antes]! - p[depois]!, p[antes + 1]! - p[depois + 1]!, p[antes + 2]! - p[depois + 2]!);
      _paraCamera.set(camera.x - p[j]!, camera.y - p[j + 1]!, camera.z - p[j + 2]!);
      _lado.crossVectors(_tangente, _paraCamera);
      const comprido = _lado.length();
      const idade = p[j + 3]! / this.dura;
      const falta = comprimento > 0 ? 1 - ate / comprimento : 1;
      const cheia = lerp(1, this.largura, clamp01(ate / CAUDA.abre)) * Math.pow(falta, CAUDA.ponta);
      const meia = comprido < 1e-6 ? 0 : (BALL.radius * 0.95 * cheia) / comprido;
      const a = i >= this.usados ? 0 : p[j + 4]! * (1 - idade) * (1 - idade) * 0.8 * Math.sqrt(falta);
      if (a > 0.01) acesa = true;
      this.posicao.setXYZ(i * 2, p[j]! + _lado.x * meia, p[j + 1]! + _lado.y * meia, p[j + 2]! + _lado.z * meia);
      this.posicao.setXYZ(i * 2 + 1, p[j]! - _lado.x * meia, p[j + 1]! - _lado.y * meia, p[j + 2]! - _lado.z * meia);
      this.forca.setXY(i * 2, a, 1);
      this.forca.setXY(i * 2 + 1, a, -1);
    }
    this.objeto.visible = acesa;
    if (!acesa) return;
    this.posicao.needsUpdate = true;
    this.forca.needsUpdate = true;
  }

  /** Quantos metros de um ponto guardado pro da frente dele. */
  private passo(i: number): number {
    const p = this.pontos;
    const j = i * 5;
    return Math.hypot(p[j]! - p[j - 5]!, p[j + 1]! - p[j - 4]!, p[j + 2]! - p[j - 3]!);
  }

  dispose(): void {
    this.objeto.geometry.dispose();
    this.objeto.material.dispose();
  }
}
