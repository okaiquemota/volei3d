import { COURT, EVENTO } from '../config';
import { PRAIA } from './praia';

/**
 * ONDE fica cada coisa do campeonato na praia. Logica pura, como a orla.
 *
 * Nada aqui tem colisor pro atleta, entao a regra que sustenta o plano e' uma
 * so': nada entra na ZONA LIVRE de quadra nenhuma. O teste confere. Quem passeia
 * pela areia tem corpo, e pra ele o plano devolve os OBSTACULOS.
 *
 * As quadras da praia estao todas com `rotacao: 0` (ver `praia.ts`), e por isso
 * da' pra falar em x e z do mundo direto.
 */

export interface Retangulo { x: number; z: number; meiaX: number; meiaZ: number }
export interface Placa { x: number; z: number; giro: number; anuncio: number }
/** Um lugar sentado. `giro` leva o +Z da pessoa pra quadra; `quadra` e' pra quem ela torce. */
export interface Assento { x: number; y: number; z: number; giro: number; quadra: number }
export interface Ponto3 { x: number; y: number; z: number }
export interface Cabo { de: Ponto3; ate: Ponto3 }
/** `sentidos`: pra que lado (sinal de x) olha cada face da arquibancada. */
export interface Arquibancada { x: number; sentidos: number[] }
export interface Torre { x: number; z: number; sentidos: number[] }

export interface PlanoDoEvento {
  placas: Placa[];
  bandeiras: Placa[];
  arquibancadas: Arquibancada[];
  assentos: Assento[];
  postes: Ponto3[];
  cabos: Cabo[];
  torres: Torre[];
  obstaculos: Retangulo[];
}

/** Quantos anuncios diferentes ha' pra repartir pelas placas. */
export const ANUNCIOS = 7;

const LIVRE_X = COURT.width / 2 + COURT.freeZone;
const LIVRE_Z = COURT.length / 2 + COURT.freeZone;
const BANCO = EVENTO.arquibancada;

/** Do meio do espinhaco ate' o fim do ultimo degrau. */
export const MEIA_ARQUIBANCADA = BANCO.espinhaco + BANCO.fileiras * BANCO.fundo;

/** O centro do degrau `fileira` (0 e' o de baixo), a partir do espinhaco. */
export function degrau(fileira: number): { afastado: number; altura: number } {
  return {
    afastado: BANCO.espinhaco + (BANCO.fileiras - 1 - fileira) * BANCO.fundo + BANCO.fundo / 2,
    altura: (fileira + 1) * BANCO.degrau,
  };
}

