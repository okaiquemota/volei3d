import * as THREE from 'three';
import { COLORS, MERGULHO, PARTICULAS } from '../config';
import type { Motor } from '../players/Motor';
import { GLSL_DA_POCA, LUZ_DA_HORA } from './luzDaHora';

/** O desenho de cada particula. O numero vai pro shader. */
const GRAO = 0;
const POEIRA = 1;
const ANEL = 2;
const PAPEL = 3;
const CLARAO = 4;
/** O anel deitado: a onda que a bola abre no chao. */
const ONDA = 5;
/** O buraco que fica na areia, com a borda levantada. */
const MARCA = 6;

interface Particula {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Segundos que faltam, e com quantos nasceu. */
  vida: number; total: number;
  /** Tamanho (meio lado, m) ao nascer e ao morrer. */
  de: number; ate: number;
  r: number; g: number; b: number; a: number;
  forma: number;
  giro: number; vgiro: number;
  gravidade: number; arrasto: number;
  /** Quanto a luz da cena vale nela (1 areia, 0 clarao) e quanto ela SOMA em vez de cobrir. */
  luz: number; soma: number;
  /** Anda no relogio, e nao no tempo do jogo: o clarao tem que abrir com o mundo congelado. */
  relogio: boolean;
}

const nova = (): Particula => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, vida: 0, total: 1, de: 0, ate: 0, r: 1, g: 1, b: 1, a: 1,
  forma: GRAO, giro: 0, vgiro: 0, gravidade: 0, arrasto: 0, luz: 1, soma: 0, relogio: false,
});

/** O que os pes de cada corpo faziam no quadro passado. */
interface Pes {
  x: number; z: number; andou: number; noChao: boolean; mergulhando: boolean; raspando: number; faisca: number;
}

const _areia = new THREE.Color(COLORS.areiaNoAr);
/** A de baixo, umida: metade dos graos. So' com a clara, o jato some contra a areia ao sol. */
const _umida = new THREE.Color(COLORS.sand).multiplyScalar(0.55);
const _cor = new THREE.Color();
const sorte = (de: number, ate: number): number => de + Math.random() * (ate - de);

/**
 * Tudo que voa: areia do quique, do mergulho e da corrida, o clarao do golpe e
 * o papel picado da vitoria.
 *
 * Um desenho so', instanciado, com a lista de particulas viva no comeco do
 * vetor: morreu, a ultima toma o lugar dela. Nada e' alocado depois do
 * construtor — uma cortada levanta quarenta graos de uma vez, no pior momento
 * possivel pro coletor de lixo.
 *
 * A areia no ar recebe a luz da HORA (`LUZ_DA_HORA`), e nao uma cor pronta: a
 * mesma poeira e' dourada na tarde e azul fora do refletor de noite. Sem isso
 * ela brilhava no escuro.
 */
export class Particulas {
  readonly objeto: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  private readonly lista: Particula[] = Array.from({ length: PARTICULAS.maximo }, nova);
  private vivas = 0;
  private vez = 0;
  private readonly lugar: THREE.InstancedBufferAttribute;
  private readonly tinta: THREE.InstancedBufferAttribute;
  private readonly jeito: THREE.InstancedBufferAttribute;
  private readonly pes = new WeakMap<object, Pes>();

  /** O chao e' fofo? Na areia tudo levanta; no taco so' sobe um po' ralo. */
  fofo = true;

