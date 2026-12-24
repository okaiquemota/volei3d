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
  const TAM = 64;
  const [canvas, ctx] = criarCanvas(TAM);

  ctx.clearRect(0, 0, TAM, TAM);
  ctx.fillStyle = '#141b26';
  // Meio cordao em cada borda: emendando, da' um cordao inteiro no meio.
  ctx.fillRect(0, 0, TAM, 2);
  ctx.fillRect(0, TAM - 2, TAM, 2);
  ctx.fillRect(0, 0, 2, TAM);
  ctx.fillRect(TAM - 2, 0, 2, TAM);
  // O no' em cada cruzamento.
  for (const x of [0, TAM - 4]) for (const y of [0, TAM - 4]) ctx.fillRect(x, y, 4, 4);

  return texturaDe(canvas, true);
}

/** A fita de cima da rede: pano escuro, costura clara nas bordas e o nome do jogo. */
export function criarFitaDaRede(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');
  const tex = texturaDe(canvas, true);
  comAFonteDoJogo(tex, () => {
    ctx.fillStyle = css(COLORS.fitaDaRede);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 9]);
    for (const y of [7, 57]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "italic 900 50px 'Barlow Condensed', system-ui, sans-serif";
    ctx.fillStyle = '#ffffff';
    ctx.fillText('VOLEI 3D', 256, 35);
    ctx.fillStyle = '#ffc62b';
    ctx.fillText('AREIA E SAL', 768, 35);
  });
  return tex;
}

/**
 * Areia PISADA: o relevo de dentro da quadra.
 *
 * Areia onde se joga nao tem ondinha de vento, tem buraco de pe' por cima de
 * buraco de pe'. Cada um e' uma bacia rasa com a borda levantada; com umas
 * trezentas por ladrilho de 4 m, uma cobrindo a outra, a luz rasante desenha o
 * resto. So' relevo, sem cor: a areia e' a mesma.
 */
