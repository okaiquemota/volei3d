import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ORLA } from '../config';
import { direcaoNoCeu, type Ambiente } from './ambiente';
import { construirEvento } from './buildEvento';
import { LUZ_DA_HORA, porPocaDeLuz } from './luzDaHora';
import type { Retangulo } from './evento';
import { SERRA, VELEIROS, fimDaAreiaSeca, linhaDaAguaGlsl, planejarOrla, type Monte, type Peca } from './orla';
import { cano, cor, lugar, peca } from './pecas';

/**
 * A orla desenhada: mar, coqueiros, guarda-sois, barracas, morros e, no meio
 * dela, o campeonato (`buildEvento`).
 *
 * O ONDE mora em `orla.ts` (puro, com teste); aqui so' se desenha. E se
 * desenha barato, porque isto aparece no menu de todo mundo, inclusive no
 * celular:
 *
 *   cenario   UMA malha com cor por vertice — coqueiros, guarda-sois,
 *             barracas, morros e ilha. Tudo e' parado, entao juntar tudo
 *             numa geometria so' custa nada e vira um desenho (e um de sombra).
 *   sombras   UMA malha de discos: o pe' de cada coisa assentado na areia.
 *   mar       UM plano, com a onda, a espuma e a areia molhada no shader.
 *
 * Tres desenhos pra uma praia inteira, e mais os quatro do campeonato. Nada
 * nasce ou morre no laco: o que anda (a onda, o pano, a torcida) anda no shader.
 * As nuvens sao do ceu (`buildSky`): aqui elas eram bolas facetadas, e pareciam
 * papelao na frente de um ceu pintado.
 */
export interface OrlaConstruida {
  raiz: THREE.Group;
  descartaveis: Array<{ dispose(): void }>;
  /** Avanca a onda, o vento e a torcida. `dt` e' tempo de JOGO: em camera lenta o mar vai junto. */
  atualizar(dt: number): void;
  /** Pinta a hora do dia no mar, e acende o varal e os refletores. */
  aplicar(ambiente: Ambiente): void;
  /** O publico de uma quadra (indice em `PRAIA`) comemora um ponto. */
  comemorar(quadra: number, forca?: number): void;
  /** O que quem passeia pela areia tem que contornar. */
  readonly obstaculos: readonly Retangulo[];
}

// Temporarios da MONTAGEM (roda uma vez, na carga).
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();

// ------------------------------------------------------------------ coqueiro

/**
 * Uma folha de coqueiro: tira em V que sobe um pouco e despenca.
 * Tres pontos por estacao (borda, nervura, borda) — e' o V que pega luz
 * diferente dos dois lados e faz a folha ler como folha, e nao como fita.
 */
function folha(comprimento: number, largura: number): THREE.BufferGeometry {
  const ESTACOES = 6;
  const est: Array<[number, number, number]> = [];
  for (let k = 0; k <= ESTACOES; k++) {
    const s = k / ESTACOES;
    const x = comprimento * s;
    const y = comprimento * (0.32 * s - 0.62 * s * s);
    const w = largura * Math.sin(Math.PI * Math.min(1, s * 1.1)) + 0.02;
    est.push([x, y, w]);
  }
  const v: number[] = [];
  const tri = (a: number[], b: number[], c: number[]): void => { v.push(...a, ...b, ...c); };
  for (let k = 0; k < ESTACOES; k++) {
    const [x0, y0, w0] = est[k]!;
    const [x1, y1, w1] = est[k + 1]!;
    const e0 = [x0, y0 - 0.25 * w0, -w0], m0 = [x0, y0, 0], d0 = [x0, y0 - 0.25 * w0, w0];
    const e1 = [x1, y1 - 0.25 * w1, -w1], m1 = [x1, y1, 0], d1 = [x1, y1 - 0.25 * w1, w1];
    tri(e0, m0, e1); tri(m0, m1, e1); tri(m0, d0, m1); tri(d0, d1, m1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return geo;
}

const VERDES = [0x4f9a3c, 0x3f8432, 0x5fae48, 0x467f2c] as const;

function coqueiro(p: Peca, partes: THREE.BufferGeometry[]): void {
  const altura = 6.2 * p.escala + p.variante * 2.2;
  const curva = 0.6 + p.variante * 1.6;
  const base = lugar(p.x, 0, p.z, p.giro, 1);

  // Tronco: cilindro afinando, envergado pra um lado, em aneis claros e escuros.
  const tronco = new THREE.CylinderGeometry(0.15, 0.26, altura, 6, 9, true);
  tronco.translate(0, altura / 2, 0);
  const pos = tronco.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / altura;
    pos.setX(i, pos.getX(i) + curva * t * t);
  }
  partes.push(peca(tronco, base, (c) => (Math.floor((c.y / altura) * 9) % 2 ? 0x8d6c49 : 0x7a5a3a)));

  // Copa: oito folhas em volta do topo, cada uma com o seu giro e queda.
  const topo = new THREE.Matrix4().makeTranslation(curva, altura, 0);
  for (let f = 0; f < 8; f++) {
    const giro = (f / 8) * Math.PI * 2 + p.variante * 0.7;
    const folhaGeo = folha(2.6 + ((f * 7) % 3) * 0.35, 0.42);
    const m = new THREE.Matrix4().makeRotationY(giro).premultiply(topo).premultiply(base);
    const verde = VERDES[(f + Math.floor(p.variante * 4)) % VERDES.length]!;
    partes.push(peca(folhaGeo, m, (c, t) => cor(verde, c.x > 1.9 ? 0.12 : (t % 2) * -0.08)));
  }
  // Tres cocos pendurados embaixo da copa.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + p.variante * 3;
    const coco = new THREE.IcosahedronGeometry(0.15, 0);
    const m = new THREE.Matrix4().makeTranslation(curva + Math.cos(a) * 0.2, altura - 0.2, Math.sin(a) * 0.2).premultiply(base);
    partes.push(peca(coco, m, () => 0x6a5a2a));
  }
}