  constructor() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const atributo = (): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(PARTICULAS.maximo * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.lugar = atributo();
    this.tinta = atributo();
    this.jeito = atributo();
    geo.setAttribute('lugar', this.lugar);
    geo.setAttribute('tinta', this.tinta);
    geo.setAttribute('jeito', this.jeito);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        escuroDaHora: LUZ_DA_HORA.escuro,
        pocasDeLuz: LUZ_DA_HORA.pocas,
        luzDireta: LUZ_DA_HORA.direta,
        luzEmVolta: LUZ_DA_HORA.emVolta,
      },
      vertexShader: /* glsl */ `
        attribute vec4 lugar;
        attribute vec4 tinta;
        attribute vec4 jeito;
        uniform vec3 luzDireta, luzEmVolta;
        varying vec2 vCanto;
        varying vec4 vTinta;
        varying vec2 vForma;
        ${GLSL_DA_POCA}
        void main() {
          vCanto = position.xy;
          vForma = vec2(jeito.x, jeito.w);
          float c = cos(jeito.y), s = sin(jeito.y);
          vec2 p = position.xy;
          float papel = step(2.5, jeito.x) * step(jeito.x, 3.5);
          // O papel tomba: visto de lado ele some, e e' o que faz ele piscar.
          p.x *= mix(1.0, jeito.w * 0.8, papel);
          vec2 q = mat2(c, s, -s, c) * p * lugar.w;
          float deitado = step(4.5, jeito.x);
          vec4 centro = viewMatrix * vec4(lugar.xyz + vec3(q.x, 0.0, q.y) * deitado, 1.0);
          // Papel que passa rente a' lente vira um retangulo do tamanho da tela.
          float perto = smoothstep(0.7, 2.2, -centro.z);
          centro.xy += q * (1.0 - deitado) * mix(1.0, perto, papel);
          gl_Position = projectionMatrix * centro;
          vec3 luz = luzEmVolta + luzDireta * claroDaPoca(lugar.xz);
          luz *= mix(1.0, 0.65 + 0.5 * abs(jeito.w), papel);
          vTinta = vec4(tinta.rgb * mix(vec3(1.0), luz, jeito.z), tinta.a);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vCanto;
        varying vec4 vTinta;
        varying vec2 vForma;
        void main() {
          float d = length(vCanto);
          float f = vForma.x;
          vec3 cor = vTinta.rgb;
          float a;
          if (f < 0.5) a = 1.0 - smoothstep(0.5, 1.0, d);
          else if (f < 1.5) {
            // Novelo de po' com luz por cima e sombra embaixo. Um borrao liso, da
            // cor do chao, nao se ve' contra o proprio chao.
            a = 1.0 - smoothstep(0.55, 1.0, d);
            cor *= mix(0.66, 1.16, smoothstep(-0.75, 0.55, vCanto.y));
          }
          else if (f < 2.5) a = max(0.0, 1.0 - abs(d - 0.88) * 9.0);
          else if (f < 3.5) a = 1.0;
          else if (f < 4.5) {
            // Estrela de oito pontas, quatro compridas: o desenho de uma pancada.
            float ang = atan(vCanto.y, vCanto.x);
            // Acabando, as pontas recolhem — apagar no lugar deixava petalas cinzas.
            float raio = (0.2 + 0.8 * pow(abs(cos(ang * 2.0)), 14.0) + 0.38 * pow(abs(sin(ang * 2.0)), 10.0)) * sqrt(vTinta.a);
            a = (1.0 - smoothstep(raio * 0.72, raio, d)) / max(vTinta.a, 0.001);
            cor = mix(cor, vec3(2.2), 1.0 - smoothstep(raio * 0.25, raio * 0.8, d));
          }
          else if (f < 5.5) a = max(0.0, 1.0 - abs(d - 0.82) * 5.0) * smoothstep(0.0, 0.8, d);
          else {
            // Fundo escuro e borda clara: areia que saiu do buraco.
            cor *= mix(0.42, 1.12, smoothstep(0.42, 0.78, d));
            a = 1.0 - smoothstep(0.72, 1.0, d);
          }
          a *= vTinta.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(cor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float soma = f > 2.5 && f < 3.5 ? 0.0 : vForma.y;
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - soma));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.objeto = new THREE.Mesh(geo, mat);
    this.objeto.frustumCulled = false;
    // Depois do mar e da agua rasa, antes do anel da bola.
    this.objeto.renderOrder = 8;
    this.zerar();
  }

  /** Uma embaixo da areia: e' o que faz o aquecimento compilar o programa. */
  prepararAquecimento(): void {
    if (this.vivas === 0) {
      this.lugar.setXYZW(0, 0, -50, 0, 0.1);
      this.lugar.needsUpdate = true;
      this.objeto.geometry.instanceCount = 1;
    }
    this.objeto.visible = true;
  }

  private soltar(): Particula {
    if (this.vivas < this.lista.length) return this.lista[this.vivas++]!;
    this.vez = (this.vez + 1) % this.lista.length;
    return this.lista[this.vez]!;
  }

  private graos(x: number, y: number, z: number, quantos: number, dx: number, dz: number, abre: number, sobe: number): void {
    for (let i = 0; i < quantos; i++) {
      const p = this.soltar();
      const ang = Math.random() * Math.PI * 2;
      const raio = abre * Math.sqrt(Math.random());
      const cor = Math.random() < 0.45 ? _umida : _areia;
      const claro = sorte(0.85, 1.15);
      p.x = x + Math.cos(ang) * 0.05; p.y = y + 0.03; p.z = z + Math.sin(ang) * 0.05;
      p.vx = dx * sorte(0.5, 1.1) + Math.cos(ang) * raio;
      p.vz = dz * sorte(0.5, 1.1) + Math.sin(ang) * raio;
      p.vy = sobe * sorte(0.35, 1);
      p.total = p.vida = sorte(0.35, 0.75);
      p.de = sorte(0.018, 0.05); p.ate = p.de * 0.6;
      p.r = cor.r * claro; p.g = cor.g * claro; p.b = cor.b * claro; p.a = 1;
      p.forma = GRAO; p.giro = 0; p.vgiro = 0;
      p.gravidade = 9.8; p.arrasto = 1.1; p.luz = 1; p.soma = 0; p.relogio = false;
    }
  }

  /** Novelos de po' rente ao chao. `abre` e' a velocidade com que o anel deles se espalha. */
  private poeira(x: number, z: number, quantas: number, dx: number, dz: number, tamanho: number, forca: number, abre = 0): void {
    const vira = Math.random() * Math.PI * 2;
    for (let i = 0; i < quantas; i++) {
      const p = this.soltar();
      const ang = vira + ((i + sorte(-0.3, 0.3)) / quantas) * Math.PI * 2;
      const sai = abre * sorte(0.6, 1.1) + tamanho;
      const t = tamanho * sorte(0.7, 1.25);
      p.x = x + Math.cos(ang) * t * 0.5; p.y = t * 0.55; p.z = z + Math.sin(ang) * t * 0.5;
      p.vx = dx * sorte(0.3, 0.8) + Math.cos(ang) * sai;
      p.vz = dz * sorte(0.3, 0.8) + Math.sin(ang) * sai;
      p.vy = sorte(0.3, 0.9) * (0.4 + tamanho * 2);
      p.total = p.vida = sorte(0.4, 0.75);
      p.de = t * 0.35; p.ate = t;
      p.r = _areia.r; p.g = _areia.g; p.b = _areia.b;
      p.a = forca * (this.fofo ? 0.85 : 0.16);
      p.forma = POEIRA; p.giro = 0; p.vgiro = 0;
      p.gravidade = 0.3; p.arrasto = 3.4; p.luz = 1; p.soma = 0; p.relogio = false;
    }
  }

  private brilho(
    forma: number, x: number, y: number, z: number, de: number, ate: number, vida: number, a: number, cor: THREE.Color, forte: number,
  ): Particula {
    const p = this.soltar();
    p.x = x; p.y = y; p.z = z; p.vx = p.vy = p.vz = 0;
    p.total = p.vida = vida; p.de = de; p.ate = ate;
    p.r = cor.r * forte; p.g = cor.g * forte; p.b = cor.b * forte; p.a = a;
    p.forma = forma; p.giro = forma === CLARAO ? sorte(-0.5, 0.5) : 0; p.vgiro = 0;
    p.gravidade = 0; p.arrasto = 0; p.luz = 0; p.soma = 1; p.relogio = true;
    return p;
  }

  /** O buraco na areia: fica uns segundos, e quem passa a bola por ali ve' onde ela caiu. */
  private marca(x: number, z: number, raio: number, a: number): void {
    if (!this.fofo) return;
    const m = this.brilho(MARCA, x, 0.02, z, raio * 0.8, raio, PARTICULAS.marca, a, _areia, 1);
    m.luz = 1; m.soma = 0; m.relogio = false;
  }

  /** A bola chegou no chao. `forca` de 0 a 1; (vx, vz) e' pra onde ela ia. */
  quique(onde: THREE.Vector3, vx: number, vz: number, forca: number): void {
    if (forca <= 0) return;
    const { x, z } = onde;
    if (this.fofo) {
      this.marca(x, z, 0.16 + forca * 0.24, 0.45 + forca * 0.5);
      this.graos(x, 0, z, Math.round(6 + forca * 40), vx * 0.16, vz * 0.16, 0.7 + forca * 1.7, 1.4 + forca * 4.2);
      this.poeira(x, z, Math.round(2 + forca * 8), vx * 0.08, vz * 0.08, 0.1 + forca * 0.2, 0.6 + forca * 0.4, forca * 2.4);
    }
    if (forca > 0.35) {
      const onda = this.brilho(ONDA, x, 0.03, z, 0.12, 0.5 + forca * 1.1, 0.42, 0.75 * forca, _areia, 1.2);
      onda.luz = 1; onda.soma = 0; onda.relogio = false;
    }
  }

  /** O estalo do contato: um clarao, um anel, e respingos na direcao da bola. */
  estalo(onde: THREE.Vector3, vel: THREE.Vector3, forca: number, cor: number): void {
    if (forca <= 0) return;
    const { x, y, z } = onde;
    _cor.setHex(cor);
    // Em parte cobre e em parte soma: so' somando, contra o ceu claro a estrela
    // e o anel saem brancos e sem desenho.
    this.brilho(CLARAO, x, y, z, 0.28 + forca * 0.4, 0.4 + forca * 0.75, 0.09 + forca * 0.07, 1, _cor, 1.5 + forca).soma = 0.5;
    this.brilho(ANEL, x, y, z, 0.2, 0.4 + forca * 0.75, 0.16 + forca * 0.08, 0.5 + forca * 0.4, _cor, 1.6).soma = 0.3;
    _cor.lerp(_branco, 0.6);
    const v = Math.max(1, vel.length());
    for (let i = 0; i < Math.round(3 + forca * 12); i++) {
      const p = this.brilho(GRAO, x, y, z, sorte(0.012, 0.028), 0.004, sorte(0.18, 0.4), 0.9, _cor, 1.5);
      const r = sorte(2, 7) * (0.5 + forca);
      p.vx = (vel.x / v) * r + sorte(-1.6, 1.6);
      p.vy = (vel.y / v) * r + sorte(-1.2, 2);
      p.vz = (vel.z / v) * r + sorte(-1.6, 1.6);
      p.gravidade = 6; p.arrasto = 3; p.relogio = false;
    }
  }

  /**
   * Quem esta' com a SUPER pronta solta faisca. E' pra ser visto do outro lado
   * da rede: o medidor dele esta' num canto da tela, e quem defende olha pro corpo.
   */
  faiscas(quem: object, motor: Motor, dt: number): void {
    const pes = this.pes.get(quem);
    if (!pes) return;
    pes.faisca += dt;
    if (pes.faisca < PARTICULAS.faisca) return;
    pes.faisca %= PARTICULAS.faisca;
    const { x, y, z } = motor.posicao;
    _cor.setHex(COLORS.super);
    // Uma labareda larga e fraca, que e' o que se ve' de longe, e um grao vivo,
    // que e' o que se ve' de perto. As duas mais cobrem que somam: rosa somado
    // na areia clara vira branco.
    for (const larga of [true, false]) {
      const ang = Math.random() * Math.PI * 2;
      const raio = larga ? sorte(0.05, 0.3) : sorte(0.28, 0.5);
      const p = this.brilho(
        GRAO, x + Math.cos(ang) * raio, y + sorte(0, larga ? 1.1 : 1.5), z + Math.sin(ang) * raio,
        larga ? sorte(0.24, 0.36) : sorte(0.03, 0.055), larga ? 0.05 : 0.008, sorte(0.4, 0.8), larga ? 0.45 : 1, _cor, larga ? 1.4 : 1.15,
      );
      p.soma = larga ? 0.25 : 0; p.vy = sorte(0.9, 2); p.arrasto = 0.8; p.relogio = false;
    }
  }

  /** Papel picado caindo em volta de um ponto. */
  papel(x: number, z: number, meiaX: number, meiaZ: number, quantos: number, cores: readonly number[]): void {
    for (let i = 0; i < quantos; i++) {
      const p = this.soltar();
      _cor.setHex(cores[i % cores.length]!);
      p.x = x + sorte(-meiaX, meiaX); p.y = sorte(4.5, 11); p.z = z + sorte(-meiaZ, meiaZ);
      p.vx = sorte(-0.6, 0.6); p.vy = sorte(-0.5, 0.5); p.vz = sorte(-0.6, 0.6);
      p.total = p.vida = sorte(5, 8.5); p.de = sorte(0.045, 0.075); p.ate = p.de;
      p.r = _cor.r; p.g = _cor.g; p.b = _cor.b; p.a = 1;
      p.forma = PAPEL; p.giro = Math.random() * 6; p.vgiro = sorte(2.5, 6) * (Math.random() < 0.5 ? -1 : 1);
      p.gravidade = 2.6; p.arrasto = 1.9; p.luz = 1; p.soma = 0; p.relogio = false;
    }
  }

  /**
   * O que os pes (e o corpo) de alguem levantam: a passada, o salto, a queda, e
   * o peixinho raspando na areia. Tudo lido do `Motor`, quadro a quadro.
   *
   * Devolve o tanto que o corpo caiu NESTE quadro, de 0 a 1: e' o que o som da
   * areia quer saber.
   */
  seguir(quem: object, motor: Motor, dt: number): number {
    let caiu = 0;
    const { x, z } = motor.posicao;
    let p = this.pes.get(quem);
    if (!p) {
      p = { x, z, andou: 0, noChao: motor.noChao, mergulhando: false, raspando: 0, faisca: 0 };
      this.pes.set(quem, p);
    }
    const passo = Math.hypot(x - p.x, z - p.z);
    // Um salto de lugar (saque, fim de ponto) nao e' passada.
    const colocado = passo > 1.5;
    const v = motor.velocidadeHorizontal;
    const rapidez = Math.hypot(v.x, v.z);
    const tras = rapidez > 0.1 ? -1.3 / rapidez : 0;

    if (!colocado && p.noChao && !motor.noChao) {
      if (this.fofo) this.graos(x, 0, z, 8, v.x * -0.12, v.z * -0.12, 0.9, 1.9);
      this.poeira(x, z, 4, 0, 0, 0.11, 0.8, 0.8);
    } else if (!colocado && !p.noChao && motor.noChao) {
      if (p.mergulhando) {
        if (this.fofo) this.graos(x + v.x * 0.12, 0, z + v.z * 0.12, 40, v.x * 0.5, v.z * 0.5, 1.7, 3.4);
        this.poeira(x + v.x * 0.1, z + v.z * 0.1, 10, v.x * 0.35, v.z * 0.35, 0.24, 1, 1.9);
        p.raspando = 0;
        caiu = 1;
      } else if (motor.ultimoVoo > 0.2) {
        caiu = 0.3;
        if (this.fofo) this.graos(x, 0, z, 12, v.x * 0.1, v.z * 0.1, 1.3, 1.7);
        this.poeira(x, z, 5, 0, 0, 0.13, 0.9, 1.3);
      }
    }

    if (motor.levantando && rapidez > 0.8 && dt > 0) {
      p.raspando += dt;
      if (p.raspando > 0.035) {
        p.raspando = 0;
        const px = x + (v.x / rapidez) * MERGULHO_FRENTE;
        const pz = z + (v.z / rapidez) * MERGULHO_FRENTE;
        if (this.fofo) this.graos(px, 0, pz, 7, v.x * 0.5, v.z * 0.5, 1.1, 2);
        this.marca(px, pz, 0.24, 0.5);
        this.poeira(px, pz, 2, v.x * 0.3, v.z * 0.3, 0.17, 0.9);
      }
    }

    if (colocado || !motor.noChao || !motor.livre || rapidez < PARTICULAS.corrida) p.andou = 0;
    else if (this.fofo) {
      p.andou += passo;
      if (p.andou >= PARTICULAS.passada) {
        p.andou = 0;
        this.graos(x, 0, z, 4, v.x * tras, v.z * tras, 0.45, 1.3);
        this.poeira(x, z, 1, v.x * tras * 0.5, v.z * tras * 0.5, 0.1, 0.8);
      }
    }
    p.x = x; p.z = z; p.noChao = motor.noChao; p.mergulhando = motor.mergulhando;
    return caiu;
  }

  /** Um quadro. `dtJogo` move a areia; `dt`, do relogio, abre o clarao. */
  update(dtJogo: number, dt: number): void {
    const geo = this.objeto.geometry;
    let i = 0;
    while (i < this.vivas) {
      const p = this.lista[i]!;
      const d = p.relogio ? dt : dtJogo;
      p.vida -= d;
      if (p.vida <= 0) {
        this.vivas--;
        this.lista[i] = this.lista[this.vivas]!;
        this.lista[this.vivas] = p;
        continue;
      }
      const freio = Math.exp(-p.arrasto * d);
      p.vx *= freio; p.vz *= freio;
      p.vy = p.vy * freio - p.gravidade * d;
      p.x += p.vx * d; p.y += p.vy * d; p.z += p.vz * d;
      p.giro += p.vgiro * d;
      if (p.y < 0.012 && p.vy < 0) {
        // Pousou: a areia some logo, o papel fica no chao.
        p.y = 0.012; p.vx = p.vy = p.vz = 0; p.gravidade = 0; p.vgiro = 0;
        if (p.forma === GRAO) p.vida = Math.min(p.vida, 0.18);
      }

      const k = 1 - p.vida / p.total;
      const abre = p.forma === GRAO || p.forma === PAPEL ? k : 1 - (1 - k) * (1 - k);
      const some = p.forma === PAPEL ? Math.min(1, p.vida / 0.8)
        : p.forma === GRAO ? Math.min(1, p.vida / 0.15)
        : p.forma === POEIRA ? Math.min(1, (1 - k) * 2.2)
        : p.forma === MARCA ? Math.min(1, p.vida / 2) : 1 - k;
      // O novelo murcha no fim; o resto so' abre.
      const murcha = p.forma === POEIRA ? 1 - k * k * k * 0.75 : 1;
      this.lugar.setXYZW(i, p.x, p.y, p.z, (p.de + (p.ate - p.de) * abre) * murcha);
      this.tinta.setXYZW(i, p.r, p.g, p.b, p.a * some);
      this.jeito.setXYZW(i, p.forma, p.giro, p.luz, p.forma === PAPEL ? Math.cos(p.giro * 1.7) : p.soma);
      i++;
    }
    geo.instanceCount = this.vivas;
    this.objeto.visible = this.vivas > 0;
    if (this.vivas === 0) return;
    this.lugar.needsUpdate = true;
    this.tinta.needsUpdate = true;
    this.jeito.needsUpdate = true;
  }

  /** Quantas estao no ar agora. */
  get quantas(): number { return this.vivas; }

  zerar(): void {
    this.vivas = 0;
    this.objeto.geometry.instanceCount = 0;
    this.objeto.visible = false;
  }

  dispose(): void {
    this.objeto.geometry.dispose();
    this.objeto.material.dispose();
  }
}

const _branco = new THREE.Color(0xffffff);
/** O corpo deitado raspa com o peito, a esta distancia dos pes (m). */
const MERGULHO_FRENTE = Math.sin(MERGULHO.inclinacao) * 1.1;