export function criarPisadas(): THREE.Texture {
  const TAM = 256;
  const METROS = 4;
  const rnd = aleatorioComSemente(7319);
  const altura = new Float32Array(TAM * TAM);
  const porMetro = TAM / METROS;
  for (let n = 0; n < 330; n++) {
    const cx = rnd() * TAM;
    const cy = rnd() * TAM;
    const raio = (0.09 + rnd() * 0.13) * porMetro;
    // Pe' nao e' redondo: a bacia e' um oval virado pra qualquer lado.
    const giro = rnd() * Math.PI;
    const fino = 0.55 + rnd() * 0.4;
    const fundo = 0.05 + rnd() * 0.09;
    const c = Math.cos(giro);
    const s = Math.sin(giro);
    const alcance = Math.ceil(raio * 1.6);
    for (let dy = -alcance; dy <= alcance; dy++) {
      for (let dx = -alcance; dx <= alcance; dx++) {
        const u = (dx * c + dy * s) / raio;
        const v = (-dx * s + dy * c) / (raio * fino);
        const d = Math.hypot(u, v);
        if (d > 1.6) continue;
        // Bacia ate' 1, crista em 1,15, e acaba em 1,6.
        const forma = d < 1 ? -(1 - d * d) : 0.35 * Math.sin(((d - 1) / 0.6) * Math.PI);
        const x = (((Math.floor(cx) + dx) % TAM) + TAM) % TAM;
        const y = (((Math.floor(cy) + dy) % TAM) + TAM) % TAM;
        altura[y * TAM + x]! += forma * fundo;
      }
    }
  }
  return normalDeAltura(altura, TAM, 9);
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
 * Chama `desenhar` ja', e de novo quando a fonte do jogo chegar.
 *
 * O canvas nao espera fonte: escrito antes de ela carregar, o texto sai na
 * fonte do sistema e fica assim pra sempre. A mesma letra da interface nas
 * placas e na fita da rede e' o que faz as duas parecerem do mesmo campeonato.
 */
function comAFonteDoJogo(tex: THREE.Texture, desenhar: () => void): void {
  desenhar();
  const fontes = (document as Partial<Document>).fonts;
  if (!fontes) return;
  void fontes.load("italic 900 80px 'Barlow Condensed'").then((achadas) => {
    if (!achadas.length) return;
    desenhar();
    tex.needsUpdate = true;
  }).catch(() => {});
}

const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

type Simbolo = 'peixe' | 'onda' | 'coco' | 'bola' | 'sol' | 'picole';

/** Os simbolos dos anunciantes, em volta de (x, y), com `r` de raio. */
function desenharSimbolo(ctx: CanvasRenderingContext2D, qual: Simbolo, x: number, y: number, r: number, tinta: string, fundo: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.fillStyle = ctx.strokeStyle = tinta;
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  if (qual === 'bola') {
    ctx.arc(0, 0, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fundo;
    ctx.lineWidth = 0.12;
    for (let k = 0; k < 3; k++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(0.1, -0.6, 0.72, -0.62);
      ctx.moveTo(0.36, -0.2);
      ctx.quadraticCurveTo(0.6, -0.3, 0.94, -0.12);
      ctx.stroke();
    }
  } else if (qual === 'peixe') {
    ctx.ellipse(-0.1, 0, 0.72, 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.45, 0);
    ctx.lineTo(1, -0.45);
    ctx.lineTo(0.88, 0);
    ctx.lineTo(1, 0.45);
    ctx.fill();
    ctx.fillStyle = fundo;
    ctx.beginPath();
    ctx.arc(-0.48, -0.1, 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (qual === 'onda') {
    ctx.lineWidth = 0.24;
    for (const dy of [-0.42, 0.08, 0.58]) {
      ctx.beginPath();
      ctx.moveTo(-0.95, dy);
      for (const px of [-0.95, -0.32, 0.31]) ctx.bezierCurveTo(px + 0.2, dy - 0.45, px + 0.4, dy + 0.35, px + 0.63, dy);
      ctx.stroke();
    }
  } else if (qual === 'coco') {
    ctx.arc(0, 0.18, 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fundo;
    ctx.beginPath();
    ctx.ellipse(0, -0.3, 0.42, 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.05, -0.3);
    ctx.lineTo(0.3, -0.95);
    ctx.lineTo(0.62, -1);
    ctx.stroke();
  } else if (qual === 'sol') {
    ctx.arc(0, 0, 0.5, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 8; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(0, -0.7);
      ctx.lineTo(0, -0.95);
      ctx.stroke();
    }
  } else {
    ctx.arc(0, -0.45, 0.42, Math.PI, 0);
    ctx.lineTo(0.42, 0.4);
    ctx.lineTo(-0.42, 0.4);
    ctx.fill();
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(0, 0.45);
    ctx.lineTo(0, 0.95);
    ctx.stroke();
  }
  ctx.restore();
}

/** Nome, fundo, tinta e simbolo. A quantidade tem que bater com `ANUNCIOS` (`evento.ts`). */
const ANUNCIANTES: ReadonlyArray<readonly [string, number, string, Simbolo]> = [
  ['PEIXINHO', COLORS.placas.azul, '#ffffff', 'peixe'],
  ['MARE ALTA', COLORS.placas.branco, css(COLORS.placas.azul), 'onda'],
  ['COCO GELADO', COLORS.placas.verde, '#ffffff', 'coco'],
  ['MANCHETE', COLORS.placas.laranja, '#ffffff', 'bola'],
  ['SOL E SAL', COLORS.placas.amarelo, css(COLORS.placas.marinho), 'sol'],
  ['VOLEI 3D', COLORS.placas.marinho, '#ffd23f', 'bola'],
  ['PICOLE DA ILHA', COLORS.placas.rosa, '#ffffff', 'picole'],
];

/** Colunas e linhas da folha de anuncios. A ultima celula e' o verso das placas: lisa. */
const FOLHA = { colunas: 2, linhas: 4 } as const;
export const VERSO_DA_PLACA = FOLHA.colunas * FOLHA.linhas - 1;

/** O pedaco da folha onde mora um anuncio: [u0, v0, u1, v1], com meio pixel de folga. */
export function celulaDoAnuncio(i: number): [number, number, number, number] {
  const c = i % FOLHA.colunas;
  const l = Math.floor(i / FOLHA.colunas);
  const fu = 0.002;
  const fv = 0.004;
  return [c / FOLHA.colunas + fu, 1 - (l + 1) / FOLHA.linhas + fv, (c + 1) / FOLHA.colunas - fu, 1 - l / FOLHA.linhas - fv];
}

/**
 * Os anuncios das placas e das bandeiras, numa folha so': tudo que tem nome em
 * volta da quadra sai num desenho.
 *
 * Desenhados aqui, e nao na textura que veio com o modelo do estadio: a de la'
 * era um painel escuro com marcas genericas, na altura dos olhos, em volta de
 * uma quadra de cor viva. Os anunciantes sao inventados, e de proposito sao o
 * vocabulario do proprio jogo: `PEIXINHO` e `MANCHETE` sao os nomes que o codigo
 * usa pro mergulho e pro passe. E' a piada que uma quadra de bairro faria.
 */
export function criarAnuncios(): THREE.Texture {
  const L = 512;
  const A = 128;
  const canvas = document.createElement('canvas');
  canvas.width = L * FOLHA.colunas;
  canvas.height = A * FOLHA.linhas;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');

  const tex = texturaDe(canvas, false);
  tex.anisotropy = Math.min(8, anisotropiaMax);
  comAFonteDoJogo(tex, () => {
    for (let i = 0; i < FOLHA.colunas * FOLHA.linhas; i++) {
      const x = (i % FOLHA.colunas) * L;
      const y = Math.floor(i / FOLHA.colunas) * A;
      const anuncio = ANUNCIANTES[i];
      ctx.fillStyle = css(anuncio ? anuncio[1] : COLORS.placas.marinho);
      ctx.fillRect(x, y, L, A);
      if (!anuncio) continue;
      const [nome, fundo, tinta, simbolo] = anuncio;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, L, A);
      ctx.clip();
      // Uma faixa inclinada mais clara atras do simbolo: a placa nao fica chapada.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 150, y);
      ctx.lineTo(x + 104, y + A);
      ctx.lineTo(x, y + A);
      ctx.fill();
      desenharSimbolo(ctx, simbolo, x + 62, y + A / 2, 42, tinta, css(fundo));
      ctx.fillStyle = tinta;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // A letra e' ajustada pra CABER: "PICOLE DA ILHA" tem quase o dobro de "VOLEI 3D".
      let corpo = 104;
      do {
        ctx.font = `italic 900 ${corpo}px 'Barlow Condensed', system-ui, sans-serif`;
        corpo -= 3;
      } while (corpo > 30 && ctx.measureText(nome).width > L - 170);
      ctx.fillText(nome, x + 142 + (L - 158) / 2, y + A / 2 + 5);
      ctx.restore();
    }
  });
  return tex;
}

/** O placar da parede do ginasio: uma textura que se reescreve quando sai ponto. */
export function criarPlacarDoGinasio(): {
  textura: THREE.Texture;
  escrever(home: { nome: string; cor: number; pontos: number }, away: { nome: string; cor: number; pontos: number }): void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponivel');
  const textura = texturaDe(canvas, false);
  let lados: Array<{ nome: string; cor: number; pontos: number }> = [
    { nome: '', cor: COLORS.home, pontos: 0 }, { nome: '', cor: COLORS.away, pontos: 0 },
  ];

  const desenhar = (): void => {
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.textBaseline = 'middle';
    lados.forEach((l, i) => {
      const daEsquerda = i === 0;
      const x = daEsquerda ? 0 : 512;
      ctx.fillStyle = css(l.cor);
      ctx.fillRect(x + 16, 16, 480, 62);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      let corpo = 56;
      do {
        ctx.font = `900 ${corpo}px 'Barlow Condensed', system-ui, sans-serif`;
        corpo -= 3;
      } while (corpo > 20 && ctx.measureText(l.nome).width > 450);
      ctx.fillText(l.nome, x + 256, 50);
      ctx.fillStyle = '#ffd96a';
      ctx.font = "900 190px 'Barlow Condensed', system-ui, sans-serif";
      ctx.fillText(String(l.pontos).padStart(2, '0'), x + 256, 174);
    });
    ctx.fillStyle = '#27345e';
    ctx.fillRect(509, 16, 6, 224);
  };
  comAFonteDoJogo(textura, desenhar);
  return {
    textura,
    escrever(home, away): void {
      lados = [home, away];
      desenhar();
      textura.needsUpdate = true;
    },
  };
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