// ---------------------------------------------------------------- guarda-sol

const LISTRAS = [0xe8483f, 0xf2b632, 0x2f8fd8, 0x22a884, 0xee6aa7, 0xff8a2a] as const;

function guardaSol(p: Peca, partes: THREE.BufferGeometry[]): void {
  const listra = LISTRAS[Math.floor(p.variante * LISTRAS.length)]!;
  // Fincado um pouco torto, como todo guarda-sol de praia.
  const base = lugar(p.x, 0, p.z, p.giro, 1, (p.variante - 0.5) * 0.22, (p.variante * 7 % 1 - 0.5) * 0.22);

  partes.push(peca(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 5, 1).translate(0, 1.25, 0), base, () => 0xe9e6df));
  const copa = new THREE.ConeGeometry(1.35, 0.5, 10, 1, true).translate(0, 2.4, 0);
  partes.push(peca(copa, base, (c) => {
    const gomo = Math.floor(((Math.atan2(c.z, c.x) + Math.PI) / (Math.PI * 2)) * 10);
    return gomo % 2 ? listra : 0xf6f3ea;
  }));

  // A canga na areia, ao lado — e a cor dela e' a do guarda-sol vizinho na lista.
  const canga = new THREE.BoxGeometry(0.95, 0.03, 1.8).translate(1.3, 0.02, 0.4);
  const outra = LISTRAS[(Math.floor(p.variante * LISTRAS.length) + 2) % LISTRAS.length]!;
  partes.push(peca(canga, lugar(p.x, 0, p.z, p.giro, 1), () => outra));
}

// ------------------------------------------------------------------- barraca

function barraca(p: Peca, partes: THREE.BufferGeometry[]): void {
  // A barraca olha pro mar (+Z): o giro sai do plano so' como pequena variacao.
  const base = lugar(p.x, 0, p.z, (p.variante - 0.5) * 0.5, p.escala);
  const madeira = 0xb07a48;
  partes.push(peca(new THREE.BoxGeometry(3.4, 1.1, 1.0).translate(0, 0.55, 0.9), base, () => madeira));
  partes.push(peca(new THREE.BoxGeometry(3.4, 0.08, 1.2).translate(0, 1.14, 0.95), base, () => 0xd9c7a0));
  partes.push(peca(new THREE.BoxGeometry(3.4, 2.4, 0.12).translate(0, 1.2, -1.2), base, () => 0xa0703f));
  for (const [x, z] of [[-1.6, 1.3], [1.6, 1.3], [-1.6, -1.2], [1.6, -1.2]] as const) {
    partes.push(peca(new THREE.CylinderGeometry(0.07, 0.07, 2.7, 5, 1).translate(x, 1.35, z), base, () => 0x7d5532));
  }
  // Telhado de palha: piramide de quatro aguas, mais larga que a barraca.
  const telhado = new THREE.ConeGeometry(2.9, 1.4, 4, 1).rotateY(Math.PI / 4).translate(0, 3.35, 0);
  partes.push(peca(telhado, base, (_c, t) => (t % 2 ? 0xd8b469 : 0xc9a457)));
  // A placa da frente, na cor de um guarda-sol.
  const placa = LISTRAS[Math.floor(p.variante * LISTRAS.length)]!;
  partes.push(peca(new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 2.45, 1.38), base, () => placa));
}

