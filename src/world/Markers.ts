import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ANEL, BALL, COLORS, MARCA_DE_VOCE } from '../config';
import { clamp01, lerp } from '../core/math';
import { EMPURRAO_DOS_MARCADORES, empurrarParaFrente } from './chao';
import { peca } from './pecas';

/**
 * Os marcadores no chao, e o anel em volta da bola.
 *
 * O prototipo em Unity prometia isto e nunca entregou: `PlayerController` tinha
 * um `AimPoint` publico com o comentario "o HUD desenha o marcador ai", e o HUD
 * nao desenhava nada. Aqui a falta pesa mais ainda, porque a camera enxerga o
 * campo adversario bem comprimido — mirar num ponto que quase nao se ve' e'
 * chute.
 *
 * Sao tres, e dizem coisas diferentes:
 *
 *   QUEDA (branco)  onde a bola VAI cair. E' previsao, nao intencao. Fraco
 *                   quando quem vai nela e' o parceiro.
 *   MIRA  (azul)    pra onde o SEU ataque vai. E' intencao, nao previsao.
 *   VOCE  (azul com fio branco)  qual dos dois e' voce, em dupla: a camisa e' a
 *                   mesma, e o corpo de costas tambem.
 *
 * O anel da queda aperta conforme a bola chega: alem de mostrar ONDE, mostra
 * QUANDO, que e' metade da decisao de sair correndo ou esperar.
 *
 * Vivem no chao (Y quase zero) em vez de flutuar na altura da bola porque o que
 * se precisa saber e' o ponto do CHAO — a bola a gente ja' ve'.
 *
 * O ANEL e' o contrario: ele diz QUANDO bater, e isso se le' na
 * bola. Fecha enquanto ela chega, e dourado e' a hora (ver `core/contato.ts`).
 */

/**
 * Altura sobre a areia. Pouco, mas o bastante pra nao brigar com o chao.
 *
 * Altura sozinha nao basta: no cenario de modelo o piso da quadra e' uma placa
 * de 2 cm que ENGOLE esta altura, e os dois aneis sumiam dentro dela. Quem
 * resolve e' o empurrao de profundidade, aplicado nos dois materiais abaixo —
 * marcador e' decalque, e decalque ganha de tudo que esta' no chao.
 */
const ALTURA = 0.02;

/** Acima deste tempo de voo o anel para de crescer. */
const TEMPO_CHEIO = 1.2;

/** Destino da cor do anel de mira com a carga cheia. */
const _branco = new THREE.Color(0xfff0c0);

/** As cores do anel da bola: vindo, vindo no ultimo toque permitido, e agora. */
const ANEL_VINDO = new THREE.Color(0xffffff);
const ANEL_ULTIMO = new THREE.Color(0xff8a2a);
const ANEL_AGORA = new THREE.Color(0xffcf3f);

export class Markers {
  readonly group = new THREE.Group();

  private queda: THREE.Group;
  private materialDaQueda!: THREE.MeshBasicMaterial;
  private mira: THREE.Mesh;
  private voce: THREE.Mesh;
  private anel: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly descartaveis: Array<{ dispose(): void }> = [];

  constructor() {
    this.queda = this.criarQueda();
    this.mira = this.criarMira();
    this.voce = this.criarVoce();
    this.anel = this.criarAnel();
    this.group.add(this.queda, this.mira, this.voce, this.anel);
  }

