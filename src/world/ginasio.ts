import { GINASIO } from '../config';
import { sorteio } from './pecas';

/**
 * ONDE fica cada coisa do ginasio. Logica pura, em metros da QUADRA (o salao
 * inteiro anda junto com ela). O desenho e' `buildGinasio.ts`.
 */

/** Um lance de arquibancada: o pe' do primeiro degrau, olhando (+Z girado) pra quadra. */
export interface Lance { x: number; z: number; giro: number; meioComprimento: number; escadas: number[] }

export interface LugarNoGinasio { x: number; y: number; z: number; giro: number }

const BANCO = GINASIO.arquibancada;

/** Do espaco do lance (`ao` pro lado, `atras` pra longe da quadra) pro da quadra. */
export function noLance(l: Lance, ao: number, atras: number): { x: number; z: number } {
  const c = Math.cos(l.giro);
  const s = Math.sin(l.giro);
  return { x: l.x + ao * c - atras * s, z: l.z - ao * s - atras * c };
}

/** As escadas ficam ENTRE os blocos de cadeira. */
function escadas(meioComprimento: number, blocos: number): number[] {
  return Array.from({ length: blocos - 1 }, (_, i) => -meioComprimento + ((i + 1) * 2 * meioComprimento) / blocos);
}

export function planejarGinasio(semente = 9): { lances: Lance[]; lugares: LugarNoGinasio[] } {
  const rnd = sorteio(semente);
  const lances: Lance[] = [];
  for (const s of [1, -1]) {
    const { lado, fundoDaQuadra } = BANCO;
    lances.push({
      x: s * lado.comeco, z: 0, giro: (-s * Math.PI) / 2,
      meioComprimento: lado.meioComprimento, escadas: escadas(lado.meioComprimento, lado.blocos),
    });
    lances.push({
      x: 0, z: s * fundoDaQuadra.comeco, giro: s > 0 ? Math.PI : 0,
      meioComprimento: fundoDaQuadra.meioComprimento, escadas: escadas(fundoDaQuadra.meioComprimento, fundoDaQuadra.blocos),
    });
  }

  const lugares: LugarNoGinasio[] = [];
  for (const l of lances) {
    for (let f = 0; f < BANCO.fileiras; f++) {
      for (let ao = -l.meioComprimento + BANCO.assento / 2; ao < l.meioComprimento; ao += BANCO.assento) {
        if (l.escadas.some((e) => Math.abs(ao - e) < BANCO.escada + 0.2) || rnd() > BANCO.lotacao) continue;
        lugares.push({
          ...noLance(l, ao + (rnd() - 0.5) * 0.14, (f + 0.45) * BANCO.fundo),
          y: (f + 1) * BANCO.degrau,
          giro: l.giro + (rnd() - 0.5) * 0.5,
        });
      }
    }
  }
  return { lances, lugares };
}
