import * as THREE from 'three';
import { COLORS } from '../config';

/**
 * Texturas desenhadas em canvas — nada de baixar imagem.
 *
 * Mesma escolha do rpk.fps, e aqui da' pra ir ate' o fim: o volei nao tem um
 * unico arquivo binario, entao o build de arquivo unico sai 100% funcional.
 *
 * Sao tres superficies, e cada uma resolve um problema diferente:
 *
 * - AREIA: grao fino. O que faz areia parecer areia de longe nao e' a cor, e'
 *   a variacao em alta frequencia sob luz rasante. Por isso ela leva mapa de
 *   relevo derivado do proprio albedo — a mesma ideia da arena do rpk.fps,
 *   com ganho baixo (la' a licao foi que ganho demais vira plastico estofado).
 * - REDE: recorte por alpha. A malha nao e' desenho na caixa: e' buraco.
 * - BOLA: os dezoito gomos de uma bola de volei, em tres cores.
 */

/** Anisotropia maxima da GPU. Precisa ser definida ANTES de criar as texturas. */
let anisotropiaMax = 1;

export function setMaxAnisotropy(valor: number): void {
  anisotropiaMax = Math.max(1, valor);
}

function criarCanvas(tamanho: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = tamanho;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');
  return [c, ctx];
}

function texturaDe(canvas: HTMLCanvasElement, repetir: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, anisotropiaMax);
  if (repetir) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

/**
 * Gerador pseudoaleatorio com semente.
 *
 * Math.random deixaria a areia diferente a cada carregamento — nao quebra nada,
 * mas duas capturas do mesmo angulo nunca baterem atrapalha na hora de comparar
 * com o Unity. A semente e' a mesma que estava la'.
 */
