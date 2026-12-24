import { ATAQUE } from '../config';
import { TAMANHO_DOS_NUMEROS, lerVirada } from '../match/estatisticas';
import { DESTAQUES } from '../match/jogadas';

/**
 * O protocolo do jogo online. Logica pura, com teste.
 *
 * Quem simula e' o ANFITRIAO: bola, regras, toques, tudo roda la' como numa
 * partida comum, e e' la' que se decide o ponto. O VISITANTE desenha as FOTOS
 * que o anfitriao manda e manda de volta o COMANDO do atleta dele — com duas
 * excecoes, as duas pra que quem entra nao sinta a rede em cada tecla:
 *
 * - o CORPO do visitante anda no navegador dele, na hora, e vai no comando
 *   (`c`). O anfitriao poe o atleta remoto onde o visitante disse;
 * - a BOLA e' desenhada adiantada no visitante (`previsao.ts`), onde ela vai
 *   estar quando o toque dele chegar la'.
 *
 * O primeiro desenho mandava tudo pela rede e voltava: cada tecla de quem
 * entrava levava a ida e volta inteira mais o atraso de desenho pra aparecer.
 *
 * Por que assim, e nao os dois simulando: a fisica daqui nao e' deterministica
 * (passo de tempo variavel nos atletas, sorteio na IA e no erro da batida), e
 * dois navegadores simulando a mesma bola divergiriam em segundos. Um so' dono
 * da verdade e' o unico jeito de os dois verem o mesmo ponto.
 *
 * Tudo aqui vai e volta de JSON. Nada de classe de three no fio.
 */

export const VERSAO = 3;

// ------------------------------------------------------------------ sala

/** Sem I, O, 0 e 1: codigo ditado por telefone nao pode ter letra ambigua. */
export const ALFABETO_DO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const TAMANHO_DO_CODIGO = 4;

export function gerarCodigo(sorte: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < TAMANHO_DO_CODIGO; i++) {
    s += ALFABETO_DO_CODIGO[Math.floor(sorte() * ALFABETO_DO_CODIGO.length) % ALFABETO_DO_CODIGO.length];
  }
  return s;
}

/** O codigo digitado, normalizado — ou null se nao pode ser um codigo. */
export function lerCodigo(texto: string): string | null {
  const s = texto.trim().toUpperCase().replace(/\s+/g, '');
  if (s.length !== TAMANHO_DO_CODIGO) return null;
  for (const c of s) if (!ALFABETO_DO_CODIGO.includes(c)) return null;
  return s;
}

// --------------------------------------------------------------- atletas

/** No fio vai o indice: acao nova entra no FIM. */
export const ACOES = [
  'manchete', 'levantamento', 'cortada', 'ataque', 'saque', 'largada', 'bloqueio', 'viagem', 'super',
] as const;
export type AcaoNoFio = typeof ACOES[number];
/** Como a barra foi lida no golpe. No fio vai o indice; -1 e' "nao valeu". */
export const LEITURAS = ['cedo', 'zona', 'passou'] as const;

/**
 * Um atleta, achatado num vetor de numeros (posicao fixa de cada campo).
 *
 * Vetor e nao objeto: 30 fotos por segundo, duas por foto, e o nome de cada
 * campo repetido em cada uma seria a maior parte do trafego.
 */
export const A = {
  px: 0, py: 1, pz: 2,
  vhx: 3, vhz: 4, vv: 5,
  fx: 6, fz: 7,
  chao: 8, voo: 9, levantar: 10, pouso: 11, vooAnterior: 12, deitado: 13,
  sacando: 14, toques: 15, acao: 16,
  /**
   * Quantas vezes a partida COLOCOU este atleta num lugar (saque, fim de
   * ponto: `Motor.colocarEm`). O visitante, que move o proprio corpo, so'
   * obedece a posicao da foto quando este numero muda.
   */
  colocado: 17,
  /** Como saiu o ultimo toque: e' o que o visitante escreve em cima do proprio atleta. */
  qualidade: 18, leitura: 19, velocidade: 20,
  /** O medidor da SUPER, de 0 a 1. */
  energia: 21,
} as const;
export const TAMANHO_DO_ATLETA = 22;

/** Os campos que andam continuamente (interpolam). O resto e' discreto. */
const CONTINUOS: readonly number[] = [A.px, A.py, A.pz, A.vhx, A.vhz, A.vv, A.fx, A.fz, A.levantar, A.pouso, A.deitado];

// ------------------------------------------------------------------ foto

export type LadoNoFio = 'home' | 'away';

