import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COURT, EVENTO } from '../config';
import { porPocaDeLuz } from './luzDaHora';
import { VERSO_DA_PLACA, celulaDoAnuncio, criarAnuncios } from './textures';

/**
 * Placas de propaganda e bandeiras de vento, numa malha so'.
 *
 * Em CODIGO, e nao o anel que veio no modelo do estadio: as UVs de la' sao
 * inconsistentes na volta — num trecho o texto sai espelhado, noutro esticado
 * ate' virar cor chapada — e nenhuma textura conserta mapeamento. Aqui cada
 * placa aponta pra sua celula da folha de anuncios, com a frente pra quadra e o
 * verso liso.
 */

export interface Painel {
  x: number;
  z: number;
  /** Radianos em torno de Y: leva o +Z (a frente) pra quadra. */
  giro: number;
  largura: number;
  altura: number;
  anuncio: number;
  /** Altura da base (m). Sem ela, no chao. */
  y?: number;
}

/** Quanto a placa sai do chao: encostada, a base dela piscaria contra a areia. */
const PE = 0.04;

/** Um retangulo com a UV de uma celula. `virada` deita o texto pra ler de baixo pra cima. */
function retangulo(largura: number, altura: number, celula: number, colunas = 1, linhas = 1, virada = false): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(largura, altura, colunas, linhas);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const [u0, v0, u1, v1] = celulaDoAnuncio(celula);
  for (let i = 0; i < uv.count; i++) {
    const u = virada ? uv.getY(i) : uv.getX(i);
    const v = virada ? 1 - uv.getX(i) : uv.getY(i);
    uv.setXY(i, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v);
  }
  geo.setAttribute('vento', new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3));
  return geo;
}

function placa(p: Painel): THREE.BufferGeometry[] {
  const frente = retangulo(p.largura, p.altura, p.anuncio);
  const verso = retangulo(p.largura, p.altura, VERSO_DA_PLACA).rotateY(Math.PI).translate(0, 0, -0.03);
  return [frente, verso].map((g) => g.translate(0, (p.y ?? PE) + p.altura / 2, 0).rotateY(p.giro).translate(p.x, 0, p.z));
}

/**
 * Uma bandeira de vento: estreita embaixo, larga em cima, com o alto redondo.
 * Presa no mastro; o pano balanca mais quanto mais longe dele.
 */
function bandeira(p: Painel): THREE.BufferGeometry[] {
  const COLUNAS = 3;
  const LINHAS = 12;
  return [1, -1].map((face) => {
    const geo = retangulo(p.largura, p.altura, p.anuncio, COLUNAS, LINHAS, true);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const vento = geo.getAttribute('vento') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const doMastro = pos.getX(i) / p.largura + 0.5;
      const alto = pos.getY(i) / p.altura + 0.5;
      // O arco do alto: a ponta de fora cai, como a vareta dobrada puxa.
      const largo = (0.5 + 0.5 * Math.min(1, alto * 1.8)) * p.largura;
      const queda = alto > 0.75 ? ((alto - 0.75) / 0.25) ** 2 * doMastro ** 2 * 0.2 * p.altura : 0;
      pos.setXYZ(i, doMastro * largo, 0.35 + alto * (p.altura - 0.35) - queda, face * 0.004);
      vento.setXYZ(i, 0, 0, doMastro * 0.11);
    }
    if (face < 0) {
      // O verso e' a mesma forma com o texto na mao certa.
      const [u0, v0, u1, v1] = celulaDoAnuncio(p.anuncio);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + u1 - uv.getX(i), v0 + v1 - uv.getY(i));
      const indice = geo.index!.array as Uint16Array;
      for (let t = 0; t < indice.length; t += 3) [indice[t], indice[t + 1]] = [indice[t + 1]!, indice[t]!];
    }
    geo.computeVertexNormals();
    geo.rotateY(p.giro).translate(p.x, 0, p.z);
    vento.applyMatrix4(new THREE.Matrix4().makeRotationY(p.giro));
    return geo;
  });
}

/**
 * Quanto a superficie devolve da luz de FORA. O brilho proprio vem por cima.
 *
 * Com as duas em 1, o sol da tarde batia de frente nas placas da esquerda e
 * somava com o brilho delas: o branco ia a 2,3, o nome sumia e o halo comia a
 * arquibancada. Tela de LED e' preta apagada, e pano branco devolve uns 80%.
 */
const REFLEXO = { pano: 0.8, led: 0.28 } as const;

export interface PaineisConstruidos {
  malha: THREE.Mesh;
  /** Quanto eles brilham sozinhos: LED no estadio, pano na praia. */
  acender(forca: number): void;
  atualizar(dt: number): void;
  dispose(): void;
}