// ------------------------------------------------------------- morro e ilha

const MATO = [0x4c7d3c, 0x3f6d34, 0x5b8a45, 0x47743a] as const;
const PEDRA = [0x9d8f80, 0x8a7c6e, 0xaa9c8b, 0x7d7064] as const;

/**
 * Um monte em aneis: colina de mato ou pedra de granito.
 *
 * Eram icosaedros achatados, e de longe liam como almofadas. O que faz um monte
 * parecer monte e' o PERFIL: a pedra sobe quase em pe' e arredonda em cima
 * (`dureza` 1), a colina e' uma barriga. Onde a parede fica ingreme demais pra
 * segurar terra, aparece a pedra.
 */
function monte(m: Monte, fase: number, partes: THREE.BufferGeometry[]): void {
  const ANEIS = 9;
  const GOMOS = 18;
  const a = 1.7 + 1.5 * m.dureza;
  const b = 1.25 - 0.72 * m.dureza;
  const perfil = (r: number): number => Math.max(0, 1 - r ** a) ** b;
  const ponto = (anel: number, gomo: number): [number, number, number] => {
    const r = (anel / ANEIS) ** 0.8;
    const t = (gomo / GOMOS) * Math.PI * 2;
    // O contorno serpenteia, e o topo sai do meio: nenhum monte e' um pudim.
    const largo = m.raio * (1 + 0.16 * Math.sin(2 * t + fase) + 0.1 * Math.sin(5 * t + fase * 2.3));
    const y = m.altura * perfil(r) * (1 + 0.1 * Math.sin(3 * t + fase * 1.7) * Math.sin(r * 5) * r);
    const pende = m.raio * 0.16 * (y / m.altura);
    return [Math.cos(t) * largo * r + Math.cos(fase) * pende, y - 0.6, Math.sin(t) * largo * r + Math.sin(fase) * pende];
  };
  const v: number[] = [];
  for (let k = 0; k < ANEIS; k++) {
    for (let g = 0; g < GOMOS; g++) {
      const p0 = ponto(k, g), p1 = ponto(k, g + 1), q0 = ponto(k + 1, g), q1 = ponto(k + 1, g + 1);
      if (k > 0) v.push(...p0, ...p1, ...q1);
      v.push(...p0, ...q1, ...q0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const arr = v;
  partes.push(peca(geo, lugar(m.x, 0, m.z, 0, 1), (c, t) => {
    // Inclinacao do triangulo: a altura que ele ganha pelo tanto que anda.
    const o = t * 9;
    _a.set(arr[o + 3]! - arr[o]!, arr[o + 4]! - arr[o + 1]!, arr[o + 5]! - arr[o + 2]!);
    _s.set(arr[o + 6]! - arr[o]!, arr[o + 7]! - arr[o + 1]!, arr[o + 8]! - arr[o + 2]!);
    const plano = Math.abs(_a.cross(_s).normalize().y);
    const sorte = ((t * 37) % 11) / 11;
    const alto = c.y / m.altura;
    const dePedra = plano < 0.42 + 0.2 * m.dureza * sorte && alto > 0.12 && m.dureza > 0.05;
    return dePedra ? cor(PEDRA[t % 4]!, (sorte - 0.5) * 0.14) : cor(MATO[(t * 7) % 4]!, (alto - 0.4) * 0.22 + (sorte - 0.5) * 0.1);
  }));
}

function morro(p: Peca, partes: THREE.BufferGeometry[]): void {
  monte({ x: p.x, z: p.z, raio: 30 * p.escala, altura: (18 + p.variante * 22) * p.escala, dureza: p.variante > 0.6 ? 0.8 : 0.2 }, p.giro, partes);
}

/**
 * A ilha: um pao de pedra e o morro baixo que emenda nele. Baixa de proposito —
 * ela cabe inteira na nesga de ceu que a camera de jogo enxerga.
 */
function ilha(p: Peca, partes: THREE.BufferGeometry[]): void {
  monte({ x: p.x, z: p.z, raio: 11, altura: 12.6, dureza: 1 }, 0.4, partes);
  monte({ x: p.x + 19, z: p.z + 5, raio: 15, altura: 6.4, dureza: 0.55 }, 2.1, partes);
  monte({ x: p.x + 34, z: p.z + 2, raio: 16, altura: 3.4, dureza: 0 }, 4.4, partes);
  monte({ x: p.x - 13, z: p.z + 4, raio: 13, altura: 3, dureza: 0.1 }, 5.2, partes);
  partes.push(peca(new THREE.CylinderGeometry(1, 1.06, 0.7, 20, 1).scale(36, 1, 12), lugar(p.x + 10, 0, p.z - 3, 0, 1), () => 0xe6d3a8));
}

// ------------------------------------------------------------------- veleiro

const VELAS = [0xfdfcf7, 0xff7a4d, 0xffd23f] as const;

function veleiro(v: (typeof VELEIROS)[number], partes: THREE.BufferGeometry[]): void {
  const base = lugar(v.x, 0, v.z, v.giro, 1, 0, 0.07);
  const casco = new THREE.CylinderGeometry(0.95, 0.5, 0.9, 6, 1).scale(2.7, 1, 0.75).translate(0, 0.5, 0);
  partes.push(peca(casco, base, (c) => (c.y > 0.9 ? 0xc79a62 : 0xf4f6f7)));
  partes.push(peca(cano(0.3, 0.9, 0, 0.3, 7.4, 0, 0.07, 4), base, () => 0xe3e7ea));
  const pano = (pontos: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pontos, 3));
    return g;
  };
  partes.push(peca(pano([0.15, 1.5, 0, 0.15, 7.2, 0, -2.7, 1.6, 0.5]), base, () => VELAS[v.vela]!));
  partes.push(peca(pano([0.5, 6.4, 0, 0.5, 1.4, 0, 2.6, 1.2, 0.35]), base, () => cor(VELAS[v.vela]!, -0.07)));
}

// -------------------------------------------------------- sombra de contato

function texturaDaSombra(): THREE.CanvasTexture {
  const tela = document.createElement('canvas');
  tela.width = tela.height = 64;
  const ctx = tela.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(tela);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * O disco escuro no pe' de cada coisa.
 *
 * A sombra do sol so' cobre a area das quadras (o mapa de sombra e' apertado
 * nelas de proposito — ver `criarLuzes`), entao coqueiro longe nao projeta
 * nada e parece flutuar. O disco e' oclusao de contato: o que assenta a peca
 * no chao, perto ou longe, com ou sem sol.
 */
function discos(pecas: Peca[]): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  for (const p of pecas) {
    const raio = p.tipo === 'coqueiro' ? 1.1 : p.tipo === 'guardaSol' ? 1.7 : p.tipo === 'barraca' ? 3.6 : 0;
    if (!raio) continue;
    const geo = new THREE.PlaneGeometry(raio * 2, raio * 2).rotateX(-Math.PI / 2);
    // Acima da areia o bastante pra nao piscar contra ela a 90 m de distancia.
    geo.translate(p.x, 0.02, p.z);
    partes.push(geo);
  }
  const juntas = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  return juntas;
}

