import * as THREE from 'three';
import { COLORS, COURT, ORLA } from '../config';
import { RAIO_DAS_PLACAS } from './buildPlacas';
import { porPocaDeLuz } from './luzDaHora';
import { PRAIA } from './praia';
import { criarAreia, criarPisadas, escalarUVsDaCaixa } from './textures';

export interface PraiaConstruida {
  root: THREE.Group;
  descartaveis: Array<{ dispose(): void }>;
  /**
   * Troca a cara do chao entre os tres cenarios.
   *
   * O chao e' UM pra praia inteira, entao isto vale pras tres quadras e pra
   * quem anda na areia — o cenario e' do MUNDO, nao de uma arena. Trocar so' o
   * pedaco em volta de uma quadra exigiria recortar a laje, e ela existe
   * justamente pra nao ter recorte nenhum.
   */
  usarPiso(tipo: TipoDePiso): void;
}

/**
 * Os tres chaos.
 *
 *   areia    a praia: textura, relevo, cor quente.
 *   arena    o ESTADIO: a tinta da quadra ate' a arquibancada.
 *   ginasio  a mesma tinta ate' as placas, e taco de madeira dali pra fora.
 */
export type TipoDePiso = 'areia' | 'arena' | 'ginasio';

/**
 * O chao do mundo. UM, pra praia inteira.
 *
 * A areia nasceu dentro da quadra, e enquanto havia uma quadra so' isso estava
 * certo: quadra e chao eram a mesma coisa. Com tres quadras virou erro —
 * `construirQuadra` desenhava uma laje de 400 m POR arena, tres lajes
 * coplanares empilhadas no mesmo y. A conta de desenhos nao acusa (sao tres
 * meshes de sempre), mas a GPU pinta a tela inteira de areia tres vezes por
 * quadro, com textura e normal map, e guarda tres copias das texturas.
 *
 * O chao e' do MUNDO, nao da quadra. A quadra desenha o que e' dela: linhas,
 * rede e postes.
 *
 * A areia visivel e' muito maior que a area de jogo, e isso e' deliberado. A
 * laje do prototipo em Unity era a quadra + zona livre + 2 m de sobra: 18 por
 * 26 metros. Do ponto de vista da camera, a areia acabava a treze metros e
 * virava ceu — a quadra lia como um tapete voador, nao como uma praia. Nao e'
 * erro de medida: e' que a medida certa pro JOGO nao e' a medida certa pra
 * IMAGEM. Entao a areia desenhada vai bem alem da nevoa, que come o fim dela.
 *
 * Nada disso toca em regra: os limites de corrida e de bola dentro/fora saem do
 * Court, e o limite de quem passeia sai da praia.
 */
