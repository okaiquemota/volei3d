/**
 * Um elemento com classe e texto.
 *
 * Sempre `textContent`, e nunca `innerHTML` com texto interpolado. Os nomes sao
 * nossos hoje; o dia em que vierem de um save editado a mao, uma string com `<`
 * dentro nao pode virar HTML.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, classe = '', texto = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

/** Pega um elemento por id, ou explode. Erro cedo e claro vale mais que null. */
export function elemento<T extends Element = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`elemento #${id} nao encontrado`);
  return e as unknown as T;
}

/**
 * Religa uma animacao de CSS que ja' tocou.
 *
 * Tirar e por a classe no mesmo quadro nao faz nada: o navegador junta as duas
 * mudancas e nada recomeca. Ler `offsetWidth` no meio forca ele a aplicar a
 * primeira, e a segunda vira uma animacao nova.
 */
export function reanimar(e: HTMLElement, classe: string): void {
  e.classList.remove(classe);
  void e.offsetWidth;
  e.classList.add(classe);
}

/**
 * Quem joga pediu menos movimento ao sistema?
 *
 * O CSS resolve o dele sozinho (`style.css`). Isto e' pra quem o CSS nao alcanca:
 * a camera, que voa do menu pra quadra e do lance pra quem ganhou.
 */
export function poucoMovimento(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Cor de numero (0xRRGGBB) pra CSS. */
export function corCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/** Luminancia relativa de uma cor (0xRRGGBB), de 0 a 1. A conta e' a da WCAG. */
function luminancia(hex: number): number {
  const canal = (v: number): number => {
    const c = (v & 0xff) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(hex >> 16) + 0.7152 * canal(hex >> 8) + 0.0722 * canal(hex);
}

/** Contraste entre duas cores, de 1 (iguais) a 21 (preto no branco). */
export function contraste(a: number, b: number): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (claro + 0.05) / (escuro + 0.05);
}

export const TINTA_ESCURA = 0x10131f;
export const TINTA_CLARA = 0xffffff;

/**
 * Que tinta se le' em cima desta cor: a branca ou a escura.
 *
 * A cor da placa e' a da CAMISA do adversario, e no elenco ha' camisa branca,
 * amarela e limao. A branca leva vantagem de proposito: e' a do seu lado e a
 * da maioria, e so' cede quando le' mal de verdade.
 */
export function tintaSobre(fundo: number): number {
  return contraste(fundo, TINTA_CLARA) >= 2.9 ? TINTA_CLARA : TINTA_ESCURA;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Um icone da folha de simbolos do index.html (`#i-<nome>`).
 *
 * Referencia, e nao copia: o desenho mora num lugar so', e o traco em
 * `currentColor` faz o icone mudar de cor junto com o texto no foco.
 */
export function icone(nome: string, classe = ''): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  if (classe) svg.setAttribute('class', classe);
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${nome}`);
  svg.append(use);
  return svg;
}

/** Um paralelogramo de estado. `tom` pinta: branco (padrao), escuro ou ouro. */
export function chip(texto: string, tom: '' | 'escuro' | 'ouro' = '', comIcone = ''): HTMLElement {
  const c = el('span', tom ? `chip ${tom}` : 'chip');
  if (comIcone) c.append(icone(comIcone));
  c.append(texto);
  return c;
}