export interface Foto {
  /** Relogio do anfitriao, em segundos. E' por ele que o visitante interpola. */
  t: number;
  /** Bola: x, y, z. */
  b: [number, number, number];
  /** Velocidade da bola: e' com ela que o visitante preve a queda (o anel branco). */
  bv: [number, number, number];
  /** A bola esta' presa na mao de alguem (saque)? */
  bp: boolean;
  home: number[];
  away: number[];
  /** Placar: casa, fora. */
  pl: [number, number];
  /** Quem saca. */
  sq: LadoNoFio;
  /** Estado da partida. */
  e: string;
  /** Segundos pra sacar (do sacador), ou null. */
  rs: number | null;
  /** O relogio do ultimo comando que chegou (`Comando.tc`), ou -1: e' a ida e volta. */
  ec: number;
  /** Contadores de som: toques na bola, quiques, bolas na rede. O visitante toca quando sobem. */
  sn: [number, number, number];
  /** Pontos pra vencer. */
  pv: number;
  /** Toques de cada lado na jogada: casa, fora. */
  tl: [number, number];
}

// --------------------------------------------------------------- comando

/**
 * O comando do visitante: o que o atleta dele quer fazer agora.
 *
 * As acoes de INSTANTE (pular, mergulhar, levantar) vao como CONTADORES, e nao
 * como "apertou agora": o anfitriao compara com o ultimo que viu. Um comando
 * perdido ou repetido nunca vira pulo a mais nem pulo a menos — o contador
 * so' sobe.
 */
export interface Comando {
  /** Direcao de corrida no MUNDO (x, z), ja' resolvida pela camera do visitante, modulo ate' 1. */
  d: [number, number];
  /** Ponto mirado no chao, no mundo (x, z), ou null (alvo padrao). */
  m: [number, number] | null;
  /** Segurando o toque (carregando)? */
  tq: boolean;
  /** Segurando o forcar? */
  fc: boolean;
  /** Contadores: pulos, mergulhos, levantamentos. */
  n: [number, number, number];
  /**
   * A barra de forca, como esta' NA TELA do visitante (fracao de
   * `tempoDeCarga`). O anfitriao usa este numero, e nao o tempo que o botao
   * ficou apertado la': a rede estica e encolhe esse tempo, e a zona tem 0,18 s.
   */
  k: number;
  /** O corpo do visitante (vetor de atleta, `A`), ou null antes de existir. */
  c: number[] | null;
  /** O `A.colocado` que o visitante ja' obedeceu. Corpo de antes de uma colocacao nao vale. */
  cc: number;
  /** O relogio do visitante ao mandar, em segundos. Volta na foto (`ec`). */
  tc: number;
}

export function comandoParado(): Comando {
  return { d: [0, 0], m: null, tq: false, fc: false, n: [0, 0, 0], k: 0, c: null, cc: -1, tc: 0 };
}

// ------------------------------------------------------------- mensagens

export type Mensagem =
  | { tipo: 'ola'; versao: number; visual: unknown; cenario?: string }
  | { tipo: 'foto'; foto: Foto }
  | { tipo: 'comando'; comando: Comando }
  | { tipo: 'ponto'; lado: LadoNoFio; motivo: string; destaque: string | null; virada: string | null }
  /** `numeros`: os da partida, casa e fora (`numerosParaFio`). Quem conta e' o anfitriao. */
  | { tipo: 'fim'; vencedor: LadoNoFio; placar: [number, number]; numeros: [number[], number[]] }
  | { tipo: 'recomecar' }
  // Do servidor:
  | { tipo: 'chegou' }
  | { tipo: 'saiu' }
  | { tipo: 'cheia' }
  | { tipo: 'semSala' };

const numero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const lado = (x: unknown): x is LadoNoFio => x === 'home' || x === 'away';
const vetor = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length === n && x.every(numero);

function fotoValida(f: unknown): f is Foto {
  if (!f || typeof f !== 'object') return false;
  const o = f as Record<string, unknown>;
  return numero(o.t) && vetor(o.b, 3) && vetor(o.bv, 3) && typeof o.bp === 'boolean'
    && vetor(o.home, TAMANHO_DO_ATLETA) && vetor(o.away, TAMANHO_DO_ATLETA)
    && vetor(o.pl, 2) && lado(o.sq) && typeof o.e === 'string'
    && (o.rs === null || numero(o.rs))
    && numero(o.ec) && vetor(o.sn, 3) && numero(o.pv) && vetor(o.tl, 2);
}

function comandoValido(c: unknown): c is Comando {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  return vetor(o.d, 2) && (o.m === null || vetor(o.m, 2))
    && typeof o.tq === 'boolean' && typeof o.fc === 'boolean' && vetor(o.n, 3)
    && numero(o.k) && (o.c === null || vetor(o.c, TAMANHO_DO_ATLETA)) && numero(o.cc) && numero(o.tc);
}

/**
 * Le uma mensagem que chegou pelo fio — ou null, se nao for uma mensagem.
 *
 * O outro lado e' outro navegador, e qualquer um pode abrir o console e mandar
 * o que quiser pela sala. Nada entra no jogo sem passar por aqui.
 */