/**
 * A nevoa da orla, mais fraca que a do resto da cena: metade ate' os 150 m, e mais
 * um pouco dali pra frente, que e' o que poe a serra atras da ilha.
 *
 * Com a nevoa inteira, a agua a 40 m ja' saia quase da cor do horizonte e o
 * mar virava uma faixa branca no alto da tela. Mar de verdade segura a cor
 * ate' longe e termina numa linha mais escura que o ceu — e' essa linha que
 * diz "horizonte".
 *
 * E vale pro CENARIO tambem, nao so' pro mar: com nevoas diferentes, a ilha
 * saia mais clara que a agua em volta dela e parecia uma nuvem deitada no mar.
 * A areia fica com a nevoa inteira — e' nela que o degrade de distancia mora.
 */
const NEVOA_DA_ORLA = `
  #ifdef USE_FOG
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth) * (0.52 + 0.1 * smoothstep(150.0, 330.0, vFogDepth));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif`;

// ----------------------------------------------------------------------- mar

/**
 * O mar e' um MeshStandardMaterial com o desenho trocado no meio do shader.
 *
 * Material proprio iluminado, e nao um shader escrito do zero, por um motivo:
 * a areia molhada tem que casar com a areia seca, e a areia seca e' iluminada
 * pelo sol e pelo ceu da cena. Um shader sem luz acertaria a cor num angulo e
 * erraria em todos os outros. Aqui a luz, a nevoa e o tone mapping sao os
 * mesmos de todo o resto; o que muda e' so' a COR, a aspereza e a normal.
 *
 * E transparente so' por causa da borda de terra: a areia molhada nasce
 * transparente e escurece em 2 m por cima da seca. Sem isso o fim do plano
 * seria uma linha reta riscada na praia.
 */
