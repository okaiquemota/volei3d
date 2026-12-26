import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, GINASIO } from '../config';
import { construirPlacas, type Painel } from './buildPlacas';
import { sentarTorcida } from './buildTorcida';
import { noLance, planejarGinasio, type Lance } from './ginasio';
import { construirLampadas, lampada } from './lampadas';
import { porPocaDeLuz } from './luzDaHora';
import { cano, cor, lugar, peca } from './pecas';
import { criarPlacarDoGinasio } from './textures';

/**
 * O ginasio: salao escuro, quadra acesa, torcida em volta.
 *
 * Este cenario ja' foi um branco infinito com a quadra boiando no meio. Aqui ela
 * esta' em algum lugar: arquibancada dos quatro lados, fita de propaganda
 * acesa, fachos descendo do teto e um placar que funciona na parede.
 *
 * Nada tem colisor e nada chega na zona livre (o anel de placas e' o mesmo do
 * estadio). Sete desenhos: casca, paredes, paineis, torcida, lampadas, fachos e
 * os dois placares.
 */
export interface GinasioConstruido {
  raiz: THREE.Group;
  atualizar(dt: number): void;
  comemorar(forca?: number): void;
  /** Escreve o placar da parede. So' redesenha quando algo mudou. */
  placar(home: LadoNaParede, away: LadoNaParede): void;
  dispose(): void;
}

export interface LadoNaParede { nome: string; cor: number; pontos: number }

const TINTA = COLORS.ginasio;
const BANCO = GINASIO.arquibancada;

function arquibancada(l: Lance, partes: THREE.BufferGeometry[]): void {
  const caixa = (largura: number, altura: number, fundo: number, ao: number, y: number, atras: number, tinta: number): void => {
    const p = noLance(l, ao, atras);
    partes.push(peca(new THREE.BoxGeometry(largura, altura, fundo), lugar(p.x, y, p.z, l.giro, 1), () => tinta));
  };
  const largura = l.meioComprimento * 2;
  // Os blocos de cadeira trocam de cor: fileira inteira de uma cor so' e' uma faixa.
  const cortes = [-l.meioComprimento, ...l.escadas, l.meioComprimento];
  for (let f = 0; f < BANCO.fileiras; f++) {
    const alto = (f + 1) * BANCO.degrau;
    const atras = (f + 0.5) * BANCO.fundo;
    caixa(largura, alto - 0.05, BANCO.fundo, 0, (alto - 0.05) / 2, atras, TINTA.degrau);
    for (let b = 0; b + 1 < cortes.length; b++) {
      const de = cortes[b]! + (b > 0 ? BANCO.escada : 0);
      const ate = cortes[b + 1]! - (b + 2 < cortes.length ? BANCO.escada : 0);
      caixa(ate - de, 0.06, BANCO.fundo * 0.62, (de + ate) / 2, alto - 0.02, atras - 0.1, (b + f) % 2 ? TINTA.assentoB : TINTA.assentoA);
    }
    for (const e of l.escadas) {
      for (const meio of [0, 1]) {
        caixa(BANCO.escada * 1.8, 0.05, BANCO.fundo / 2, e, alto - (1 - meio) * BANCO.degrau * 0.5 + 0.01, atras - BANCO.fundo * (0.25 - meio * 0.5), TINTA.escada);
      }
    }
  }
  // O guarda-corpo do alto, contra a parede.
  const topo = BANCO.fileiras * BANCO.degrau;
  const fim = BANCO.fileiras * BANCO.fundo + 0.05;
  for (const y of [0.6, 1.05]) {
    const a = noLance(l, -l.meioComprimento, fim);
    const b = noLance(l, l.meioComprimento, fim);
    partes.push(peca(cano(a.x, topo + y, a.z, b.x, topo + y, b.z, 0.03, 4), null, () => TINTA.viga));
  }
}

/** Trelicas do teto, atravessando a quadra, e o que pende delas. */
function teto(partes: THREE.BufferGeometry[], lampadas: THREE.BufferGeometry[]): void {
  const { meiaX, meiaZ, altura } = GINASIO;
  const branco = new THREE.Color(1, 0.95, 0.86).multiplyScalar(7);
  for (let z = -20; z <= 20; z += 8) {
    for (const [y, r] of [[altura - 0.5, 0.09], [altura - 1.7, 0.09]] as const) {
      partes.push(peca(cano(-meiaX, y, z, meiaX, y, z, r, 4), null, () => TINTA.viga));
    }
    for (let x = -meiaX; x < meiaX - 1; x += 2.4) {
      partes.push(peca(cano(x, altura - 1.7, z, x + 1.2, altura - 0.5, z, 0.05, 3), null, () => TINTA.viga));
      partes.push(peca(cano(x + 1.2, altura - 0.5, z, x + 2.4, altura - 1.7, z, 0.05, 3), null, () => TINTA.viga));
    }
    if (Math.abs(z) > 14) continue;
    for (const x of [-7.4, -2.5, 2.5, 7.4]) {
      partes.push(peca(new THREE.BoxGeometry(2.3, 0.16, 0.8).translate(x, altura - 2, z), null, () => 0x55648c));
      lampadas.push(lampada(new THREE.PlaneGeometry(2.1, 0.62).rotateX(Math.PI / 2), lugar(x, altura - 2.09, z, 0, 1), branco));
    }
  }
  for (const x of [-9, 9]) partes.push(peca(cano(x, altura - 1.1, -meiaZ, x, altura - 1.1, meiaZ, 0.1, 4), null, () => TINTA.viga));
}

