import * as THREE from 'three';
import { IMAGEM } from '../config';
import type { Ambiente } from '../world/ambiente';

/**
 * O ACABAMENTO da imagem: a cena vai primeiro pra um alvo em HDR, e a tela
 * recebe essa imagem com brilho, curva de cor e vinheta.
 *
 * Direto na tela, cada material e' cortado em 0..1 na hora em que e'
 * desenhado: o sol, a lampada e a areia clara viram o mesmo branco, e nada
 * pode "brilhar" porque o que passou do teto ja' se perdeu. Em HDR o que passa
 * de 1 continua la', e e' exatamente isso que transborda em volta.
 *
 * Tres coisas que o resto do jogo espera e que moram aqui:
 *
 *   o TONE MAPPING muda de lugar, mas e' o mesmo. Desenhando num alvo, o three
 *   nao aplica a curva nos materiais; quem aplica e' o passe final, com o
 *   mesmo ACES e a mesma exposicao (`renderer.toneMapping`).
 *
 *   ligar e desligar troca o PROGRAMA de todo material (com curva e sem
 *   curva). Por isso so' muda no menu, e o aquecimento passa por aqui.
 *
 *   o TAMANHO segue a tela a cada quadro (`getDrawingBufferSize`): a resolucao
 *   automatica muda a densidade, e um alvo do tamanho antigo sairia borrado.
 *
 * O custo e' de preenchimento, que contagem de desenho nao mostra: ver "Como
 * medir o quadro" no CLAUDE.md.
 */

const VERTICE = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

/**
 * Reduz a' metade com treze amostras. Na primeira reducao entra o limiar (so' o
 * que passa dele brilha) e o peso pelo claro: sem o peso, um unico pixel de
 * reflexo na agua viraria um clarao piscando do tamanho da bola.
 */
const REDUZIR = `
  varying vec2 vUv;
  uniform sampler2D origem;
  uniform vec2 pixel;
  uniform float limiar, joelho;
  vec3 ler(vec2 d) {
    vec3 c = min(texture2D(origem, vUv + d * pixel).rgb, vec3(24.0));
    if (limiar <= 0.0) return c;
    float claro = max(c.r, max(c.g, c.b));
    float macio = clamp(claro - limiar + joelho, 0.0, 2.0 * joelho);
    float passa = max(claro - limiar, macio * macio / (4.0 * joelho + 1e-4)) / max(claro, 1e-4);
    c *= passa;
    return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25);
  }
  void main() {
    vec3 meio = (ler(vec2(-1.0, -1.0)) + ler(vec2(1.0, -1.0)) + ler(vec2(-1.0, 1.0)) + ler(vec2(1.0, 1.0))) * 0.125;
    vec3 cantos = (ler(vec2(-2.0, -2.0)) + ler(vec2(2.0, -2.0)) + ler(vec2(-2.0, 2.0)) + ler(vec2(2.0, 2.0))) * 0.03125;
    vec3 lados = (ler(vec2(0.0, -2.0)) + ler(vec2(-2.0, 0.0)) + ler(vec2(2.0, 0.0)) + ler(vec2(0.0, 2.0))) * 0.0625;
    gl_FragColor = vec4(meio + cantos + lados + ler(vec2(0.0)) * 0.125, 1.0);
  }`;

/** Aumenta com uma tenda de nove amostras, somando no nivel de cima. */
const AUMENTAR = `
  varying vec2 vUv;
  uniform sampler2D origem;
  uniform vec2 pixel;
  void main() {
    vec3 s = texture2D(origem, vUv).rgb * 4.0;
    s += (texture2D(origem, vUv + vec2(pixel.x, 0.0)).rgb + texture2D(origem, vUv - vec2(pixel.x, 0.0)).rgb
        + texture2D(origem, vUv + vec2(0.0, pixel.y)).rgb + texture2D(origem, vUv - vec2(0.0, pixel.y)).rgb) * 2.0;
    s += texture2D(origem, vUv + pixel).rgb + texture2D(origem, vUv - pixel).rgb
       + texture2D(origem, vUv + vec2(pixel.x, -pixel.y)).rgb + texture2D(origem, vUv + vec2(-pixel.x, pixel.y)).rgb;
    gl_FragColor = vec4(s / 16.0, 1.0);
  }`;

