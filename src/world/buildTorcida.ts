import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ESTADIO } from '../config';
import { porPocaDeLuz } from './luzDaHora';
import { cano, sorteio } from './pecas';

/**
 * A torcida: gente sentada que se levanta e joga os bracos pra cima no ponto.
 *
 * `sentarTorcida` recebe os lugares e serve a qualquer arquibancada (a da
 * praia vem de `evento.ts`, a do ginasio tambem); `construirTorcida` descobre
 * os do ESTADIO.
 *
 * Os do estadio NAO estao escritos aqui. Eles sao descobertos por raycast contra a
 * geometria dos degraus: uma grade de raios cai de cima, e onde o raio bate numa
 * superficie HORIZONTAL acima do chao, senta uma pessoa.
 *
 * E' mais trabalho que uma tabela de fileiras, e paga em duas moedas. A primeira
 * e' que a arquibancada deste modelo nao e' regular — tem degrau mais fundo,
 * escada no meio, canto chanfrado — e qualquer tabela erraria em algum trecho,
 * com gente boiando ou enterrada. A segunda e' `ESTADIO.escala`: ela ja' mudou
 * tres vezes nesta conversa, e uma tabela de fileiras teria que ser reescrita a
 * cada vez.
 *
 * Tudo vai num `InstancedMesh` so': mil pessoas custam UM desenho. Uma malha por
 * pessoa seriam mil, e a arquibancada sozinha passaria o jogo inteiro em
 * chamadas de desenho.
 */

/**
 * Os materiais que sao BANCO — onde a torcida senta.
 *
 * Sao os dois degraus de arquibancada do modelo, e nao a casca nem as escadas.
 * Limitar o raycast a eles deixa cada raio custar 1.400 triangulos em vez dos
 * 124 mil do estadio inteiro.
 *
 * Moram AQUI, e nao no carregador do estadio, pela regra de sempre: o
 * carregador importa o `.glb` por URL do Vite, e um `import` desses no topo do
 * arquivo fecha a porta do teste pro arquivo inteiro. Nome de material contra
 * um modelo de fora e' justamente o que precisa de teste.
 */
export const MATERIAIS_DE_BANCO: ReadonlySet<string> = new Set(['Material.030', 'Material.033']);

/** De onde os raios caem. Acima de qualquer coisa do estadio. */
const ALTURA_DO_RAIO = 40;

/** Abaixo disso e' chao de arena, e nao banco. Ninguem senta no piso de jogo. */
export const ALTURA_MINIMA = 0.45;

/** O cosseno do quanto a superficie pode inclinar e ainda ser assento. */
const HORIZONTAL = 0.9;

/**
 * As cores de camisa.
 *
 * Metade puxa pro azul e pro laranja dos times — arquibancada de jogo tem lado
 * — e o resto e' roupa de gente comum, que e' o que impede o conjunto de virar
 * uma bandeira de duas cores.
 */
const CAMISAS = [
  0x2f6fd0, 0x2f6fd0, 0x1b62c8, 0x5b9bec,
  0xe2542f, 0xe2542f, 0xe08a3c, 0xf7c23a,
  0xf2f2ef, 0xd8d3c8, 0x3d4457, 0x18a89b,
  0x8c4a7a, 0x6b8f3a,
];

/** Tons de pele, pra cabeca nao sair toda da mesma cor. */
const PELES = [0xf0c8a0, 0xd9a273, 0xa9714a, 0x7a4b2a, 0x513024];

/** Cabelos: quase todo mundo escuro, um pouco de tudo. */
const CABELOS = [0x17110d, 0x17110d, 0x2b1a10, 0x2b1a10, 0x4a2f1b, 0x6e4a26, 0xb98a45, 0x8f8a86, 0xc4472e];