/** Costelas da parede e as fitas de luz entre elas. */
function costelas(partes: THREE.BufferGeometry[], lampadas: THREE.BufferGeometry[]): void {
  const { meiaX, meiaZ, altura } = GINASIO;
  const frio = new THREE.Color(0.08, 0.5, 1).multiplyScalar(2.6);
  const quente = new THREE.Color(1, 0.3, 0.1).multiplyScalar(2.6);
  const faixa = (x: number, z: number, giro: number, i: number): void => {
    const m = lugar(x, 0, z, giro, 1);
    partes.push(peca(new THREE.BoxGeometry(0.5, altura, 0.35).translate(0, altura / 2, 0.17), m, () => TINTA.costela));
    // Inclinadas: fita de luz em pe' le' como porta de elevador.
    lampadas.push(lampada(new THREE.PlaneGeometry(0.1, 5.6).rotateZ(i % 2 ? 0.42 : -0.42).translate(2.5, 8.6, 0.06), m, i % 2 ? quente : frio));
  };
  let i = 0;
  for (let z = -meiaZ; z < meiaZ; z += 5) {
    faixa(meiaX, z, -Math.PI / 2, i);
    faixa(-meiaX, z + 5, Math.PI / 2, i++);
  }
  for (let x = -meiaX; x < meiaX - 1; x += (2 * meiaX) / 7) {
    faixa(x, -meiaZ, 0, i);
    faixa(x + (2 * meiaX) / 7, meiaZ, Math.PI, i++);
  }
}

/** Parede e teto, olhando so' pra DENTRO: de fora (a camera de passeio recua 30 m) o salao fica aberto. */
function paredes(): THREE.BufferGeometry {
  const { meiaX, meiaZ, altura } = GINASIO;
  const partes: THREE.BufferGeometry[] = [];
  const parede = (largura: number, m: THREE.Matrix4): void => {
    for (const [de, ate, tinta] of [[0, 4, TINTA.parede], [4, 5.4, TINTA.teto], [5.4, altura, TINTA.paredeAlta]] as const) {
      partes.push(peca(new THREE.PlaneGeometry(largura, ate - de, 8, 1).translate(0, (de + ate) / 2, 0), m, (_c, t) => cor(tinta, ((t >> 1) % 2) * 0.12)));
    }
  };
  parede(meiaX * 2, lugar(0, 0, meiaZ, Math.PI, 1));
  parede(meiaX * 2, lugar(0, 0, -meiaZ, 0, 1));
  parede(meiaZ * 2, lugar(meiaX, 0, 0, -Math.PI / 2, 1));
  parede(meiaZ * 2, lugar(-meiaX, 0, 0, Math.PI / 2, 1));
  partes.push(peca(new THREE.PlaneGeometry(meiaX * 2, meiaZ * 2).rotateX(Math.PI / 2).translate(0, altura, 0), null, () => TINTA.teto));
  const junta = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  junta.computeVertexNormals();
  return junta;
}

/** Os fachos: cones somados a' imagem, mais fortes em cima e sumindo antes do chao. */
function fachos(): { malha: THREE.Mesh; dispose(): void } {
  const { raioEmCima, raioEmbaixo, forca } = GINASIO.facho;
  const partes: THREE.BufferGeometry[] = [];
  const alto = GINASIO.altura - 2.1;
  for (const x of [-7.4, 7.4]) {
    for (const z of [-12, -4, 4, 12]) {
      const cone = new THREE.CylinderGeometry(raioEmCima, raioEmbaixo, alto, 20, 1, true).translate(0, -alto / 2, 0);
      // Cada um cai pro meio da quadra.
      partes.push(cone.rotateZ(-Math.sign(x) * 0.3).rotateX(Math.sign(z) * 0.12).translate(x, alto, z));
    }
  }
  const geo = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { luz: { value: new THREE.Color(0.75, 0.88, 1).multiplyScalar(forca) } },
    vertexShader: `
      varying vec2 vUv2;
      varying vec3 vN, vPraCamera;
      void main() {
        vUv2 = uv;
        vN = normalize(normalMatrix * normal);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vPraCamera = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 luz;
      varying vec2 vUv2;
      varying vec3 vN, vPraCamera;
      void main() {
        // De raspao o cone some: a borda dele e' ar, nao vidro.
        float cheio = pow(abs(dot(normalize(vN), normalize(vPraCamera))), 2.2);
        float altura = vUv2.y;
        gl_FragColor = vec4(luz * cheio * (0.12 + 0.88 * altura * altura) * smoothstep(0.0, 0.25, altura) * smoothstep(1.0, 5.0, length(vPraCamera)), 1.0);
      }`,
  });
  const malha = new THREE.Mesh(geo, material);
  malha.name = 'fachos';
  malha.renderOrder = 5;
  return { malha, dispose(): void { geo.dispose(); material.dispose(); } };
}

