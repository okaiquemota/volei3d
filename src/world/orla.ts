import { ORLA } from '../config';
import { LIMITE_DA_PRAIA } from './praia';

/**
 * ONDE cada coisa da orla fica. Logica pura: nada de three aqui.
 *
 * A orla e' so' desenho — sem colisor, como o estadio — e a falha dela e'
 * silenciosa: um coqueiro plantado dentro da area de passeio nao empurra
 * ninguem, ele e' atravessado; um guarda-sol na areia molhada fica com o pe'
 * dentro da onda. Nada quebra, e a praia passa a parecer mal montada. Por isso
 * o plano mora aqui, separado da geometria, e o teste confere as duas regras.
 */

export type TipoDePeca = 'coqueiro' | 'guardaSol' | 'barraca' | 'morro' | 'ilha';

export interface Peca {
  tipo: TipoDePeca;
  x: number;
  z: number;
  /** Radianos em torno de Y. */
  giro: number;
  /** 1 e' o tamanho de referencia de cada tipo. */
  escala: number;
  /** Um numero em [0, 1) pra escolher cor, curva, inclinacao. */
  variante: number;
}

/**
 * As duas ondulacoes da linha da praia: frequencia (1/m), peso e fase.
 *
 * Moram numa tabela porque a MESMA conta roda em dois lugares — aqui, pra
 * plantar o guarda-sol fora da agua, e no shader do mar, pra desenhar a agua.
 * Escritas duas vezes, um ajuste numa e nao na outra deixa o guarda-sol com o
 * pe' molhado, e nenhum dos dois lados avisa.
 */
const ONDULACOES = [
  { freq: 0.045, peso: 1, fase: 0 },
  { freq: 0.017, peso: 0.6, fase: 1.7 },
] as const;
const SOMA_DOS_PESOS = ONDULACOES.reduce((s, o) => s + o.peso, 0);

/** A linha da agua (z do mundo) em cada x, na maré media. */
export function linhaDaAgua(x: number): number {
  let soma = 0;
  for (const o of ONDULACOES) soma += o.peso * Math.sin(x * o.freq + o.fase);
  return ORLA.linhaDaAgua + (ORLA.sinuosidade * soma) / SOMA_DOS_PESOS;
}

/** A mesma conta de `linhaDaAgua`, em GLSL, gerada da mesma tabela. */
export function linhaDaAguaGlsl(): string {
  const f = (n: number): string => n.toFixed(4);
  const termos = ONDULACOES.map((o) => `${f(o.peso)} * sin(x * ${f(o.freq)} + ${f(o.fase)})`).join(' + ');
  return `float linhaDaAgua(float x) { return ${f(ORLA.linhaDaAgua)} + ${f(ORLA.sinuosidade / SOMA_DOS_PESOS)} * (${termos}); }`;
}

/**
 * Onde a areia SECA acaba em cada x: dali pra frente a onda alcanca.
 * Tudo que tem pe' no chao fica antes disto.
 */
export function fimDaAreiaSeca(x: number): number {
  return linhaDaAgua(x) - ORLA.vaiEVem - ORLA.faixaMolhada;
}

/**
 * A caixa onde se anda, com folga. Nada com pe' no chao entra nela.
 *
 * A folga e' pela COPA, nao pelo tronco: um guarda-sol tem 1,3 m de raio, e um
 * coqueiro torto chega a 2 m do pe'. Ficar fora da caixa pelo pe' e dentro
 * dela pela copa seria passar por baixo de uma folha que nao existe pra fisica.
 */
export const FOLGA_DO_PASSEIO = 2.5;

export function dentroDoPasseio(x: number, z: number, folga = FOLGA_DO_PASSEIO): boolean {
  return Math.abs(x) < LIMITE_DA_PRAIA.x + folga && Math.abs(z) < LIMITE_DA_PRAIA.z + folga;
}