export function planejarEvento(semente = 5): PlanoDoEvento {
  let estado = semente >>> 0;
  const sorte = (): number => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 0x100000000;
  };

  const placas: Placa[] = [];
  const bandeiras: Placa[] = [];
  const obstaculos: Retangulo[] = [];
  const { largura, porLado } = EVENTO.placa;
  const meioDoLado = (largura * porLado) / 2;
  const px = LIVRE_X + EVENTO.folgaDasPlacas;
  const pz = LIVRE_Z + EVENTO.folgaDasPlacas;

  PRAIA.forEach((quadra, q) => {
    const cx = quadra.posicao.x;
    // As quatro faces, com os cantos ABERTOS: e' por eles que se entra andando.
    // Passo primo com o numero de anuncios: dois iguais nunca ficam lado a lado.
    let n = q * 3;
    for (const lado of [1, -1]) {
      for (let i = 0; i < porLado; i++) {
        const ao = -meioDoLado + largura * (i + 0.5);
        placas.push({ x: cx + ao, z: lado * pz, giro: lado > 0 ? Math.PI : 0, anuncio: (n += 2) % ANUNCIOS });
        placas.push({ x: cx + lado * px, z: ao, giro: (-lado * Math.PI) / 2, anuncio: (n += 3) % ANUNCIOS });
      }
      obstaculos.push({ x: cx, z: lado * pz, meiaX: meioDoLado, meiaZ: 0.06 });
      obstaculos.push({ x: cx + lado * px, z: 0, meiaX: 0.06, meiaZ: meioDoLado });
      for (const ponta of [1, -1]) {
        bandeiras.push({
          x: cx + ponta * EVENTO.bandeira.x, z: lado * EVENTO.bandeira.z, giro: lado > 0 ? Math.PI : 0,
          anuncio: (n += 2) % ANUNCIOS,
        });
      }
    }
  });

  /**
   * Uma arquibancada por corredor entre quadras, de dois lados, e uma de um
   * lado so' em cada ponta: toda quadra tem gente dos dois lados.
   */
  const doMeio = px + BANCO.passagem + MEIA_ARQUIBANCADA;
  const ordenadas = PRAIA.map((l) => l.posicao.x).sort((a, b) => a - b);
  const arquibancadas: Arquibancada[] = [{ x: ordenadas[0]! - doMeio, sentidos: [1] }];
  for (let i = 1; i < ordenadas.length; i++) arquibancadas.push({ x: (ordenadas[i - 1]! + ordenadas[i]!) / 2, sentidos: [-1, 1] });
  arquibancadas.push({ x: ordenadas[ordenadas.length - 1]! + doMeio, sentidos: [-1] });

  const quadraPerto = (x: number): number =>
    PRAIA.reduce((melhor, l, i) => (Math.abs(l.posicao.x - x) < Math.abs(PRAIA[melhor]!.posicao.x - x) ? i : melhor), 0);

  const assentos: Assento[] = [];
  for (const banco of arquibancadas) {
    for (const s of banco.sentidos) {
      for (let f = 0; f < BANCO.fileiras; f++) {
        const { afastado, altura } = degrau(f);
        for (let z = -BANCO.meioComprimento + BANCO.assento / 2; z < BANCO.meioComprimento; z += BANCO.assento) {
          if (Math.abs(z) < BANCO.escada || sorte() > BANCO.lotacao) continue;
          assentos.push({
            // Na beira do degrau, com a perna pra fora: o pe' cai no de baixo.
            x: banco.x + s * (afastado + 0.03), y: altura, z: z + (sorte() - 0.5) * 0.14,
            giro: (s * Math.PI) / 2 + (sorte() - 0.5) * 0.5,
            quadra: quadraPerto(banco.x + s * (MEIA_ARQUIBANCADA + 1)),
          });
        }
      }
    }
    // De um lado so', o outro e' uma parede no espinhaco.
    const deUm = banco.sentidos.length === 1 ? banco.sentidos[0]! : 0;
    const meiaX = deUm ? (MEIA_ARQUIBANCADA + BANCO.espinhaco) / 2 : MEIA_ARQUIBANCADA;
    obstaculos.push({ x: banco.x + deUm * (MEIA_ARQUIBANCADA - meiaX), z: 0, meiaX, meiaZ: BANCO.meioComprimento });
  }

  /**
   * O varal: um cabo atras de cada linha de fundo, e uma linha por cima de cada
   * arquibancada, tudo emendado.
   */
  const postes: Ponto3[] = [];
  const cabos: Cabo[] = [];
  const poste = (x: number, z: number, altura: number): Ponto3 => {
    const p = { x, y: altura, z };
    postes.push(p);
    obstaculos.push({ x, z, meiaX: 0.08, meiaZ: 0.08 });
    return p;
  };
  const { altura: alto, alturaNoPublico } = EVENTO.varal;
  const canto = { x: LIVRE_X + 1.4, z: EVENTO.varal.z };
  const noBanco = arquibancadas.map((b) => [1, -1].map((l) => poste(b.x, l * (BANCO.meioComprimento + 0.4), alturaNoPublico)));
  for (const [longe, perto] of noBanco) cabos.push({ de: longe!, ate: perto! });
  for (const lugar of PRAIA) {
    [1, -1].forEach((lado, l) => {
      const direito = poste(lugar.posicao.x + canto.x, lado * canto.z, alto);
      const esquerdo = poste(lugar.posicao.x - canto.x, lado * canto.z, alto);
      cabos.push({ de: esquerdo, ate: direito });
      // Cada canto emenda na arquibancada mais perto dele.
      for (const c of [direito, esquerdo]) {
        const b = arquibancadas.reduce((m, a, i) => (Math.abs(a.x - c.x) < Math.abs(arquibancadas[m]!.x - c.x) ? i : m), 0);
        cabos.push({ de: c, ate: noBanco[b]![l]! });
      }
    });
  }

  const torres: Torre[] = [];
  for (const b of arquibancadas) {
    for (const lado of [1, -1]) {
      torres.push({ x: b.x, z: lado * EVENTO.torre.z, sentidos: b.sentidos });
      obstaculos.push({ x: b.x, z: lado * EVENTO.torre.z, meiaX: 0.3, meiaZ: 0.3 });
    }
  }

  return { placas, bandeiras, arquibancadas, assentos, postes, cabos, torres, obstaculos };
}

/**
 * Tira um ponto de dentro dos obstaculos, pela face mais perto.
 *
 * Quem nao encostou em nada sai com os MESMOS numeros, sem conta nenhuma: o
 * `Motor` compara posicao por igualdade pra saber que bateu numa parede.
 */
export function empurrarPraFora(p: { x: number; z: number }, raio: number, obstaculos: readonly Retangulo[]): void {
  for (const o of obstaculos) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const dentroX = o.meiaX + raio - Math.abs(dx);
    const dentroZ = o.meiaZ + raio - Math.abs(dz);
    if (dentroX <= 0 || dentroZ <= 0) continue;
    if (dentroX < dentroZ) p.x = o.x + (dx < 0 ? -1 : 1) * (o.meiaX + raio);
    else p.z = o.z + (dz < 0 ? -1 : 1) * (o.meiaZ + raio);
  }
}