  /**
   * O anel da bola: um quadro sempre de frente pra camera, com o circulo
   * desenhado no shader.
   *
   * No shader, e nao numa `RingGeometry`, por causa do TRACO: ele tem que ter a
   * mesma grossura na tela com o anel aberto ou fechado, e com a camera de
   * ombro ou a tatica. Escalada, a geometria engrossaria junto com o raio.
   *
   * Sem teste de profundidade: e' leitura de jogo, como o HUD, e tem que
   * aparecer por cima do corpo e da rede.
   */
  private criarAnel(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        raio: { value: 1 },
        traco: { value: ANEL.traco },
        cor: { value: ANEL_VINDO.clone() },
        opacidade: { value: 1 },
      },
      vertexShader: /* glsl */ `
        uniform float raio;
        varying vec2 vPonto;
        void main() {
          // Sobra em volta do raio pro traco caber inteiro no quadro.
          vec2 p = position.xy * (raio * 1.25 + 0.05);
          vPonto = p;
          vec4 centro = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          centro.xy += p;
          gl_Position = projectionMatrix * centro;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float raio;
        uniform float traco;
        uniform vec3 cor;
        uniform float opacidade;
        varying vec2 vPonto;
        void main() {
          float d = length(vPonto);
          float pixel = fwidth(d);
          float longe = abs(d - raio) / pixel;
          float meio = traco * 0.5;
          float dentro = 1.0 - smoothstep(meio - 0.6, meio + 0.6, longe);
          // Um fio escuro em volta: branco sobre areia clara sumiria.
          float contorno = 1.0 - smoothstep(meio + 0.6, meio + 2.4, longe);
          float a = max(dentro, contorno * 0.55) * opacidade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.02, 0.025, 0.05), cor, dentro), a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.descartaveis.push(geo, material);

    const mesh = new THREE.Mesh(geo, material);
    // Por ultimo entre os transparentes: agua, nuvem e poeira ficam embaixo.
    mesh.renderOrder = 20;
    mesh.visible = false;
    // O quadro cresce no shader: a esfera de corte da geometria nao sabe disso.
    mesh.frustumCulled = false;
    return mesh;
  }

  private criarQueda(): THREE.Group {
    const grupo = new THREE.Group();

    const anel = new THREE.RingGeometry(0.34, 0.42, 28);
    const ponto = new THREE.CircleGeometry(0.09, 16);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      // Sem escrever profundidade o marcador nunca esconde a bola nem o atleta
      // que passar por cima dele.
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    empurrarParaFrente(material, EMPURRAO_DOS_MARCADORES);
    this.materialDaQueda = material;
    this.descartaveis.push(anel, ponto, material);

    for (const geo of [anel, ponto]) {
      const mesh = new THREE.Mesh(geo, material);
      mesh.rotation.x = -Math.PI / 2;
      grupo.add(mesh);
    }

    grupo.position.y = ALTURA;
    return grupo;
  }

  private criarMira(): THREE.Mesh {
    const geo = new THREE.RingGeometry(0.28, 0.34, 24);
    const material = new THREE.MeshBasicMaterial({
      color: COLORS.home,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    empurrarParaFrente(material, EMPURRAO_DOS_MARCADORES);
    this.descartaveis.push(geo, material);

    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    // Um fio abaixo do de queda: quando os dois coincidem, o que manda e' o
    // branco, que e' o que de fato vai acontecer.
    mesh.position.y = ALTURA - 0.002;
    return mesh;
  }

  /**
   * O anel embaixo de quem joga. Uma malha so': a cor de cada aro mora no vertice.
   *
   * Dois aros porque ele tem que ler nos tres pisos: o azul do time some na quadra
   * azul do ginasio, e o branco some na areia.
   */
  private criarVoce(): THREE.Mesh {
    const { raio, traco, fio } = MARCA_DE_VOCE;
    const aro = (de: number, ate: number, cor: number): THREE.BufferGeometry => peca(new THREE.RingGeometry(de, ate, 40), null, () => cor);
    const geo = mergeGeometries([aro(raio, raio + traco, COLORS.home), aro(raio + traco, raio + traco + fio, 0xffffff)])!;
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false,
    });
    empurrarParaFrente(material, EMPURRAO_DOS_MARCADORES);
    this.descartaveis.push(geo, material);

    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    return mesh;
  }

  /** Embaixo dos pes, no chao mesmo com o corpo no alto: e' tambem a sombra do pulo. */
  mostrarVoce(x: number, chao: number, z: number): void {
    this.voce.visible = true;
    this.voce.position.set(x, chao + ALTURA - 0.004, z);
  }

  esconderVoce(): void {
    this.voce.visible = false;
  }

  /**
   * @param tempoAteCair segundos ate' a bola tocar o chao. Aperta o anel.
   * @param doParceiro quem vai nela e' quem joga comigo: aviso, e nao tarefa.
   */
  mostrarQueda(ponto: THREE.Vector3, tempoAteCair: number, doParceiro = false): void {
    this.materialDaQueda.opacity = doParceiro ? 0.32 : 0.85;
    this.queda.visible = true;
    this.queda.position.set(ponto.x, ponto.y + ALTURA, ponto.z);

    // 1.8x quando a bola ainda esta' longe no tempo, 1x na hora de tocar.
    const escala = 1 + clamp01(tempoAteCair / TEMPO_CHEIO) * 0.8;
    this.queda.scale.setScalar(escala);
  }

  esconderQueda(): void {
    this.queda.visible = false;
  }

  /**
   * @param forca carga do ataque, de 0 a 1. O anel cresce e acende com ela —
   *   o jogador esta' olhando pro alvo, nao pra uma barra no canto da tela.
   */
  mostrarMira(ponto: THREE.Vector3, forca = 0): void {
    this.mira.visible = true;
    this.mira.position.set(ponto.x, ponto.y + ALTURA - 0.002, ponto.z);
    this.mira.scale.setScalar(1 + forca * 0.45);

    const material = this.mira.material as THREE.MeshBasicMaterial;
    material.opacity = 0.5 + forca * 0.45;
    // Do azul do time pro branco quente da carga cheia.
    material.color.setHex(COLORS.home).lerp(_branco, forca);
  }

  esconderMira(): void {
    this.mira.visible = false;
  }

  /**
   * O anel da bola.
   *
   * @param abertura de 1 (acabou de surgir) a 0 (fechado: bata agora).
   * @param ultimo e' o ultimo toque permitido: a bola tem que passar a rede.
   */
  mostrarAnel(centro: THREE.Vector3, abertura: number, ultimo: boolean): void {
    this.anel.visible = true;
    this.anel.position.copy(centro);
    const agora = abertura <= 0;
    const u = this.anel.material.uniforms;
    u.raio!.value = BALL.radius * lerp(ANEL.raioFechado, ANEL.raioAberto, abertura);
    u.traco!.value = (agora ? ANEL.tracoFechado : ANEL.traco) * window.devicePixelRatio;
    (u.cor!.value as THREE.Color).copy(agora ? ANEL_AGORA : ultimo ? ANEL_ULTIMO : ANEL_VINDO);
    // Surge de leve, e firma conforme fecha.
    u.opacidade!.value = 1 - 0.7 * clamp01(abertura);
  }

  esconderAnel(): void {
    this.anel.visible = false;
  }

  /** Deixa todos visiveis pro aquecimento de shaders. */
  prepararAquecimento(): void {
    this.queda.visible = true;
    this.mira.visible = true;
    this.voce.visible = true;
    this.anel.visible = true;
  }

  dispose(): void {
    for (const d of this.descartaveis) d.dispose();
  }
}