export interface TorcidaConstruida {
  root: THREE.Group;
  /** Quantos couberam. So' pra quem esta' medindo. */
  readonly quantidade: number;
  /** Um quadro de balanco. `dt` e' o do JOGO — em camera lenta a torcida acompanha. */
  update(dt: number): void;
  /**
   * Um ponto saiu: quem torce pro `grupo` se levanta e pula. Sem grupo, todo mundo.
   * `forca` abaixo de 1 e' um pedaco disso — a palma do ponto de jogo.
   */
  comemorar(grupo?: number, forca?: number): void;
  dispose(): void;
}

/** Um lugar: onde se senta, pra onde se olha (+Z girado) e pra que quadra se torce. */
export interface LugarNaTorcida { x: number; y: number; z: number; giro: number; grupo?: number }

export interface JeitoDaTorcida {
  /** Do banco ao alto da cabeca, em metros. */
  altura: number;
  /**
   * Com pernas penduradas na beira do degrau. No estadio elas nao cabem: o
   * degrau encolhido tem 30 cm, e a perna atravessaria quem senta embaixo.
   */
  pernas: boolean;
  /** Quantas quadras diferentes tem torcida aqui. */
  grupos?: number;
  semente?: number;
}

/** Quao depressa se levanta, por segundo: uns 0,1 s. Num quadro so', a pose troca e ninguem se mexe. */
const SUBIDA = 16;

/** O teto de quadras numa torcida so': tamanho de uma lista no shader. */
const MAX_GRUPOS = 4;

/**
 * Uma pessoa sentada, numa malha so' — e com DUAS poses.
 *
 * Eram uma capsula e uma bola, duas malhas pra ter duas cores. De perto da
 * quadra, na praia, isso e' um pino de boliche. Agora cada vertice diz de que
 * PARTE ele e' (camisa, pele, cabelo, bermuda) e o shader escolhe a cor daquela
 * pessoa: a gente inteira custa um desenho.
 *
 * A segunda pose e' a do ponto: de pe', bracos pro alto. Cada vertice carrega
 * as duas posicoes e o shader mistura — quem se levanta e' a placa de video.
 *
 * Tudo em fracao da altura (1 = do banco ao alto da cabeca), olhando pra +Z,
 * com a origem no banco.
 */
const PARTE = { camisa: 0, pele: 1, cabelo: 2, bermuda: 3 } as const;

function pessoa(comPernas: boolean): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  /** O quanto o corpo sobe e avanca quando se levanta: o pe' fica onde estava. */
  const sobe = comPernas ? 0.4 : 0.1;
  const avanca = comPernas ? 0.34 : 0;

  const por = (geo: THREE.BufferGeometry, parte: number, naFesta: THREE.BufferGeometry | null, mao = 0): void => {
    const solta = geo.index ? geo.toNonIndexed() : geo;
    const pos = solta.getAttribute('position') as THREE.BufferAttribute;
    const outra = naFesta ? (naFesta.index ? naFesta.toNonIndexed() : naFesta) : solta.clone().translate(0, sobe, avanca);
    solta.deleteAttribute('uv');
    solta.deleteAttribute('normal');
    const tipo = new Float32Array(pos.count * 2);
    for (let v = 0; v < pos.count; v++) {
      tipo[v * 2] = parte;
      // So' a ponta de cima do braco levantado balanca: o ombro fica preso.
      tipo[v * 2 + 1] = mao ? THREE.MathUtils.clamp(((outra.getAttribute('position') as THREE.BufferAttribute).getY(v) - sobe - 0.55) * 2, 0, 1) * mao : 0;
    }
    solta.setAttribute('tipo', new THREE.BufferAttribute(tipo, 2));
    solta.setAttribute('naFesta', outra.getAttribute('position').clone());
    partes.push(solta);
  };

  // Tronco: um funil de seis lados, achatado, com o ombro fechado em cima.
  por(new THREE.CylinderGeometry(0.175, 0.15, 0.56, 6, 1, true).scale(1, 1, 0.68).translate(0, 0.3, 0), PARTE.camisa, null);
  por(new THREE.ConeGeometry(0.175, 0.09, 6, 1, true).scale(1, 1, 0.68).translate(0, 0.625, 0), PARTE.camisa, null);
  por(new THREE.SphereGeometry(0.125, 6, 4).translate(0, 0.79, 0.01), PARTE.pele, null);
  por(new THREE.SphereGeometry(0.143, 6, 2, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.35).translate(0, 0.8, -0.01), PARTE.cabelo, null);

  for (const l of [-1, 1]) {
    // Sentado, a mao descansa no joelho; na festa, o braco sobe em V.
    por(cano(l * 0.19, 0.55, 0, l * 0.24, 0.3, 0.1, 0.05, 3), PARTE.camisa,
      cano(l * 0.19, 0.55 + sobe, avanca, l * 0.28, 0.76 + sobe, avanca, 0.05, 3), 0.4);
    por(cano(l * 0.24, 0.3, 0.1, l * 0.11, 0.18, 0.33, 0.042, 3, 0.036), PARTE.pele,
      cano(l * 0.28, 0.76 + sobe, avanca, l * 0.24, 1.04 + sobe, avanca + 0.03, 0.042, 3, 0.036), 1);
    if (!comPernas) continue;
    por(cano(l * 0.085, 0.06, 0, l * 0.11, 0.06, 0.42, 0.085, 4, 0.068), PARTE.bermuda,
      cano(l * 0.085, 0.06 + sobe, avanca, l * 0.1, 0.02, avanca + 0.07, 0.085, 4, 0.068));
    por(cano(l * 0.11, 0.06, 0.42, l * 0.11, -0.44, 0.44, 0.058, 4, 0.045), PARTE.pele,
      cano(l * 0.1, 0.02, avanca + 0.07, l * 0.11, -0.44, 0.44, 0.058, 4, 0.045));
  }

  const junta = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  junta.computeVertexNormals();
  return junta;
}