export function construirPraia(): PraiaConstruida {
  const root = new THREE.Group();
  const descartaveis: Array<{ dispose(): void }> = [];

  const guardar = <T extends { dispose(): void }>(x: T): T => {
    descartaveis.push(x);
    return x;
  };

  const areia = criarAreia();
  descartaveis.push(areia.map, areia.normalMap);

  const LADO = 400; // alem do alcance da nevoa: a borda nunca aparece
  const ESPESSURA = 0.5;

  const geo = guardar(new THREE.BoxGeometry(LADO, ESPESSURA, LADO));
  // Textura medida em metros: um grao de areia tem o mesmo tamanho em qualquer peca.
  escalarUVsDaCaixa(geo, LADO, ESPESSURA, LADO, 2);
  areia.map.repeat.set(1, 1);
  areia.normalMap.repeat.set(1, 1);

  const material = guardar(new THREE.MeshStandardMaterial({
    map: areia.map,
    normalMap: areia.normalMap,
    normalScale: new THREE.Vector2(areia.relevo, areia.relevo),
    color: COLORS.sand,
    roughness: 0.97,
    metalness: 0,
  }));

  /**
   * Manchas de tom em escala de METROS, so' na areia.
   *
   * O ladrilho de 2 m repete o mesmo grao ate' o horizonte, e de longe isso le'
   * como carpete. Areia de verdade tem faixas mais claras e mais escuras de
   * dezenas de metros (onde o vento juntou, onde pisaram). Uma segunda textura
   * resolveria e custaria memoria; a conta abaixo sai da posicao no mundo e
   * custa tres senos por pixel.
   *
   * Vale `0` fora da areia (os pisos cobertos sao lisos), e por isso e' um uniforme, e nao um `define`: trocar
   * de cenario nao pode recompilar o chao.
   */
  const manchas = { value: 0 };
  /** 1 no ginasio: madeira fora do anel de placas. Uniforme pelo mesmo motivo. */
  const taco = { value: 0 };
  const pisadas = guardar(criarPisadas());
  material.onBeforeCompile = (shader) => {
    shader.uniforms.manchasDaAreia = manchas;
    shader.uniforms.tacoDeMadeira = taco;
    shader.uniforms.madeira = { value: COLORS.ginasio.piso.map((c) => new THREE.Color(c)) };
    shader.uniforms.pisadas = { value: pisadas };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNoChao;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvNoChao = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNoChao;\nuniform float manchasDaAreia, tacoDeMadeira;\nuniform vec3 madeira[2];\nuniform sampler2D pisadas;')
      // Dentro da quadra a ondinha de vento some e aparece areia pisada. O mesmo
      // retangulo do refletor (\`pocasDeLuz\`) diz onde ha' quadra; a borda e'
      // comida por ondas, senao a area pisada sairia com canto de tapete.
      .replace('#include <normal_fragment_maps>', `
        float borda = 0.9 * sin(vNoChao.x * 1.3 + 1.7 * sin(vNoChao.y * 0.8)) + 0.7 * sin(vNoChao.y * 1.9 - vNoChao.x * 0.7);
        float pisada = 0.0;
        for (int i = 0; i < ${PRAIA.length}; i++) {
          vec2 q = abs(vNoChao - pocasDeLuz[i].xy) - vec2(${(COURT.width / 2).toFixed(1)}, ${(COURT.length / 2).toFixed(1)});
          pisada = max(pisada, 1.0 - smoothstep(0.4, 4.2, max(q.x, q.y) + borda));
        }
        pisada *= step(0.001, manchasDaAreia);
        vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        vec3 mapP = texture2D(pisadas, vec2(vNoChao.x, -vNoChao.y) * 0.25).xyz * 2.0 - 1.0;
        // A linha do canvas cresce com o z do mundo, e o V da caixa diminui: dai' o sinal.
        mapN.xy = mix(mapN.xy * normalScale, vec2(mapP.x, -mapP.y) * 0.95, pisada);
        normal = normalize(tbn * mapN);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float mancha = sin(vNoChao.x * 0.11 + sin(vNoChao.y * 0.07) * 1.9) * sin(vNoChao.y * 0.09 + sin(vNoChao.x * 0.05) * 2.3)
          + 0.45 * sin(vNoChao.x * 0.37 - vNoChao.y * 0.29 + 1.3);
        diffuseColor.rgb *= 1.0 + manchasDaAreia * mancha;
        if (tacoDeMadeira > 0.5) {
          vec2 foraDaQuadra = abs(vNoChao - pocasDeLuz[0].xy) - vec2(${RAIO_DAS_PLACAS.x.toFixed(2)}, ${RAIO_DAS_PLACAS.z.toFixed(2)});
          float tabua = floor(vNoChao.x / 0.16);
          float pedaco = floor(vNoChao.y / 1.9 + fract(sin(tabua * 12.9898) * 43758.5453) * 7.0);
          float tom = fract(sin(tabua * 78.233 + pedaco * 37.719) * 43758.5453);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(madeira[0], madeira[1], tom), step(0.0, max(foraDaQuadra.x, foraDaQuadra.y)));
        }`);
    porPocaDeLuz(shader, 'vNoChao');
  };

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = -ESPESSURA / 2;
  mesh.receiveShadow = true;
  root.add(mesh);

  const usarPiso = (tipo: TipoDePiso): void => {
    const naAreia = tipo === 'areia';
    // Os pisos cobertos sao cor lisa, e iluminada: o relevo e o grao sao da areia.
    material.map = naAreia ? areia.map : null;
    material.normalScale.setScalar(naAreia ? areia.relevo : 0);
    material.color.setHex(naAreia ? COLORS.sand : COLORS.pisoDaArena);
    material.roughness = naAreia ? 0.97 : 0.6;
    manchas.value = naAreia ? ORLA.manchasDaAreia : 0;
    taco.value = tipo === 'ginasio' ? 1 : 0;
    // Trocar mapa muda o PROGRAMA do shader. Sem isto o three reaproveita o
    // anterior e a troca simplesmente nao aparece.
    material.needsUpdate = true;
  };

  return { root, descartaveis, usarPiso };
}
