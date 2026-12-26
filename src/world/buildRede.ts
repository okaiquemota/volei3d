import * as THREE from 'three';
import { COLORS, COURT, REDE } from '../config';
import type { Court } from './Court';
import type { TecidoDaRede } from './tecidoDaRede';
import { criarFitaDaRede, criarRede } from './textures';

/**
 * O DESENHO da rede: a malha e a fita, seguindo o pano de `TecidoDaRede`.
 *
 * Mora fora do desenho da quadra (`buildCourt`) de proposito: aquele some
 * quando a quadra e' de modelo, e a rede tem que estar nos tres cenarios — e'
 * ela que reage a' bola. A rede que vem no modelo do ginasio e' escondida no
 * lugar (ver `buildQuadraModelo`).
 *
 * A malha e' uma grade com um vertice por ponto do pano; as fitas (a de cima e
 * a de baixo) sao caixas fatiadas na mesma quantidade de colunas, cujos vertices
 * andam com a linha delas no pano. Tudo so' muda de posicao — nada de geometria
 * nova por quadro.
 */
export interface RedeConstruida {
  root: THREE.Group;
  /** Copia o pano pro desenho. So' faz trabalho se o pano mudou. */
  atualizar(): void;
  dispose(): void;
}

/** O lado de um quadrado da malha (m). O oficial e' 10 cm. */
const QUADRADO = 0.11;

interface Faixa {
  geo: THREE.BufferGeometry;
  /** Os vertices em repouso. */
  base: Float32Array;
  /** A linha do pano que ela acompanha. */
  linha: number;
}

export function construirRede(court: Court, tecido: TecidoDaRede): RedeConstruida {
  const root = new THREE.Group();
  root.applyMatrix4(court.matrix);

  // ---------------------------------------------------------------- malha
  const { colunas, linhas } = tecido;
  const n = colunas * linhas;
  const posicoes = new Float32Array(n * 3);
  const uvs = new Float32Array(n * 2);
  for (let l = 0; l < linhas; l++) {
    for (let c = 0; c < colunas; c++) {
      const i = tecido.indice(c, l);
      posicoes[i * 3] = tecido.x[i]!;
      posicoes[i * 3 + 1] = tecido.y[i]!;
      posicoes[i * 3 + 2] = 0;
      uvs[i * 2] = c / (colunas - 1);
      uvs[i * 2 + 1] = l / (linhas - 1);
    }
  }
  const indices: number[] = [];
  for (let l = 0; l < linhas - 1; l++) {
    for (let c = 0; c < colunas - 1; c++) {
      const a = tecido.indice(c, l);
      const b = tecido.indice(c + 1, l);
      const d = tecido.indice(c, l + 1);
      const e = tecido.indice(c + 1, l + 1);
      indices.push(a, b, e, a, e, d);
    }
  }
  const geoMalha = new THREE.BufferGeometry();
  const atributoPos = new THREE.BufferAttribute(posicoes, 3);
  atributoPos.setUsage(THREE.DynamicDrawUsage);
  geoMalha.setAttribute('position', atributoPos);
  geoMalha.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geoMalha.setIndex(indices);
  geoMalha.computeVertexNormals();

  /**
   * Malha de verdade: quadrados de 11 cm e cordao fino.
   *
   * Eram quadrados de 28 cm com cordao preto de 3 cm, cortados por alpha test:
   * de longe a rede lia como uma GRADE, e o adversario jogava atras das barras.
   * Com mistura (e nao corte), o cordao que fica menor que um pixel vira um veu
   * fino, que e' como uma rede longe se parece — ve-se ela e ve-se atraves.
   *
   * O medo da mistura era a ordem contra a bola. Nao ha' problema: a bola e' um
   * solido, desenhado antes, e a malha testa a profundidade contra ela.
   */
  const textura = criarRede();
  textura.repeat.set(Math.round((2 * REDE.meiaLargura) / QUADRADO), Math.round(COURT.netDepth / QUADRADO));

  const matMalha = new THREE.MeshStandardMaterial({
    map: textura,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0,
  });
  const malha = new THREE.Mesh(geoMalha, matMalha);
  malha.name = 'rede-malha';
  // O pano se mexe e a caixa de recorte e' a de repouso: sem isto, com a
  // barriga pra fora, a rede some de relance na borda da tela.
  malha.frustumCulled = false;
  root.add(malha);

  // ---------------------------------------------------- fita de cima e de baixo
  const texFita = criarFitaDaRede();
  texFita.repeat.set(2, 1);
  const matFita = new THREE.MeshStandardMaterial({ map: texFita, roughness: 0.85, metalness: 0 });
  const matBase = new THREE.MeshStandardMaterial({ color: COLORS.fitaDaRede, roughness: 0.85, metalness: 0 });

  /** Uma fita presa a uma linha do pano: caixa fatiada nas mesmas colunas. */
  const criarFaixa = (material: THREE.Material, altura: number, espessura: number, y: number, linha: number): Faixa => {
    const geo = new THREE.BoxGeometry(2 * REDE.meiaLargura, altura, espessura, colunas - 1, 1, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    pos.setUsage(THREE.DynamicDrawUsage);
    // Em cima e embaixo da caixa o nome sairia esmagado: ali fica so' a cor do pano.
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const n3 = geo.attributes.normal as THREE.BufferAttribute;
    for (let v = 0; v < uv.count; v++) if (Math.abs(n3.getY(v)) > 0.5) uv.setXY(v, 0, 0.5);
    const malhaDaFita = new THREE.Mesh(geo, material);
    malhaDaFita.position.y = y;
    malhaDaFita.castShadow = true;
    malhaDaFita.frustumCulled = false;
    root.add(malhaDaFita);
    return { geo, base: Float32Array.from(pos.array as Float32Array), linha };
  };
  const faixas = [
    criarFaixa(matFita, 0.09, COURT.netThickness + 0.01, COURT.netHeight - 0.045, linhas - 1),
    criarFaixa(matBase, 0.05, 0.03, COURT.netHeight - COURT.netDepth, 0),
  ];
  // As faixas das pontas, em pe': ali o pano e' preso, e elas nao se mexem.
  const geoPonta = new THREE.BoxGeometry(0.05, COURT.netDepth, 0.03);
  for (const lado of [-1, 1]) {
    const ponta = new THREE.Mesh(geoPonta, matBase);
    ponta.position.set(lado * (REDE.meiaLargura - 0.025), COURT.netHeight - COURT.netDepth / 2, 0);
    root.add(ponta);
  }

  const atualizar = (): void => {
    if (!tecido.mudou) return;
    tecido.mudou = false;

    for (let i = 0; i < n; i++) posicoes[i * 3 + 2] = tecido.z[i]!;
    atributoPos.needsUpdate = true;
    geoMalha.computeVertexNormals();

    // Cada fita anda com a linha do pano em que esta' presa, vertice por vertice.
    for (const { geo, base, linha } of faixas) {
      const pf = geo.attributes.position as THREE.BufferAttribute;
      const arr = pf.array as Float32Array;
      for (let v = 0; v < pf.count; v++) arr[v * 3 + 2] = base[v * 3 + 2]! + tecido.zNaLinha(base[v * 3]!, linha);
      pf.needsUpdate = true;
    }
  };

  return {
    root,
    atualizar,
    dispose(): void {
      geoMalha.dispose();
      for (const f of faixas) f.geo.dispose();
      geoPonta.dispose();
      textura.dispose();
      texFita.dispose();
      matMalha.dispose();
      matFita.dispose();
      matBase.dispose();
    },
  };
}