function sorteio(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

/** Um monte: `dureza` 0 e' colina de mato, 1 e' pedra de granito, em pe' que nem uma rolha. */
export interface Monte { x: number; z: number; raio: number; altura: number; dureza: number }

/**
 * A serra que fecha a praia dos lados.
 *
 * A camera de jogo so' ve' 2,5 graus acima do horizonte: na frente dela, monte
 * alto apareceria cortado pelo alto da tela. Entao eles comecam baixinhos perto
 * do meio e crescem pra ponta da praia, fora do quadro de jogo — e' no menu, e
 * passeando, que os dois irmaos de pedra aparecem inteiros.
 */
export const SERRA: readonly Monte[] = [
  { x: -128, z: 262, raio: 44, altura: 11, dureza: 0.1 },
  { x: -176, z: 236, raio: 46, altura: 22, dureza: 0.3 },
  { x: -214, z: 196, raio: 40, altura: 40, dureza: 0.4 },
  { x: -246, z: 140, raio: 42, altura: 86, dureza: 1 },
  { x: -226, z: 100, raio: 30, altura: 58, dureza: 0.95 },
  { x: -252, z: 60, raio: 52, altura: 34, dureza: 0.2 },
  { x: -262, z: -20, raio: 58, altura: 46, dureza: 0.35 },
  { x: -240, z: -96, raio: 60, altura: 38, dureza: 0.15 },
  { x: 172, z: 244, raio: 40, altura: 10, dureza: 0.1 },
  { x: 228, z: 190, raio: 46, altura: 24, dureza: 0.5 },
  { x: 262, z: 120, raio: 50, altura: 34, dureza: 0.25 },
  { x: 268, z: 30, raio: 54, altura: 44, dureza: 0.7 },
  { x: 250, z: -70, raio: 60, altura: 40, dureza: 0.2 },
];

/** Os veleiros ao largo. `x` e' o meio do vai e vem de cada um. */
export const VELEIROS: ReadonlyArray<{ x: number; z: number; giro: number; vela: number }> = [
  { x: 46, z: 104, giro: 0.35, vela: 0 },
  { x: 8, z: 142, giro: -0.2, vela: 1 },
  { x: -30, z: 92, giro: 0.15, vela: 2 },
  { x: 92, z: 168, giro: -0.4, vela: 1 },
];

/**
 * O plano da orla inteira. Mesma semente, mesma praia — sempre.
 *
 * Coqueiros espalhados por toda volta (mais do lado de terra, que e' o que a
 * camera de quem joga do outro lado ve'), guarda-sois na faixa seca perto da
 * agua, barracas do lado de terra, e uma serra de morros + uma ilha la' longe,
 * onde a nevoa ja' comeu quase tudo e sobra a silhueta.
 */
export function planejarOrla(semente: number = ORLA.semente): Peca[] {
  const rnd = sorteio(semente);
  const pecas: Peca[] = [];
  const entre = (a: number, b: number): number => a + (b - a) * rnd();

  const longeDosOutros = (x: number, z: number, minimo: number): boolean =>
    pecas.every((p) => p.tipo === 'morro' || p.tipo === 'ilha' || Math.hypot(p.x - x, p.z - z) >= minimo);

  const plantar = (tipo: TipoDePeca, quantos: number, minimo: number, lugar: () => [number, number] | null): void => {
    let postos = 0;
    // Tentativas com teto: um plano que nao cabe devolve menos pecas, nunca trava.
    for (let tentativa = 0; postos < quantos && tentativa < quantos * 60; tentativa++) {
      const ponto = lugar();
      if (!ponto) continue;
      const [x, z] = ponto;
      if (dentroDoPasseio(x, z)) continue;
      if (z > fimDaAreiaSeca(x) - 1) continue;
      if (!longeDosOutros(x, z, minimo)) continue;
      pecas.push({ tipo, x, z, giro: entre(0, Math.PI * 2), escala: entre(0.85, 1.2), variante: rnd() });
      postos++;
    }
  };

  // Barracas primeiro: sao as maiores, e e' mais facil o coqueiro desviar delas.
  plantar('barraca', ORLA.barracas, 12, () => [entre(-55, 55), entre(-36, -28)]);

  /**
   * Guarda-sois na faixa seca entre o passeio e a areia molhada.
   * E' a faixa que a camera de jogo enxerga, atras do adversario.
   */
  plantar('guardaSol', ORLA.guardaSois, 5, () => {
    const x = entre(-70, 70);
    return [x, entre(LIMITE_DA_PRAIA.z + FOLGA_DO_PASSEIO, fimDaAreiaSeca(x) - 1)];
  });

  /**
   * Coqueiros: dois tercos do lado de terra e nas laterais, um terco
   * espalhado onde couber. Raio ate' ~90 m — alem disso a nevoa apaga.
   */
  plantar('coqueiro', ORLA.coqueiros, 4, () => {
    const lado = rnd();
    if (lado < 0.45) return [entre(-90, 90), entre(-75, -26)];
    if (lado < 0.8) {
      const x = (rnd() < 0.5 ? -1 : 1) * entre(LIMITE_DA_PRAIA.x + 4, 85);
      return [x, entre(-60, fimDaAreiaSeca(x) - 1)];
    }
    const x = entre(-85, 85);
    return [x, entre(-26, fimDaAreiaSeca(x) - 1)];
  });

  /**
   * A serra do lado de terra. Fica onde a nevoa ja' passou de dois tercos:
   * perto, morro verde chapado e' cenario de papelao; longe, e' distancia.
   */
  for (let x = -190; x <= 190; x += entre(32, 48)) {
    pecas.push({ tipo: 'morro', x: x + entre(-8, 8), z: entre(-128, -104), giro: entre(0, Math.PI * 2), escala: entre(0.7, 1.35), variante: rnd() });
  }

  // E uma ilha no mar, pra agua ter onde acabar.
  pecas.push({ tipo: 'ilha', x: -84, z: 196, giro: 0.6, escala: 1, variante: rnd() });

  return pecas;
}