function aleatorioComSemente(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

export interface Superficie {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** Quanto o relevo pesa, pro normalScale do material. */
  relevo: number;
  all: THREE.Texture[];
}

/**
 * Areia: cor com grao, mais o relevo derivado dela.
 *
 * O normal sai da PROPRIA imagem, por diferenca entre pixels vizinhos. Nao ha'
 * segundo desenho: o grao que se ve' na cor e' exatamente o que reage a' luz.
 */
export function criarAreia(): Superficie {
  const TAM = 128;
  const [canvas, ctx] = criarCanvas(TAM);
  const rnd = aleatorioComSemente(20240718);

  const imagem = ctx.createImageData(TAM, TAM);
  const grao = new Float32Array(TAM * TAM);
  const relevo = new Float32Array(TAM * TAM);

  /**
   * A textura e' quase BRANCA: ela leva so' o grao, e a cor da areia mora no
   * material (`COLORS.sand`).
   *
   * Ja' foi as duas coisas ao mesmo tempo — textura bege vezes material bege —
   * e cor multiplicada por cor satura: a areia saia LARANJA, de deserto, e
   * nenhum ajuste no numero do config resolvia, porque metade da cor estava
   * aqui. Uma cor, um lugar.
   */
  const base = { r: 252, g: 249, b: 243 };
  for (let y = 0; y < TAM; y++) {
    for (let x = 0; x < TAM; x++) {
      const i = y * TAM + x;
      const g = (rnd() - 0.5) * 0.1;
      grao[i] = g;
      /**
       * Ondulacao de vento: areia de praia seca tem marolas de uns 25 cm.
       *
       * Vai so' no RELEVO, nao na cor — e' a luz rasante que desenha ela, como
       * na areia de verdade. As frequencias sao inteiras (8 e 2 voltas por
       * ladrilho) pra emenda do ladrilho continuar invisivel, e a fase torta
       * pelo `sin` de y e' o que tira a cara de grade.
       */
      const fase = (2 * Math.PI * (8 * x + 2 * y)) / TAM + 0.9 * Math.sin((2 * Math.PI * 2 * y) / TAM);
      relevo[i] = g + 0.045 * Math.sin(fase);
      imagem.data[i * 4 + 0] = base.r * (1 + g);
      imagem.data[i * 4 + 1] = base.g * (1 + g * 0.95);
      imagem.data[i * 4 + 2] = base.b * (1 + g * 0.9);
      imagem.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(imagem, 0, 0);

  return {
    map: texturaDe(canvas, true),
    normalMap: normalDeAltura(relevo, TAM, 6),
    // Baixo de proposito: areia nao tem quina. Ganho alto aqui vira cascalho.
    relevo: 0.35,
    all: [],
  };
}

/**
 * Normal map a partir de um campo de altura.
 *
 * O gradiente do grao e' fraco (+-0.05), entao precisa de ganho. Fica em 6 pelo
 * mesmo motivo documentado no rpk.fps: com 14 o detalhe vira calombo.
 */
function normalDeAltura(altura: Float32Array, tam: number, ganho: number): THREE.Texture {
  const [canvas, ctx] = criarCanvas(tam);
  const imagem = ctx.createImageData(tam, tam);

  const em = (x: number, y: number): number =>
    altura[((y + tam) % tam) * tam + ((x + tam) % tam)]!;

  for (let y = 0; y < tam; y++) {
    for (let x = 0; x < tam; x++) {
      const dx = (em(x + 1, y) - em(x - 1, y)) * ganho;
      const dy = (em(x, y + 1) - em(x, y - 1)) * ganho;

      // Normal = normalize(-dx, -dy, 1), remapeada de [-1,1] pra [0,255].
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * tam + x) * 4;
      imagem.data[i + 0] = (-dx * inv * 0.5 + 0.5) * 255;
      imagem.data[i + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      imagem.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      imagem.data[i + 3] = 255;
    }
  }
  ctx.putImageData(imagem, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  // Normal map NAO e' cor: em sRGB o relevo sai torto.
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, anisotropiaMax);
  return tex;
}

/**
 * Malha da rede: cordao opaco e o resto transparente.
 *
 * Vai em alpha TEST, nao em alpha blend: a rede nao precisa de translucidez, e
 * o teste evita o problema de ordenacao de transparencia contra a bola.
 */
export function criarRede(): THREE.Texture {
  const TAM = 32;
  const [canvas, ctx] = criarCanvas(TAM);

  ctx.clearRect(0, 0, TAM, TAM);
  ctx.fillStyle = '#17171a';
  // Os tres primeiros pixels de cada eixo sao o cordao; o resto e' buraco.
  ctx.fillRect(0, 0, TAM, 3);
  ctx.fillRect(0, 0, 3, TAM);

  return texturaDe(canvas, true);
}

/**
 * A bola: dezoito gomos, como a de verdade — seis faces de um cubo, tres tiras
 * em cada, e cada face com as tiras atravessadas em relacao a' vizinha.
 *
 * Eram seis faixas verticais, como gomos de laranja: girando no proprio eixo a
 * bola parecia parada, e de qualquer jeito parecia bola de piscina. Aqui o
 * desenho muda pra qualquer lado que ela gire, que e' metade da leitura de uma
 * cortada.
 *
 * Pintada ponto a ponto a partir da DIRECAO na esfera, e nao em cima do canvas:
 * no mapa da esfera os polos sao uma linha inteira, e tira desenhada em 2D
 * chega la' virada num funil.
 */
export function criarBola(): THREE.Texture {
  const L = 512;
  const A = 256;
  const canvas = document.createElement('canvas');
  canvas.width = L;
  canvas.height = A;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');
  const imagem = ctx.createImageData(L, A);
  // Branco no meio de toda face: e' o que aparece contra a areia E contra o mar.
  const TIRAS: ReadonlyArray<readonly [number, number, number]> = [[28, 92, 214], [252, 252, 250], [255, 201, 28]];

  for (let y = 0; y < A; y++) {
    const teta = ((y + 0.5) / A) * Math.PI;
    for (let x = 0; x < L; x++) {
      const fi = ((x + 0.5) / L) * Math.PI * 2;
      const dx = -Math.cos(fi) * Math.sin(teta);
      const dy = Math.cos(teta);
      const dz = Math.sin(fi) * Math.sin(teta);
      const [ax, ay, az] = [Math.abs(dx), Math.abs(dy), Math.abs(dz)];
      // A face, e as duas coordenadas nela: ao longo da tira e atravessando.
      const [m, ao, atraves] = ax >= ay && ax >= az ? [dx, dy, dz] : ay >= az ? [dy, dz, dx] : [dz, dx, dy];
      const k = 4 / Math.PI;
      const s = Math.atan(ao / Math.abs(m)) * k;
      // A tira sai um pouco curva: reta, a bola parece montada de azulejo.
      const t = Math.atan(atraves / Math.abs(m)) * k * Math.sign(m) + 0.16 * (s * s - 0.4);
      const tira = t < -1 / 3 ? 0 : t < 1 / 3 ? 1 : 2;
      const costura = Math.min(Math.abs(Math.abs(t) - 1 / 3) * 1.5, 1 - Math.max(Math.abs(s), Math.abs(atraves / m)));
      const luz = costura < 0.035 ? 0.55 : 1;
      const i = (y * L + x) * 4;
      const cor = TIRAS[tira]!;
      imagem.data[i] = cor[0] * luz;
      imagem.data[i + 1] = cor[1] * luz;
      imagem.data[i + 2] = cor[2] * luz;
      imagem.data[i + 3] = 255;
    }
  }
  ctx.putImageData(imagem, 0, 0);
  return texturaDe(canvas, true);
}

/**
 * As placas de propaganda que dao a volta na quadra, no cenario ESTADIO.
 *
 * Desenhadas aqui, e nao na textura que veio com o modelo, por duas razoes. A
 * do modelo era um painel escuro com marcas genericas — um buraco preto exatamente
 * na altura dos olhos, em volta de uma quadra de cor viva. E ela era um arquivo:
 * mudar uma cor pedia abrir um editor de imagem, enquanto a areia, a rede e a
 * bola deste jogo sao todas codigo que alguem consegue ler e mexer.
 *
 * Os anunciantes sao inventados, e de propósito sao o vocabulario do proprio
 * jogo: `PEIXINHO` e `MANCHETE` sao os nomes que o codigo usa pro mergulho e
 * pro passe. E' a piada que uma quadra de bairro faria.
 *
 * A textura tambem vira `emissiveMap`: placa de LED emite luz, e e' isso que
 * poe cor no fundo da quadra sem acender mais nenhuma lampada na cena.
 */
export function criarPlacas(): THREE.Texture {
  const LARGURA = 1024;
  const ALTURA = 128;
  const canvas = document.createElement('canvas');
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');

  /** Nome, fundo e tinta. Seis cabem na volta sem espremer a letra. */
  const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
  const PLACAS: Array<[string, string, string]> = [
    ['PEIXINHO', css(COLORS.placas.azul), '#ffffff'],
    ['MARE ALTA', css(COLORS.placas.branco), css(COLORS.placas.marinho)],
    ['COCO GELADO', css(COLORS.placas.verde), '#04302c'],
    ['MANCHETE', css(COLORS.placas.laranja), '#ffffff'],
    ['SOL E SAL', css(COLORS.placas.amarelo), '#5a3c04'],
    ['VOLEI 3D', css(COLORS.placas.marinho), '#7fd4ff'],
  ];

  const largura = LARGURA / PLACAS.length;
  PLACAS.forEach(([nome, fundo, tinta], i) => {
    const x = i * largura;

    ctx.fillStyle = fundo;
    // +1 de sobreposicao, pela mesma razao das faixas da bola: sem isso aparece
    // uma costura entre as placas.
    ctx.fillRect(Math.floor(x), 0, Math.ceil(largura) + 1, ALTURA);

    // Um vinco escuro em cima e em baixo: e' o que faz a fita parecer montada
    // numa estrutura, e nao pintada no chao.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(Math.floor(x), 0, Math.ceil(largura) + 1, 8);
    ctx.fillRect(Math.floor(x), ALTURA - 8, Math.ceil(largura) + 1, 8);

    ctx.fillStyle = tinta;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    /**
     * A letra e' ajustada pra CABER, e nao escolhida num tamanho so'.
     *
     * "COCO GELADO" tem 11 caracteres e "VOLEI 3D" tem 8; com um corpo fixo, a
     * maior vazaria pra placa do lado. A camera de jogo fica a uns quinze
     * metros e a fita tem 85 cm de altura — o que se le' ali e' a mancha de
     * cor, entao a letra so' precisa nao estourar.
     */
    let corpo = 58;
    do {
      ctx.font = `900 ${corpo}px system-ui, sans-serif`;
      corpo -= 2;
    } while (corpo > 20 && ctx.measureText(nome).width > largura * 0.86);

    ctx.fillText(nome, x + largura / 2, ALTURA / 2 + 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, anisotropiaMax);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Escala as UVs de uma caixa pelo TAMANHO dela, em metros.
 *
 * Vem do rpk.fps e e' o detalhe que mais muda a leitura: sem isso, a laje de
 * areia de 24 m e a linha de 0.06 m mostram uma repeticao cada, e o grao da
 * areia sai quatrocentas vezes maior que o da linha. Com isso, textura passa a
 * ser medida em METROS — um grao de areia tem o mesmo tamanho em qualquer peca.
 */
export function escalarUVsDaCaixa(
  geometria: THREE.BoxGeometry,
  largura: number,
  altura: number,
  profundidade: number,
  metrosPorRepeticao: number,
): void {
  const uv = geometria.attributes.uv;
  if (!uv) return;

  // A ordem das faces numa BoxGeometry e': +X, -X, +Y, -Y, +Z, -Z.
  // Cada face tem 4 vertices, e as duas dimensoes que ela mostra mudam.
  const dimensoes: Array<[number, number]> = [
    [profundidade, altura], [profundidade, altura],
    [largura, profundidade], [largura, profundidade],
    [largura, altura], [largura, altura],
  ];

  for (let face = 0; face < 6; face++) {
    const [u, v] = dimensoes[face]!;
    const escalaU = u / metrosPorRepeticao;
    const escalaV = v / metrosPorRepeticao;
    for (let i = 0; i < 4; i++) {
      const indice = face * 4 + i;
      uv.setXY(indice, uv.getX(indice) * escalaU, uv.getY(indice) * escalaV);
    }
  }
  uv.needsUpdate = true;
}
