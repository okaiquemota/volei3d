import * as THREE from 'three';
import { COLORS, EVENTO } from '../config';
import { construirPaineis, doTamanhoDaPraia } from './buildPlacas';
import { sentarTorcida } from './buildTorcida';
import { MEIA_ARQUIBANCADA, degrau, planejarEvento, type PlanoDoEvento, type Retangulo } from './evento';
import { construirLampadas, lampada } from './lampadas';
import { cano, lugar, peca } from './pecas';
import { PRAIA } from './praia';

/**
 * O campeonato desenhado: arquibancada com gente, placas, bandeiras, varal de
 * luzes e torres. ONDE cada coisa fica mora em `evento.ts`.
 *
 * Quatro desenhos a mais na praia inteira: os paineis (placas e bandeiras), a
 * torcida, as lampadas e os fios. O que e' madeira e ferro entra na malha unica
 * da orla (`partes`), que ja' existia.
 */
export interface EventoConstruido {
  raiz: THREE.Group;
  /** Madeira e ferro, pra juntar com o resto do cenario parado. */
  partes: THREE.BufferGeometry[];
  /**
   * O que e' alto e NAO pode fazer sombra: torre e poste. A cabeca de uma torre
   * desenhava uma mancha redonda no meio da quadra — igualzinha a' da bola.
   */
  semSombra: THREE.BufferGeometry[];
  /** O que quem passeia contorna. */
  obstaculos: readonly Retangulo[];
  atualizar(dt: number): void;
  /** `refletores`: 0 apagado, 1 noite fechada. */
  acender(refletores: number): void;
  /** A torcida daquela quadra (indice em `PRAIA`) comemora. Ver `buildTorcida`. */
  comemorar(quadra: number, forca?: number): void;
  dispose(): void;
}

const BANCO = EVENTO.arquibancada;

function arquibancadas(plano: PlanoDoEvento, partes: THREE.BufferGeometry[]): void {
  const comprimento = BANCO.meioComprimento * 2;
  for (const { x, sentidos } of plano.arquibancadas) {
    for (const s of sentidos) {
      for (let f = 0; f < BANCO.fileiras; f++) {
        const { afastado, altura } = degrau(f);
        const cx = x + s * afastado;
        partes.push(peca(new THREE.BoxGeometry(BANCO.fundo, altura - 0.06, comprimento).translate(cx, (altura - 0.06) / 2, 0), null,
          () => COLORS.arquibancadaDaPraia.corpo));
        // O assento e' uma tabua que passa 3 cm da frente: a sombra dela separa os degraus.
        partes.push(peca(new THREE.BoxGeometry(BANCO.fundo + 0.06, 0.06, comprimento + 0.06).translate(cx + s * 0.03, altura - 0.03, 0), null,
          () => (f % 2 ? COLORS.arquibancadaDaPraia.assentoB : COLORS.arquibancadaDaPraia.assentoA)));
      }
      // A escada no meio, mais clara: dois degraus por fileira.
      for (let d = 0; d < BANCO.fileiras * 2; d++) {
        const alto = ((d + 1) * BANCO.degrau) / 2;
        const px = x + s * (MEIA_ARQUIBANCADA - (d + 0.5) * (BANCO.fundo / 2));
        partes.push(peca(new THREE.BoxGeometry(BANCO.fundo / 2, 0.05, BANCO.escada * 1.6).translate(px, alto + 0.012, 0), null,
          () => COLORS.arquibancadaDaPraia.escada));
      }
    }
    // O espinhaco: patamar no alto e corrimao.
    const topo = BANCO.fileiras * BANCO.degrau;
    partes.push(peca(new THREE.BoxGeometry(BANCO.espinhaco * 2, topo + 0.1, comprimento).translate(x, (topo + 0.1) / 2, 0), null,
      () => COLORS.arquibancadaDaPraia.corpo));
    for (let z = -BANCO.meioComprimento + 0.05; z <= BANCO.meioComprimento; z += 2.15) {
      partes.push(peca(cano(x, topo, z, x, topo + 1, z, 0.03, 4), null, () => COLORS.arquibancadaDaPraia.ferro));
    }
    for (const y of [0.55, 1]) {
      partes.push(peca(cano(x, topo + y, -BANCO.meioComprimento, x, topo + y, BANCO.meioComprimento, 0.028, 4), null, () => COLORS.arquibancadaDaPraia.ferro));
    }
  }
}

/** Um ponto do cabo: parabola, que a esta distancia ninguem separa de uma catenaria. */
function noCabo(de: THREE.Vector3Like, ate: THREE.Vector3Like, t: number, barriga: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(
    de.x + (ate.x - de.x) * t,
    de.y + (ate.y - de.y) * t - 4 * barriga * t * (1 - t),
    de.z + (ate.z - de.z) * t,
  );
}