/**
 * O passe final. A cor e' mexida DEPOIS da curva, em raiz quadrada (perto de
 * como o olho ve'): contraste em luz linear esmaga a sombra inteira antes de
 * mudar qualquer coisa no meio.
 */
const REVELAR = `
  varying vec2 vUv;
  uniform sampler2D cena, brilhos;
  uniform float brilho, vinheta, saturacao, contraste, proporcao, puxao;
  uniform vec3 sombras, luzes;
  uniform vec2 foco;
  float sorte(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
  void main() {
    vec2 doMeio = vUv - 0.5;
    vec3 c = texture2D(cena, vUv).rgb;
    if (puxao > 0.001) {
      // O golpe puxa a imagem pro ponto da pancada: rastro radial, SO' na borda.
      // Em volta da bola tudo fica nitido — e' pra la' que se esta' olhando.
      vec2 raio = (vUv - foco) * vec2(proporcao, 1.0);
      float longe = smoothstep(0.45, 1.3, length(raio)) * puxao;
      vec2 passo = (vUv - foco) * longe * 0.013;
      for (int i = 1; i <= 5; i++) c += texture2D(cena, vUv - passo * float(i)).rgb;
      c /= 6.0;
    }
    c += texture2D(brilhos, vUv).rgb * brilho;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>

    vec3 g = sqrt(max(gl_FragColor.rgb, 0.0));
    float claro = dot(g, vec3(0.299, 0.587, 0.114));
    g = mix(vec3(claro), g, saturacao);
    g = (g - 0.5) * contraste + 0.5;
    // A sombra puxa pra uma cor e a luz pra outra: e' o que separa "cena
    // filmada" de "cena com filtro por cima".
    vec3 daSombra = sombras - dot(sombras, vec3(0.333));
    vec3 daLuz = luzes - dot(luzes, vec3(0.333));
    g += daSombra * (1.0 - claro) * (1.0 - claro) * 0.16 + daLuz * claro * claro * 0.1;
    vec2 q = doMeio * vec2(mix(1.0, proporcao, 0.35), 1.0);
    g *= 1.0 - vinheta * smoothstep(0.32, 0.86, length(q));
    // Meio nivel de ruido: sem ele, o degrade do ceu sai em faixas.
    g += (sorte(gl_FragCoord.xy) - 0.5) / 255.0;
    g = clamp(g, 0.0, 1.0);
    gl_FragColor.rgb = g * g;
    #include <colorspace_fragment>
  }`;

export class Imagem {
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly geometria = new THREE.PlaneGeometry(2, 2);
  private readonly reduzir: THREE.ShaderMaterial;
  private readonly aumentar: THREE.ShaderMaterial;
  private readonly revelar: THREE.ShaderMaterial;
  private readonly tela: THREE.Mesh;

  private cena: THREE.WebGLRenderTarget | null = null;
  private niveis: THREE.WebGLRenderTarget[] = [];
  private readonly tamanho = new THREE.Vector2();

  private pedida = false;
  /** Esta placa desenha em HDR? Sem isso, a imagem fica no caminho direto. */
  readonly suportada: boolean;

  /** Quanto o golpe puxa a imagem, de 0 a 1. Escrito a cada quadro por quem sente a pancada. */
  puxao = 0;
  /** Em volta de que ponto do quadro (0 a 1): onde a bola foi batida. */
  readonly foco = new THREE.Vector2(0.5, 0.5);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.suportada = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const doPasse = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VERTICE, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.reduzir = doPasse(REDUZIR, {
      origem: { value: null }, pixel: { value: new THREE.Vector2() }, limiar: { value: 0 }, joelho: { value: IMAGEM.joelho },
    });
    this.aumentar = doPasse(AUMENTAR, {
      origem: { value: null }, pixel: { value: new THREE.Vector2() },
    }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.revelar = doPasse(REVELAR, {
      cena: { value: null }, brilhos: { value: null },
      brilho: { value: 0 }, vinheta: { value: 0 }, saturacao: { value: 1 }, contraste: { value: 1 },
      proporcao: { value: 1 }, puxao: { value: 0 }, foco: { value: this.foco },
      sombras: { value: new THREE.Color() }, luzes: { value: new THREE.Color() },
    });
    this.tela = new THREE.Mesh(this.geometria, this.revelar);
    this.tela.frustumCulled = false;
    // Um quadro sao varios passes: o contador do three zera a cada um, e o F3
    // mostraria so' o ultimo. Quem zera e' `desenhar`.
    renderer.info.autoReset = false;
  }