interface UniformesDoMar {
  tempoDoMar: { value: number };
  aguaRasa: { value: THREE.Color };
  aguaFunda: { value: THREE.Color };
  ceuNoMar: { value: THREE.Color };
  corDaCintilacao: { value: THREE.Color };
  /** O quanto o caminho do astro brilha na agua, e pra onde ele esta'. */
  cintila: { value: number };
  praOAstro: { value: THREE.Vector3 };
}

function materialDoMar(uniformes: UniformesDoMar): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.2, metalness: 0 });
  const omega = (Math.PI * 2) / ORLA.periodoDaOnda;
  const f = (n: number): string => n.toFixed(4);
  const seco = ORLA.vaiEVem + ORLA.faixaMolhada;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes, { escuroDaHora: LUZ_DA_HORA.escuro });
    shader.uniforms.espumaDoMar = { value: new THREE.Color(ORLA.espuma) };
    shader.uniforms.areiaMolhada = { value: new THREE.Color(ORLA.areiaMolhada) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNoMar;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvNoMar = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vNoMar;
        uniform float tempoDoMar, cintila, escuroDaHora;
        uniform vec3 aguaRasa, aguaFunda, espumaDoMar, areiaMolhada, ceuNoMar, corDaCintilacao, praOAstro;
        float sorteDoMar(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        ${linhaDaAguaGlsl()}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // d > 0 e' mar na mare media; a onda empurra a borda pra frente e pra tras.
        float dAgua = vNoMar.y - linhaDaAgua(vNoMar.x);
        float subida = ${f(ORLA.vaiEVem)} * sin(tempoDoMar * ${f(omega)} + vNoMar.x * 0.035);
        float borda = dAgua + subida;
        float agua = smoothstep(-0.1, 0.5, borda);
        vec3 corAgua = mix(aguaRasa, aguaFunda, smoothstep(0.0, 30.0, dAgua));
        // Cristas chegando, paralelas a' praia, que somem no raso.
        float crista = sin(dAgua * 0.8 + tempoDoMar * 1.6 + sin(vNoMar.x * 0.13) * 1.4);
        float espumaCrista = smoothstep(0.9, 1.0, crista) * smoothstep(0.5, 3.0, dAgua) * (1.0 - smoothstep(6.0, 24.0, dAgua));
        // A renda de espuma logo atras da borda.
        float renda = 0.55 + 0.45 * sin(vNoMar.x * 1.7 + dAgua * 3.1 + tempoDoMar * 0.9) * sin(vNoMar.x * 0.63 - tempoDoMar * 0.5);
        float espumaBeira = (1.0 - smoothstep(0.0, 1.3 + 1.4 * renda, borda)) * agua;
        float espuma = clamp(espumaBeira * (0.6 + 0.4 * renda) + espumaCrista * 0.7, 0.0, 1.0);
        diffuseColor.rgb = mix(mix(areiaMolhada, corAgua, agua), espumaDoMar, espuma);
        diffuseColor.a = smoothstep(${f(-seco)}, ${f(-seco + 2.2)}, dAgua);
        float pesoDaAgua = agua * (1.0 - espuma);
        float asperezaDoMar = mix(mix(0.55, 0.12, agua), 0.85, espuma);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = asperezaDoMar;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Marola: a normal balanca, e e' isso que desenha brilho na agua.
        vec2 marola = vec2(
          cos(vNoMar.x * 0.9 + tempoDoMar * 1.3) * 0.5 + cos(vNoMar.x * 2.3 - vNoMar.y * 1.7 + tempoDoMar * 2.1) * 0.3,
          cos(vNoMar.y * 1.1 - tempoDoMar * 1.6) * 0.5 + cos(vNoMar.x * 1.9 + vNoMar.y * 2.6 - tempoDoMar * 1.8) * 0.3);
        // Some com a distancia: longe, a marola e' menor que um pixel e so'
        // desenha listras de moire.
        float marolaPerto = 1.0 - smoothstep(20.0, 80.0, length(vViewPosition));
        normal = normalize(normal + (viewMatrix * vec4(marola.x, 0.0, marola.y, 0.0)).xyz * 0.14 * pesoDaAgua * marolaPerto);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Sem mapa de ambiente, o reflexo do ceu e' feito na mao: quanto mais
        // rasante o olhar, mais a agua vira ceu (Fresnel). E' o que faz o mar
        // longe clarear ate' o horizonte em vez de ficar azul chapado.
        float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0) * pesoDaAgua;
        totalEmissiveRadiance += ceuNoMar * fresnel * 0.4;
        diffuseColor.rgb *= 1.0 - fresnel * 0.45;
        // O caminho do sol (ou da lua): uma faixa na direcao do astro, feita de
        // faiscas perto e lisa longe, onde uma faisca e' menor que um pixel.
        vec2 doOlho = vNoMar - cameraPosition.xz;
        float longe = length(doOlho);
        vec2 rumo = normalize(praOAstro.xz + vec2(1e-4));
        float deLado = dot(doOlho / longe, vec2(-rumo.y, rumo.x));
        float deFrente = step(0.0, dot(doOlho, rumo));
        float largura = 0.055 + 5.0 / longe;
        float caminho = exp(-deLado * deLado / (largura * largura)) * deFrente;
        vec2 grade = vec2(vNoMar.x * 1.5, vNoMar.y * 0.62);
        float faisca = sorteDoMar(floor(grade));
        faisca = pow(0.5 + 0.5 * sin(tempoDoMar * (1.4 + 3.0 * faisca) + faisca * 60.0), 5.0);
        faisca *= 1.0 - smoothstep(0.2, 0.5, length((fract(grade) - 0.5) * vec2(0.75, 1.0)));
        float brilho = mix(faisca * 2.6, 0.42, smoothstep(45.0, 150.0, longe));
        totalEmissiveRadiance += corDaCintilacao * caminho * brilho * cintila * pesoDaAgua;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // O refletor da quadra nao chega no mar: de noite ele so' tem o ceu.
        reflectedLight.directDiffuse *= 1.0 - escuroDaHora;
        reflectedLight.directSpecular *= 1.0 - escuroDaHora;`)
      .replace('#include <fog_fragment>', NEVOA_DA_ORLA);
  };
  material.customProgramCacheKey = () => 'mar-da-orla';
  return material;
}

// --------------------------------------------------------------------- tudo

export function construirOrla(): OrlaConstruida {
  const raiz = new THREE.Group();
  raiz.name = 'orla';
  const descartaveis: Array<{ dispose(): void }> = [];
  const pecas = planejarOrla();

  // Cenario parado: uma geometria, um material com cor de vertice, facetado.
  const evento = construirEvento();
  raiz.add(evento.raiz);
  descartaveis.push(evento);
  const partes: THREE.BufferGeometry[] = evento.partes;
  for (const p of pecas) {
    if (p.tipo === 'coqueiro') coqueiro(p, partes);
    else if (p.tipo === 'guardaSol') guardaSol(p, partes);
    else if (p.tipo === 'barraca') barraca(p, partes);
    else if (p.tipo === 'morro') morro(p, partes);
    else ilha(p, partes);
  }
  SERRA.forEach((m, i) => monte(m, i * 1.9 + 0.7, partes));
  const geoCenario = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  geoCenario.computeVertexNormals();
  const matCenario = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0,
    // Folha e copa de guarda-sol sao uma face so': vistas de baixo tem que existir.
    side: THREE.DoubleSide,
  });
  /**
   * Um pouco da propria cor como luz emitida (20%), como no estadio.
   *
   * O sol daqui e' forte e o ceu preenche pouco, de proposito (e' o contraste
   * que da' volume aos atletas). Numa face virada pro lado contrario do sol
   * isso da' quase zero: a barraca e o tronco saiam PRETOS, e preto que nao
   * esta' na paleta e' luz, nao cor. Levantar o piso no material resolve a
   * orla sem lavar o resto da cena.
   */
  matCenario.onBeforeCompile = (shader) => {
    porPocaDeLuz(shader);
    shader.fragmentShader = shader.fragmentShader
      // De noite esse piso cai junto: ele e' a luz do dia rebatida na areia.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(0.2, 0.035, escuroDaHora);')
      .replace('#include <fog_fragment>', NEVOA_DA_ORLA);
  };
  matCenario.customProgramCacheKey = () => 'cenario-da-orla';
  const cenario = new THREE.Mesh(geoCenario, matCenario);
  cenario.castShadow = true;
  cenario.receiveShadow = true;
  raiz.add(cenario);
  descartaveis.push(geoCenario, matCenario);

  const geoAltos = mergeGeometries(evento.semSombra)!;
  for (const g of evento.semSombra) g.dispose();
  geoAltos.computeVertexNormals();
  raiz.add(new THREE.Mesh(geoAltos, matCenario));
  descartaveis.push(geoAltos);

  // Os veleiros andam (devagar), entao sao outra malha com o mesmo material.
  const doMarAlto: THREE.BufferGeometry[] = [];
  for (const v of VELEIROS) veleiro(v, doMarAlto);
  const geoVeleiros = mergeGeometries(doMarAlto)!;
  for (const g of doMarAlto) g.dispose();
  geoVeleiros.computeVertexNormals();
  const veleiros = new THREE.Mesh(geoVeleiros, matCenario);
  veleiros.name = 'veleiros';
  raiz.add(veleiros);
  descartaveis.push(geoVeleiros);

  // Discos de contato no pe' de cada coisa.
  const texSombra = texturaDaSombra();
  const geoDiscos = discos(pecas);
  const matDiscos = new THREE.MeshBasicMaterial({ map: texSombra, color: 0x5a4126, transparent: true, depthWrite: false });
  raiz.add(new THREE.Mesh(geoDiscos, matDiscos));
  descartaveis.push(texSombra, geoDiscos, matDiscos);

  // O mar: nasce um pouco antes da areia molhada mais funda e vai ate' alem da nevoa.
  let inicio = Infinity;
  for (let x = -200; x <= 200; x += 2) inicio = Math.min(inicio, fimDaAreiaSeca(x));
  inicio -= 1;
  // Alem do `far` da camera: a borda do plano nunca aparece, quem corta e' o recorte.
  const FIM = 520;
  const geoMar = new THREE.PlaneGeometry(1040, FIM - inicio).rotateX(-Math.PI / 2).translate(0, 0.04, (inicio + FIM) / 2);
  const doMar: UniformesDoMar = {
    tempoDoMar: { value: 0 },
    aguaRasa: { value: new THREE.Color() },
    aguaFunda: { value: new THREE.Color() },
    ceuNoMar: { value: new THREE.Color() },
    corDaCintilacao: { value: new THREE.Color() },
    cintila: { value: 0 },
    praOAstro: { value: new THREE.Vector3(0, 0, 1) },
  };
  const matMar = materialDoMar(doMar);
  const mar = new THREE.Mesh(geoMar, matMar);
  mar.name = 'mar';
  raiz.add(mar);
  descartaveis.push(geoMar, matMar);

  let relogio = 0;
  return {
    raiz,
    descartaveis,
    atualizar(dt: number): void {
      // Volta a zero de hora em hora: com o float do shader, um tempo de dias
      // perde casas e a onda comeca a andar aos trancos.
      relogio = (relogio + dt) % 3600;
      doMar.tempoDoMar.value = relogio;
      veleiros.position.set(Math.sin(relogio * 0.021) * 16, Math.sin(relogio * 0.8) * 0.06, 0);
      evento.atualizar(dt);
    },
    comemorar: evento.comemorar,
    obstaculos: evento.obstaculos,
    aplicar({ cores, valores }: Ambiente): void {
      doMar.aguaRasa.value.copy(cores.aguaRasa);
      doMar.aguaFunda.value.copy(cores.aguaFunda);
      doMar.ceuNoMar.value.copy(cores.reflexo);
      doMar.corDaCintilacao.value.copy(cores.cintilacao);
      doMar.cintila.value = valores.cintila;
      direcaoNoCeu(valores.astroAzimute, valores.astroAltura, doMar.praOAstro.value);
      evento.acender(valores.refletores);
    },
  };
}