function varal(plano: PlanoDoEvento, partes: THREE.BufferGeometry[], lampadas: THREE.BufferGeometry[], fios: number[]): void {
  for (const p of plano.postes) {
    partes.push(peca(cano(p.x, 0, p.z, p.x, p.y + 0.1, p.z, 0.05, 6, 0.04), null, (c) => (c.y > p.y ? COLORS.post : 0xe9edf0)));
  }
  const quente = new THREE.Color(1, 0.62, 0.26).multiplyScalar(5);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const { de, ate } of plano.cabos) {
    const comprimento = Math.hypot(ate.x - de.x, ate.y - de.y, ate.z - de.z);
    // Cabo curto quase nao faz barriga.
    const barriga = EVENTO.varal.barriga * Math.min(1, (comprimento / 18) ** 1.5);
    const pedacos = Math.max(6, Math.round(comprimento));
    for (let i = 0; i < pedacos; i++) {
      noCabo(de, ate, i / pedacos, barriga, a);
      noCabo(de, ate, (i + 1) / pedacos, barriga, b);
      fios.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const quantas = Math.max(2, Math.round(comprimento / EVENTO.varal.entreLampadas));
    for (let i = 0; i < quantas; i++) {
      noCabo(de, ate, (i + 0.5) / quantas, barriga, a);
      lampadas.push(lampada(new THREE.IcosahedronGeometry(0.08, 0), lugar(a.x, a.y - 0.1, a.z, 0, 1), quente));
      fios.push(a.x, a.y, a.z, a.x, a.y - 0.06, a.z);
    }
  }
}

function torres(plano: PlanoDoEvento, partes: THREE.BufferGeometry[], lampadas: THREE.BufferGeometry[]): void {
  const branco = new THREE.Color(1, 0.93, 0.8).multiplyScalar(9);
  for (const t of plano.torres) {
    const alto = EVENTO.torre.altura;
    partes.push(peca(cano(t.x, 0, t.z, t.x, alto, t.z, 0.13, 6, 0.08), null, () => 0x9fb0bf));
    partes.push(peca(new THREE.BoxGeometry(0.7, 0.5, 0.7).translate(t.x, 0.25, t.z), null, () => COLORS.arquibancadaDaPraia.corpo));
    for (const s of t.sentidos) {
      // A cabeca olha pro meio da quadra daquele lado, uns 35 graus pra baixo.
      const m = lugar(t.x + s * 0.35, alto, t.z, Math.atan2(s * 13, -t.z), 1, 0.6);
      partes.push(peca(new THREE.BoxGeometry(1.7, 1.05, 0.2), m, () => 0x4a5866));
      for (const [cx, cy] of [[-0.55, 0.26], [0, 0.26], [0.55, 0.26], [-0.55, -0.26], [0, -0.26], [0.55, -0.26]] as const) {
        lampadas.push(lampada(new THREE.CircleGeometry(0.21, 8).translate(cx, cy, 0.115), m, branco));
      }
    }
  }
}

/** O pe' de cada bandeira e o mastro dela. */
function mastros(plano: PlanoDoEvento, partes: THREE.BufferGeometry[]): void {
  for (const b of plano.bandeiras) {
    const m = lugar(b.x, 0, b.z, b.giro, 1);
    partes.push(peca(cano(-0.02, 0, 0, -0.02, EVENTO.bandeira.altura + 0.05, 0, 0.03, 5, 0.014), m, () => 0xdfe5ea));
    partes.push(peca(new THREE.CylinderGeometry(0.2, 0.26, 0.12, 8, 1).translate(0, 0.06, 0), m, () => 0x3b4652));
  }
}

export function construirEvento(): EventoConstruido {
  const plano = planejarEvento();
  const raiz = new THREE.Group();
  raiz.name = 'evento';
  const partes: THREE.BufferGeometry[] = [];
  const semSombra: THREE.BufferGeometry[] = [];
  const lampadas: THREE.BufferGeometry[] = [];
  const fios: number[] = [];

  arquibancadas(plano, partes);
  mastros(plano, partes);
  varal(plano, semSombra, lampadas, fios);
  torres(plano, semSombra, lampadas);

  const paineis = construirPaineis(
    plano.placas.map((p) => ({ ...p, ...doTamanhoDaPraia })),
    plano.bandeiras.map((p) => ({ ...p, largura: 0.78, altura: EVENTO.bandeira.altura })),
  );
  raiz.add(paineis.malha);

  const torcida = sentarTorcida(
    plano.assentos.map((a) => ({ ...a, grupo: a.quadra })),
    { altura: EVENTO.alturaDoPublico, pernas: true, grupos: PRAIA.length },
  );
  raiz.add(torcida.root);

  const luzes = construirLampadas(lampadas);
  raiz.add(luzes.malha);

  const geoFios = new THREE.BufferGeometry();
  geoFios.setAttribute('position', new THREE.Float32BufferAttribute(fios, 3));
  const matFios = new THREE.LineBasicMaterial({ color: 0x2a3038 });
  const malhaDosFios = new THREE.LineSegments(geoFios, matFios);
  malhaDosFios.name = 'fios';
  raiz.add(malhaDosFios);

  return {
    raiz,
    partes,
    semSombra,
    obstaculos: plano.obstaculos,
    atualizar(dt: number): void {
      paineis.atualizar(dt);
      torcida.update(dt);
    },
    acender(refletores: number): void {
      paineis.acender(0.16 + 0.24 * refletores);
    },
    comemorar(quadra: number, forca?: number): void {
      torcida.comemorar(quadra, forca);
    },
    dispose(): void {
      paineis.dispose();
      torcida.dispose();
      luzes.dispose();
      geoFios.dispose();
      matFios.dispose();
    },
  };
}