  get ligada(): boolean {
    return this.pedida && this.suportada;
  }

  definir(ligada: boolean): void {
    this.pedida = ligada;
    if (!this.ligada) this.soltarAlvos();
  }

  /** O acabamento da hora. A exposicao e' do renderer: vale ligada ou desligada. */
  aplicar({ cores, valores }: Ambiente): void {
    this.renderer.toneMappingExposure = valores.exposicao;
    const u = this.revelar.uniforms;
    u.brilho!.value = valores.brilho;
    u.vinheta!.value = valores.vinheta;
    u.saturacao!.value = valores.saturacao;
    u.contraste!.value = valores.contraste;
    (u.sombras!.value as THREE.Color).copy(cores.sombras);
    (u.luzes!.value as THREE.Color).copy(cores.luzes);
  }

  desenhar(scene: THREE.Scene, camera: THREE.Camera): void {
    const renderer = this.renderer;
    renderer.info.reset();
    if (!this.ligada) {
      renderer.render(scene, camera);
      return;
    }

    this.acertarAlvos();
    renderer.setRenderTarget(this.cena);
    renderer.render(scene, camera);

    // Do cheio pro pequeno: cada nivel e' o anterior pela metade.
    let origem = this.cena!;
    this.niveis.forEach((nivel, i) => {
      this.reduzir.uniforms.origem!.value = origem.texture;
      (this.reduzir.uniforms.pixel!.value as THREE.Vector2).set(1 / origem.width, 1 / origem.height);
      this.reduzir.uniforms.limiar!.value = i === 0 ? IMAGEM.limiar : 0;
      this.passe(this.reduzir, nivel);
      origem = nivel;
    });

    // E de volta, somando: o halo largo vem do nivel menor, o fechado do maior.
    const limpava = renderer.autoClear;
    renderer.autoClear = false;
    for (let i = this.niveis.length - 1; i > 0; i--) {
      const menor = this.niveis[i]!;
      this.aumentar.uniforms.origem!.value = menor.texture;
      (this.aumentar.uniforms.pixel!.value as THREE.Vector2).set(1 / menor.width, 1 / menor.height);
      this.passe(this.aumentar, this.niveis[i - 1]!);
    }
    renderer.autoClear = limpava;

    const u = this.revelar.uniforms;
    u.cena!.value = this.cena!.texture;
    u.brilhos!.value = this.niveis[0]!.texture;
    u.proporcao!.value = this.cena!.width / this.cena!.height;
    u.puxao!.value = this.puxao;
    this.passe(this.revelar, null);
  }

  private passe(material: THREE.ShaderMaterial, alvo: THREE.WebGLRenderTarget | null): void {
    this.tela.material = material;
    this.renderer.setRenderTarget(alvo);
    this.renderer.render(this.tela, this.camera);
  }

  private acertarAlvos(): void {
    this.renderer.getDrawingBufferSize(this.tamanho);
    const w = Math.max(2, this.tamanho.x);
    const h = Math.max(2, this.tamanho.y);
    if (this.cena && this.cena.width === w && this.cena.height === h) return;
    this.soltarAlvos();
    this.cena = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: IMAGEM.amostras });
    let nw = w;
    let nh = h;
    for (let i = 0; i < IMAGEM.niveis; i++) {
      nw = Math.max(2, Math.round(nw / 2));
      nh = Math.max(2, Math.round(nh / 2));
      this.niveis.push(new THREE.WebGLRenderTarget(nw, nh, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
  }

  private soltarAlvos(): void {
    this.cena?.dispose();
    this.cena = null;
    for (const n of this.niveis) n.dispose();
    this.niveis = [];
  }

  dispose(): void {
    this.soltarAlvos();
    this.geometria.dispose();
    this.reduzir.dispose();
    this.aumentar.dispose();
    this.revelar.dispose();
  }
}