export function lerMensagem(texto: string): Mensagem | null {
  let m: unknown;
  try { m = JSON.parse(texto); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.tipo) {
    case 'ola': {
      if (!numero(o.versao)) return null;
      const ola: Mensagem = { tipo: 'ola', versao: o.versao, visual: o.visual };
      if (typeof o.cenario === 'string') ola.cenario = o.cenario;
      return ola;
    }
    case 'foto': return fotoValida(o.foto) ? { tipo: 'foto', foto: o.foto } : null;
    case 'comando': {
      if (!comandoValido(o.comando)) return null;
      // A direcao vem de fora: modulo acima de 1 seria correr mais rapido que
      // o jogo deixa. O `Motor` normaliza, mas a regra mora aqui tambem.
      const [x, z] = o.comando.d;
      const k = Math.hypot(x, z);
      if (k > 1) o.comando.d = [x / k, z / k];
      // A barra vai de 0 ao teto; fora disso seria um golpe que o jogo nao da'.
      o.comando.k = Math.min(ATAQUE.cargaMaxima, Math.max(0, o.comando.k));
      return { tipo: 'comando', comando: o.comando };
    }
    case 'ponto': {
      if (!lado(o.lado) || typeof o.motivo !== 'string') return null;
      const destaque = (DESTAQUES as readonly unknown[]).includes(o.destaque) ? o.destaque as string : null;
      return { tipo: 'ponto', lado: o.lado, motivo: o.motivo.slice(0, 40), destaque, virada: lerVirada(o.virada) };
    }
    case 'fim': {
      // O placar vai junto: a ultima foto pode ter saido antes do ponto final.
      if (!lado(o.vencedor) || !vetor(o.placar, 2) || !Array.isArray(o.numeros)) return null;
      const [casa, fora] = o.numeros as unknown[];
      if (!vetor(casa, TAMANHO_DOS_NUMEROS) || !vetor(fora, TAMANHO_DOS_NUMEROS)) return null;
      return { tipo: 'fim', vencedor: o.vencedor, placar: [o.placar[0]!, o.placar[1]!], numeros: [casa, fora] };
    }
    case 'recomecar': case 'chegou': case 'saiu': case 'cheia': case 'semSala': return { tipo: o.tipo };
    default: return null;
  }
}

// --------------------------------------------------------- interpolacao

/**
 * As fotos que chegaram, e a imagem de um instante entre duas delas.
 *
 * O visitante desenha um pouco no PASSADO (`atraso`): sempre ha' uma foto
 * antes e uma depois do instante desenhado, e o movimento sai liso mesmo com
 * a rede entregando as fotos em rajadas.
 */
export class BufferDeFotos {
  private fotos: Foto[] = [];

  constructor(private readonly capacidade = 16) {}

  get ultima(): Foto | null { return this.fotos[this.fotos.length - 1] ?? null; }

  inserir(f: Foto): void {
    // Foto mais velha que a ultima (a rede trocou a ordem): descarta.
    const u = this.ultima;
    if (u && f.t <= u.t) return;
    this.fotos.push(f);
    if (this.fotos.length > this.capacidade) this.fotos.shift();
  }

  zerar(): void { this.fotos = []; }

  /**
   * A foto do instante `t` (relogio do anfitriao), interpolada. Antes da
   * primeira, a primeira; depois da ultima, a ultima (sem extrapolar: uma bola
   * inventada atravessando a rede e voltando seria pior que uma bola parada).
   */
  amostrar(t: number): Foto | null {
    const f = this.fotos;
    if (f.length === 0) return null;
    if (t <= f[0]!.t) return f[0]!;
    for (let i = 1; i < f.length; i++) {
      const b = f[i]!;
      if (b.t >= t) {
        const a = f[i - 1]!;
        const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
        return interpolar(a, b, k);
      }
    }
    return f[f.length - 1]!;
  }
}

function interpolarAtleta(a: number[], b: number[], k: number): number[] {
  // O discreto vem da foto mais perto do instante.
  const out = (k < 0.5 ? a : b).slice();
  for (const i of CONTINUOS) out[i] = a[i]! + (b[i]! - a[i]!) * k;
  return out;
}

/**
 * Entre duas fotos. A bola presa salta (ela foi pra mao do sacador: interpolar
 * a viagem de onde caiu ate' a mao dele desenharia uma bola voando sozinha).
 */
export function interpolar(a: Foto, b: Foto, k: number): Foto {
  const saltou = a.bp !== b.bp;
  const lerp = (x: number, y: number): number => (saltou ? (k < 0.5 ? x : y) : x + (y - x) * k);
  const base = k < 0.5 ? a : b;
  return {
    ...base,
    t: a.t + (b.t - a.t) * k,
    b: [lerp(a.b[0], b.b[0]), lerp(a.b[1], b.b[1]), lerp(a.b[2], b.b[2])],
    bv: [lerp(a.bv[0], b.bv[0]), lerp(a.bv[1], b.bv[1]), lerp(a.bv[2], b.bv[2])],
    home: interpolarAtleta(a.home, b.home, k),
    away: interpolarAtleta(a.away, b.away, k),
  };
}