/** Um uniforme so', de todas as placas: a camera tambem e' uma so'. */
const semAsDePerto = { value: 0 };

/**
 * Some com o pedaco de placa a menos de tantos metros da camera (0: nenhum).
 *
 * A camera de ombro fica logo atras das placas do seu fundo. Numa tela deitada elas
 * passam por baixo do quadro; numa em pe', que ve' ate' os pes da camera, elas
 * apareciam de costas, como uma faixa atravessada embaixo dos botoes.
 */
export function esconderPlacasPerto(metros: number): void {
  semAsDePerto.value = metros;
}

export function construirPaineis(
  placas: readonly Painel[], bandeiras: readonly Painel[] = [], feitoDe: keyof typeof REFLEXO = 'pano',
): PaineisConstruidos {
  const partes = [...placas.flatMap(placa), ...bandeiras.flatMap(bandeira)];
  const geo = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();

  const textura = criarAnuncios();
  const material = new THREE.MeshStandardMaterial({
    map: textura,
    color: new THREE.Color().setScalar(REFLEXO[feitoDe]),
    emissive: 0xffffff,
    emissiveMap: textura,
    emissiveIntensity: 0.2,
    roughness: 0.8,
    metalness: 0,
  });
  const relogio = { value: 0 };
  material.onBeforeCompile = (shader) => {
    porPocaDeLuz(shader);
    shader.uniforms.relogioDoVento = relogio;
    shader.uniforms.semAsDePerto = semAsDePerto;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float semAsDePerto;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (length(vViewPosition) < semAsDePerto) discard;');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 vento;\nuniform float relogioDoVento;')
      .replace('#include <begin_vertex>', `
        vec3 transformed = position + vento * (sin(relogioDoVento * 3.4 + position.y * 1.7 + position.x) + 0.45 * sin(relogioDoVento * 5.9 - position.y * 2.9));`);
  };
  material.customProgramCacheKey = () => 'paineis';

  const malha = new THREE.Mesh(geo, material);
  malha.name = 'placas';
  malha.castShadow = true;
  malha.receiveShadow = true;
  return {
    malha,
    acender(forca: number): void { material.emissiveIntensity = forca; },
    atualizar(dt: number): void { relogio.value = (relogio.value + dt) % 3600; },
    dispose(): void {
      geo.dispose();
      material.dispose();
      textura.dispose();
    },
  };
}

/** A folga entre o fim da zona livre e o anel do estadio. Um atleta no limite nao encosta. */
const FOLGA = 0.5;

/** Onde o anel do estadio fica, pro teste conferir que o estadio nao passa por cima. */
export const RAIO_DAS_PLACAS = {
  x: COURT.width / 2 + COURT.freeZone + FOLGA,
  z: COURT.length / 2 + COURT.freeZone + FOLGA,
};

/**
 * O anel de LED em volta da quadra, no estadio e no ginasio. `aMais` sao outras
 * telas do mesmo lugar (a fita na parede do ginasio), na mesma malha.
 *
 * Medido a partir da QUADRA, e nao do estadio: o que veio com o modelo encolhia
 * junto com ele, e por isso era ele quem limitava o quanto a arquibancada podia
 * chegar perto.
 */
export function construirPlacas(aMais: readonly Painel[] = []): PaineisConstruidos {
  const { x, z } = RAIO_DAS_PLACAS;
  const paineis: Painel[] = [...aMais];
  let n = 0;
  // Um numero inteiro de placas por lado: nenhuma sai cortada na quina.
  const lado = (comprimento: number, quantas: number, posto: (ao: number) => { x: number; z: number; giro: number }): void => {
    const largura = comprimento / quantas;
    for (let i = 0; i < quantas; i++) {
      paineis.push({ ...posto(-comprimento / 2 + largura * (i + 0.5)), largura, altura: 0.9, anuncio: (n += 2) % 7 });
    }
  };
  for (const s of [1, -1]) {
    lado(z * 2, 8, (ao) => ({ x: s * x, z: ao, giro: (-s * Math.PI) / 2 }));
    lado(x * 2, 5, (ao) => ({ x: ao, z: s * z, giro: s > 0 ? Math.PI : 0 }));
  }
  const paineisProntos = construirPaineis(paineis, [], 'led');
  /**
   * Acima de 1 a fita le' como ACESA e nao como pintada — e' placa de LED.
   * Muito acima ela estoura em branco e o nome some.
   */
  paineisProntos.acender(0.95);
  return paineisProntos;
}

/** O tamanho de uma placa da praia, pra quem monta a partir do plano. */
export const doTamanhoDaPraia = { largura: EVENTO.placa.largura - 0.05, altura: EVENTO.placa.altura };