/** Senta uma pessoa em cada lugar. Um desenho pra torcida inteira. */
export function sentarTorcida(lugares: readonly LugarNaTorcida[], jeito: JeitoDaTorcida): TorcidaConstruida {
  const rnd = sorteio(jeito.semente ?? 20250921);
  const grupos = Math.min(MAX_GRUPOS, jeito.grupos ?? 1);
  const root = new THREE.Group();
  root.name = 'torcida';

  const quantos = Math.max(1, lugares.length);
  const geo = pessoa(jeito.pernas);
  const doShader = {
    relogioDaTorcida: { value: 0 },
    festaDaTorcida: { value: new Float32Array(MAX_GRUPOS) },
  };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, doShader);
    porPocaDeLuz(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 naFesta, corDaPele, corDoCabelo;
        attribute vec2 tipo, jeito;
        uniform float relogioDaTorcida, festaDaTorcida[${MAX_GRUPOS}];`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (tipo.x > 2.5) vColor.rgb = mix(vec3(0.05, 0.08, 0.16), instanceColor.bgr, 0.4);
        else if (tipo.x > 1.5) vColor.rgb = corDoCabelo;
        else if (tipo.x > 0.5) vColor.rgb = corDaPele;`)
      .replace('#include <begin_vertex>', `
        // Um em cada cinco so' olha: torcida que levanta inteira e' coreografia.
        float festa = festaDaTorcida[int(jeito.y + 0.5)] * step(0.2, fract(jeito.x * 7.31));
        float dePe = smoothstep(0.0, 0.35, festa);
        vec3 transformed = mix(position, naFesta, dePe);
        transformed.x += tipo.y * dePe * 0.13 * sin(relogioDaTorcida * 8.0 + jeito.x);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(0.16, 0.13, escuroDaHora);');
  };
  material.customProgramCacheKey = () => 'torcida';

  const gente = new THREE.InstancedMesh(geo, material, quantos);
  gente.name = 'torcida-corpos';
  gente.castShadow = false;
  gente.receiveShadow = false;
  // A caixa da torcida e' enorme e a camera chega perto da rede: sem isto a
  // arquibancada inteira some quando o centro dela sai do frustum.
  gente.frustumCulled = false;

  const pele = new THREE.InstancedBufferAttribute(new Float32Array(quantos * 3), 3);
  const cabelo = new THREE.InstancedBufferAttribute(new Float32Array(quantos * 3), 3);
  const jeitos = new THREE.InstancedBufferAttribute(new Float32Array(quantos * 2), 2);
  geo.setAttribute('corDaPele', pele);
  geo.setAttribute('corDoCabelo', cabelo);
  geo.setAttribute('jeito', jeitos);

  const m4 = new THREE.Matrix4();
  const giro = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const tamanho = new THREE.Vector3();
  const onde = new THREE.Vector3();
  const cor = new THREE.Color();
  const deUma = (lista: readonly number[]): THREE.Color => cor.setHex(lista[Math.floor(rnd() * lista.length)]!);

  const base = new Float32Array(quantos * 3);
  const fases = new Float32Array(quantos);
  const doGrupo = new Uint8Array(quantos);

  lugares.forEach((lugar, i) => {
    /**
     * Um pouco de altura pra cada um, e sempre pra MENOS.
     *
     * Gente do mesmo tamanho na mesma fileira e' a coisa que mais denuncia
     * copia. Encolher, e nunca crescer, e' de proposito: quem cresce acaba com
     * a cabeca dentro do degrau de tras.
     */
    const escala = jeito.altura * (1 - rnd() * 0.14);
    giro.setFromAxisAngle(eixoY, lugar.giro);
    m4.compose(onde.set(lugar.x, lugar.y, lugar.z), giro, tamanho.setScalar(escala));
    gente.setMatrixAt(i, m4);

    const semCamisa = jeito.pernas && rnd() < 0.18;
    deUma(PELES).toArray(pele.array, i * 3);
    gente.setColorAt(i, semCamisa ? cor : deUma(CAMISAS));
    deUma(CABELOS).toArray(cabelo.array, i * 3);

    base[i * 3] = lugar.x;
    base[i * 3 + 1] = lugar.y;
    base[i * 3 + 2] = lugar.z;
    // A fase e' o que separa uma torcida de um corpo de baile.
    fases[i] = rnd() * Math.PI * 2;
    doGrupo[i] = Math.min(grupos - 1, lugar.grupo ?? 0);
    jeitos.setXY(i, fases[i]!, doGrupo[i]!);
  });
  gente.instanceMatrix.needsUpdate = true;
  if (gente.instanceColor) gente.instanceColor.needsUpdate = true;
  gente.count = lugares.length;
  root.add(gente);

  /**
   * O movimento mexe SO' na translacao da matriz, e nao recompoe matriz nenhuma.
   *
   * Giro e escala de cada um nunca mudam, entao recompor mil matrizes por
   * quadro seria refazer a mesma conta pra chegar no mesmo resultado. Numa
   * `Matrix4` em ordem de coluna, os indices 12, 13 e 14 SAO a translacao —
   * escrever dois floats por pessoa e' o quadro inteiro.
   */
  const { balanco, pulo, festa: duracaoDaFesta } = ESTADIO.torcida;
  const matrizes = gente.instanceMatrix.array as Float32Array;
  const festas = new Float32Array(MAX_GRUPOS);
  let relogio = 0;

  return {
    root,
    quantidade: lugares.length,
    update(dt: number): void {
      relogio += dt;
      doShader.relogioDaTorcida.value = relogio;
      /**
       * A festa nao ligou e desligou: ela DECAI.
       *
       * Mil pessoas caindo no mesmo quadro parece um bug de fisica. Com a forca
       * indo a zero aos poucos, o pulo vai virando balanco, que e' como uma
       * arquibancada volta ao normal depois de um ponto.
       */
      const sobe = 1 - Math.exp(-dt * SUBIDA);
      for (let g = 0; g < grupos; g++) {
        festas[g] = Math.max(0, festas[g]! - dt);
        const vai = duracaoDaFesta > 0 ? festas[g]! / duracaoDaFesta : 0;
        const visto = doShader.festaDaTorcida.value[g]!;
        doShader.festaDaTorcida.value[g] = vai > visto ? visto + (vai - visto) * sobe : vai;
      }

      for (let i = 0; i < lugares.length; i++) {
        const fase = fases[i]!;
        const forca = doShader.festaDaTorcida.value[doGrupo[i]!]!;
        let y = base[i * 3 + 1]! + Math.sin(relogio * 1.7 + fase) * balanco;

        /**
         * `abs` do seno, e nao o seno: quem pula sai do banco pra CIMA e volta.
         * Com o seno cru metade da torcida afundaria no degrau a cada ciclo.
         */
        if (forca > 0) y += Math.abs(Math.sin(relogio * 7 + fase * 2.5)) * pulo * forca;

        matrizes[i * 16 + 12] = base[i * 3]! + Math.sin(relogio * 1.1 + fase * 1.7) * balanco * 0.6;
        matrizes[i * 16 + 13] = y;
      }
      gente.instanceMatrix.needsUpdate = true;
    },
    comemorar(grupo?: number, forca = 1): void {
      for (let g = 0; g < grupos; g++) {
        // O maior dos dois: a palma nao pode mandar sentar quem ainda festeja.
        if (grupo === undefined || g === grupo) festas[g] = Math.max(festas[g]!, duracaoDaFesta * forca);
      }
    },
    dispose(): void {
      geo.dispose();
      material.dispose();
      gente.dispose();
    },
  };
}

/**
 * Descobre os lugares e senta gente neles.
 *
 * `estadio` tem que estar com a matriz de mundo ATUALIZADA e na escala final —
 * o raycast le' `matrixWorld`, e um estadio medido antes de encolher poria a
 * torcida flutuando onde os degraus estavam.
 */
export function construirTorcida(estadio: THREE.Object3D): TorcidaConstruida {
  const bancos: THREE.Mesh[] = [];
  estadio.traverse((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    for (const m of Array.isArray(malha.material) ? malha.material : [malha.material]) {
      if (MATERIAIS_DE_BANCO.has(m.name)) { bancos.push(malha); return; }
    }
  });

  const { passo, densidade, altura } = ESTADIO.torcida;

  const caixa = new THREE.Box3().setFromObject(estadio);
  const raio = new THREE.Raycaster();
  const deCima = new THREE.Vector3(0, -1, 0);
  const origem = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const rnd = sorteio(20250921);

  const lugares: LugarNaTorcida[] = [];

  for (let x = caixa.min.x; x <= caixa.max.x; x += passo) {
    for (let z = caixa.min.z; z <= caixa.max.z; z += passo) {
      if (rnd() > densidade) continue;

      // O sorteio vem ANTES do raycast: e' o filtro mais barato dos dois, e
      // pular o raio de quem nao vai sentar corta um terco do trabalho.
      origem.set(x + (rnd() - 0.5) * passo * 0.5, ALTURA_DO_RAIO, z + (rnd() - 0.5) * passo * 0.5);
      raio.set(origem, deCima);

      const batidas = raio.intersectObjects(bancos, false);
      const primeira = batidas[0];
      if (!primeira || primeira.point.y < ALTURA_MINIMA) continue;

      // So' senta em superficie plana. Sem isto a torcida escorre pela face
      // vertical do degrau e fica gente saindo do meio da parede.
      if (primeira.face) {
        normal.copy(primeira.face.normal)
          .transformDirection(primeira.object.matrixWorld);
        if (normal.y < HORIZONTAL) continue;
      }

      /**
       * Todo mundo olha pro centro, mais um desvio.
       *
       * Torcida perfeitamente alinhada le' como grade de soldados. O desvio de
       * ate' meio radiano e' o bastante pra quebrar a fileira sem ninguem
       * aparecer de costas pro jogo.
       */
      const paraOCentro = Math.atan2(-primeira.point.x, -primeira.point.z);
      lugares.push({ x: primeira.point.x, y: primeira.point.y, z: primeira.point.z, giro: paraOCentro + (rnd() - 0.5) * 0.5 });
    }
  }

  return sentarTorcida(lugares, { altura, pernas: false });
}
