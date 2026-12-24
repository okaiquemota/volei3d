import * as THREE from 'three';
import { AMBIENTES, HORA } from '../config';

/**
 * Que horas sao na praia: mistura as receitas de `AMBIENTES`.
 *
 * Sem nada de render (so' `Color` e `Vector3`, que sao conta): quem aplica no
 * mundo e' o `Game`. Aqui mora o que da' pra errar calado — a luz do sol
 * virando refletor no meio do caminho, a noite chegando depois do set acabar.
 */

export type NomeDeAmbiente = keyof typeof AMBIENTES;
export type CorDoAmbiente = keyof typeof AMBIENTES.dia.cores;
export type ValorDoAmbiente = keyof typeof AMBIENTES.dia.valores;

export interface Ambiente {
  cores: Record<CorDoAmbiente, THREE.Color>;
  valores: Record<ValorDoAmbiente, number>;
}

/** A ordem em que as horas passam. O numero de uma hora e' a posicao dela aqui. */
export const HORAS = ['dia', 'tarde', 'crepusculo', 'noite'] as const;
export type Hora = (typeof HORAS)[number];

const CORES = Object.keys(AMBIENTES.dia.cores) as CorDoAmbiente[];
const VALORES = Object.keys(AMBIENTES.dia.valores) as ValorDoAmbiente[];

export function novoAmbiente(): Ambiente {
  return {
    cores: Object.fromEntries(CORES.map((c) => [c, new THREE.Color()])) as Ambiente['cores'],
    valores: Object.fromEntries(VALORES.map((v) => [v, 0])) as Ambiente['valores'],
  };
}

const _cor = new THREE.Color();

/** Uma receita inteira, sem mistura. */
export function lerReceita(nome: NomeDeAmbiente, saida: Ambiente): Ambiente {
  const r = AMBIENTES[nome];
  for (const c of CORES) saida.cores[c].setHex(r.cores[c]);
  for (const v of VALORES) saida.valores[v] = r.valores[v];
  return saida;
}

/** Quem ilumina a noite nao e' o sol: e' o refletor. As outras tres horas sao do sol. */
const deRefletor = (h: Hora): boolean => h === 'noite';

/**
 * A hora `t`: 0 e' dia, 1 e' tarde, 2 o crepusculo, 3 a noite, e os quebrados
 * sao o meio do caminho.
 *
 * Tudo mistura reto, menos a LUZ entre o crepusculo e a noite. Ali quem
 * ilumina TROCA — o sol apaga e o refletor acende, de outro lado da quadra — e
 * misturar os angulos faria as sombras darem meia volta na areia. O sol morre
 * ate' a metade, a direcao pula com a luz em zero, e o refletor sobe dali.
 */
export function ambienteNaHora(t: number, saida: Ambiente): Ambiente {
  const x = THREE.MathUtils.clamp(t, 0, HORAS.length - 1);
  const i = Math.min(Math.floor(x), HORAS.length - 2);
  const u = x - i;
  const a = HORAS[i]!;
  const b = HORAS[i + 1]!;
  lerReceita(a, saida);
  if (u === 0) return saida;

  const rb = AMBIENTES[b];
  for (const c of CORES) saida.cores[c].lerp(_cor.setHex(rb.cores[c]), u);
  for (const v of VALORES) saida.valores[v] += (rb.valores[v] - saida.valores[v]) * u;

  if (deRefletor(a) !== deRefletor(b)) {
    const fonte = AMBIENTES[u < 0.5 ? a : b];
    saida.valores.luzAzimute = fonte.valores.luzAzimute;
    saida.valores.luzAltura = fonte.valores.luzAltura;
    saida.valores.forcaDaLuz = fonte.valores.forcaDaLuz * Math.abs(2 * u - 1);
    saida.cores.luz.setHex(fonte.cores.luz);
    // O sol se poe e a lua sobe, tambem sem atravessar o ceu de um pro outro.
    saida.valores.astroAzimute = fonte.valores.astroAzimute;
    saida.valores.astroAltura = u < 0.5
      ? AMBIENTES[a].valores.astroAltura - 12 * u
      : AMBIENTES[b].valores.astroAltura - 14 * (1 - u);
    saida.cores.astro.setHex(fonte.cores.astro);
  }
  return saida;
}

/**
 * A direcao (unitaria) pra onde esta' algo no ceu, do azimute e da altura em
 * graus. O azimute 0 e' +Z, pra onde a camera de jogo olha; positivo vai pra
 * direita da TELA, que olhando pra +Z e' o -X (ver "Movimento e' relativo a'
 * camera" no CLAUDE.md).
 */
export function direcaoNoCeu(azimute: number, altura: number, saida: THREE.Vector3): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(azimute);
  const h = THREE.MathUtils.degToRad(altura);
  return saida.set(-Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
}

/**
 * Que horas sao, com o set neste ponto: comeca na tarde e termina na noite.
 *
 * Mede pelos pontos JOGADOS, e nao pelo placar de quem lidera: um 15 a 3
 * tambem escurece, so' que mais tarde no placar.
 */
export function horaDoPlacar(home: number, away: number, alvo: number): number {
  const jogado = Math.max(home + away, Math.max(home, away) * 1.5) / (alvo * 1.8);
  return 1 + 2 * THREE.MathUtils.clamp(jogado / HORA.noiteEm, 0, 1);
}

/** Anda a hora na direcao do alvo, sem passar dele nem do passo por segundo. */
export function andarAHora(agora: number, alvo: number, dt: number): number {
  const d = THREE.MathUtils.clamp(alvo - agora, -HORA.passo * dt, HORA.passo * dt);
  return agora + d;
}

/** Uma caixa do mundo: o que tem que ter sombra. */
export interface CaixaDeSombra {
  centro: THREE.Vector3;
  meia: THREE.Vector3;
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _canto = new THREE.Vector3();

/**
 * O menor retangulo da camera de sombra que cobre a caixa, com a luz vindo de
 * `paraALuz` a `distancia` metros do centro dela.
 *
 * O mapa de sombra tem um numero fixo de pixels: cada metro de areia vazia que
 * ele cobre e' nitidez que falta na sombra do atleta. A camera fica com o "pra
 * cima" no +Z do mundo, que e' o comprimento da quadra: assim a fila de quadras
 * (no X) deita no lado do mapa, em vez de cruzar ele na diagonal.
 */
export function caberNaSombra(paraALuz: THREE.Vector3, caixa: CaixaDeSombra, distancia: number): {
  left: number; right: number; bottom: number; top: number; near: number; far: number;
} {
  // A mesma base do `lookAt` do three: X = cima x Z, Y = Z x X.
  _x.set(-paraALuz.y, paraALuz.x, 0).normalize();
  _y.crossVectors(paraALuz, _x);
  const r = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity, near: 1, far: 0 };
  for (let i = 0; i < 8; i++) {
    _canto.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(caixa.meia);
    r.left = Math.min(r.left, _canto.dot(_x));
    r.right = Math.max(r.right, _canto.dot(_x));
    r.bottom = Math.min(r.bottom, _canto.dot(_y));
    r.top = Math.max(r.top, _canto.dot(_y));
    r.far = Math.max(r.far, distancia - _canto.dot(paraALuz) + 2);
  }
  return r;
}