export function construirGinasio(): GinasioConstruido {
  const { meiaX, meiaZ, fita, placar: telao } = GINASIO;
  const plano = planejarGinasio();
  const raiz = new THREE.Group();
  raiz.name = 'ginasio';

  const partes: THREE.BufferGeometry[] = [];
  const lampadas: THREE.BufferGeometry[] = [];
  for (const l of plano.lances) arquibancada(l, partes);
  teto(partes, lampadas);
  costelas(partes, lampadas);
  // A moldura dos dois placares.
  for (const s of [1, -1]) {
    partes.push(peca(new THREE.BoxGeometry(telao.largura + 0.3, telao.altura + 0.3, 0.3).translate(0, telao.y + telao.altura / 2, s * (meiaZ - 0.2)), null, () => 0x0a0f22));
  }

  const casca = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  casca.computeVertexNormals();
  const daParede = paredes();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    porPocaDeLuz(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.14;');
  };
  material.customProgramCacheKey = () => 'ginasio';
  for (const geo of [casca, daParede]) {
    const malha = new THREE.Mesh(geo, material);
    malha.receiveShadow = true;
    raiz.add(malha);
  }

  // O anel da quadra e a fita que da' a volta na parede, numa malha so'.
  const naParede: Painel[] = [];
  let n = 0;
  const volta = (meia: number, livre: number, posto: (ao: number) => { x: number; z: number; giro: number }): void => {
    for (let ao = livre + fita.largura / 2; ao + fita.largura / 2 <= meia; ao += fita.largura) {
      for (const s of [1, -1]) naParede.push({ ...posto(s * ao), largura: fita.largura, altura: fita.altura, y: fita.y, anuncio: (n += 3) % 7 });
    }
  };
  for (const s of [1, -1]) {
    volta(meiaZ - 0.6, 0, (ao) => ({ x: s * (meiaX - 0.45), z: ao, giro: (-s * Math.PI) / 2 }));
    volta(meiaX - 0.6, telao.largura / 2 + 0.3, (ao) => ({ x: ao, z: s * (meiaZ - 0.45), giro: s > 0 ? Math.PI : 0 }));
  }
  const paineis = construirPlacas(naParede);
  raiz.add(paineis.malha);

  const torcida = sentarTorcida(plano.lugares, { altura: GINASIO.alturaDoPublico, pernas: true, semente: 77 });
  raiz.add(torcida.root);

  const luzes = construirLampadas(lampadas);
  const ar = fachos();
  raiz.add(luzes.malha, ar.malha);

  // O placar acende por si: um pouco acima de 1 ele le' como tela, e nao como cartaz.
  const tela = criarPlacarDoGinasio();
  const geoTela = new THREE.PlaneGeometry(telao.largura, telao.altura);
  const matTela = new THREE.MeshBasicMaterial({ map: tela.textura });
  matTela.color.setScalar(1.25);
  for (const s of [1, -1]) {
    const malha = new THREE.Mesh(geoTela, matTela);
    malha.position.set(0, telao.y + telao.altura / 2, s * (meiaZ - 0.36));
    malha.rotation.y = s > 0 ? Math.PI : 0;
    raiz.add(malha);
  }

  let escrito = '';
  return {
    raiz,
    atualizar(dt: number): void { torcida.update(dt); },
    comemorar(forca?: number): void { torcida.comemorar(undefined, forca); },
    placar(home: LadoNaParede, away: LadoNaParede): void {
      const chave = JSON.stringify([home, away]);
      if (chave === escrito) return;
      escrito = chave;
      tela.escrever(home, away);
    },
    dispose(): void {
      casca.dispose();
      daParede.dispose();
      material.dispose();
      paineis.dispose();
      torcida.dispose();
      luzes.dispose();
      ar.dispose();
      geoTela.dispose();
      matTela.dispose();
      tela.textura.dispose();
    },
  };
}
