/**
 * A troca de teclas. Logica pura, com teste.
 *
 * O jogo inteiro le teclas pelo NOME PADRAO delas (`KeyE` e' tocar, `Space` e'
 * pular) — no `Human`, no `Game`, nos botoes de toque e no controle. Trocar a
 * tecla nao muda nenhum desses leitores: o `Input` TRADUZ a tecla fisica pro
 * nome padrao da acao na entrada, e o resto do jogo continua lendo `KeyE` sem
 * saber que a mao apertou `J`.
 *
 * Duas consequencias que os testes seguram:
 *
 * - **A tecla velha deixa de fazer a acao.** Trocar pular pra `J` e deixar o
 *   Espaco pulando tambem nao e' trocar, e' duplicar — e o Espaco continuaria
 *   ocupado pra qualquer outra acao.
 * - **Dar a uma acao a tecla de outra TROCA as duas.** Senao duas acoes
 *   ficariam na mesma tecla, e uma delas sem tecla nenhuma.
 */

export interface AcaoDeTecla {
  id: string;
  nome: string;
  /** A tecla padrao — e' por ela que o jogo le a acao. */
  padrao: string;
}

export const ACOES_DE_TECLA: readonly AcaoDeTecla[] = [
  { id: 'frente', nome: 'CORRER PRA FRENTE', padrao: 'KeyW' },
  { id: 'esquerda', nome: 'CORRER PRA ESQUERDA', padrao: 'KeyA' },
  { id: 'tras', nome: 'CORRER PRA TRAS', padrao: 'KeyS' },
  { id: 'direita', nome: 'CORRER PRA DIREITA', padrao: 'KeyD' },
  { id: 'pular', nome: 'PULAR', padrao: 'Space' },
  { id: 'tocar', nome: 'TOCAR · ENTRAR', padrao: 'KeyE' },
  { id: 'levantar', nome: 'LEVANTAR', padrao: 'KeyR' },
  { id: 'mergulho', nome: 'MERGULHAR', padrao: 'KeyC' },
  { id: 'forcar', nome: 'FORCAR O ATAQUE', padrao: 'KeyF' },
  { id: 'lento', nome: 'CAMERA LENTA', padrao: 'ShiftLeft' },
  { id: 'sair', nome: 'SAIR DA QUADRA', padrao: 'KeyQ' },
];

/** Acao -> tecla fisica. So' as que fogem do padrao precisam estar aqui. */
export type MapaDeTeclas = Readonly<Record<string, string>>;

/**
 * Teclas que nao podem receber acao: as que o navegador ou o proprio jogo
 * usam pra outra coisa sem troca (pausa, menu, desempenho, legenda, assistir
 * outra quadra). Dar o Esc ao pulo deixaria o jogo sem pausa.
 */
export const TECLAS_RESERVADAS: ReadonlySet<string> = new Set([
  'Escape', 'Tab', 'Enter', 'NumpadEnter', 'KeyH', 'BracketLeft', 'BracketRight',
  'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ContextMenu',
]);

export function reservada(code: string): boolean {
  return TECLAS_RESERVADAS.has(code) || /^F\d+$/.test(code);
}

/** O SHIFT da direita vale o da esquerda: a acao e' "Shift", nao "o Shift de um lado". */
function normalizar(code: string): string {
  return code === 'ShiftRight' ? 'ShiftLeft' : code;
}

/** A tecla de cada acao, no mapa (ou a padrao, se o mapa nao mexeu nela). */
export function teclaDa(mapa: MapaDeTeclas, acao: string): string {
  return mapa[acao] ?? ACOES_DE_TECLA.find((a) => a.id === acao)?.padrao ?? '';
}

/**
 * A tecla fisica `code`, vista pelo jogo. Devolve o nome PADRAO da acao que
 * ela faz; a propria tecla, se ela nao e' de acao nenhuma (setas, Esc, H...);
 * ou null, se ela era a padrao de uma acao que foi pra outra tecla.
 */
export function traduzir(code: string, mapa: MapaDeTeclas): string | null {
  const fisica = normalizar(code);
  let dePadrao = false;
  for (const a of ACOES_DE_TECLA) {
    if (normalizar(teclaDa(mapa, a.id)) === fisica) return a.padrao;
    if (a.padrao === fisica) dePadrao = true;
  }
  return dePadrao ? null : code;
}

/** Da' `code` a `acao`. Se outra acao tinha `code`, ela fica com a tecla velha. */
export function definir(mapa: MapaDeTeclas, acao: string, code: string): MapaDeTeclas {
  const novo: Record<string, string> = {};
  for (const a of ACOES_DE_TECLA) novo[a.id] = teclaDa(mapa, a.id);
  const velha = novo[acao];
  if (velha === undefined) return mapa;
  const alvo = normalizar(code);
  for (const a of ACOES_DE_TECLA) {
    if (a.id !== acao && normalizar(novo[a.id]!) === alvo) novo[a.id] = velha;
  }
  novo[acao] = code;
  // Guarda so' o que foge do padrao: o save fica curto e um padrao novo, num
  // jogo futuro, vale pra quem nunca mexeu naquela acao.
  const enxuto: Record<string, string> = {};
  for (const a of ACOES_DE_TECLA) if (novo[a.id] !== a.padrao) enxuto[a.id] = novo[a.id]!;
  return enxuto;
}

/** Um mapa lido do save: so' acoes conhecidas, tecla em texto, nada reservado. */
export function validarMapa(cru: unknown): MapaDeTeclas {
  if (!cru || typeof cru !== 'object') return {};
  let mapa: MapaDeTeclas = {};
  for (const a of ACOES_DE_TECLA) {
    const v = (cru as Record<string, unknown>)[a.id];
    if (typeof v === 'string' && v.length > 0 && !reservada(v)) mapa = definir(mapa, a.id, v);
  }
  return mapa;
}

/** O nome da tecla na tela: `KeyJ` -> `J`, `Space` -> `ESPACO`. */
export function nomeDaTecla(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `NUM ${code.slice(6)}`;
  const nomes: Record<string, string> = {
    Space: 'ESPACO', ShiftLeft: 'SHIFT', ShiftRight: 'SHIFT', ArrowUp: '↑', ArrowDown: '↓',
    ArrowLeft: '←', ArrowRight: '→', Backspace: 'APAGAR', CapsLock: 'CAPS', Comma: ',', Period: '.',
    Slash: '/', Semicolon: ';', Quote: '\'', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
    IntlBackslash: '\\', IntlRo: '/',
  };
  return nomes[code] ?? code.toUpperCase();
}
