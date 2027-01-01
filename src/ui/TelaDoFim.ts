import type { LinhaDoFim } from '../match/estatisticas';
import { corCss, el, elemento } from './dom';
import { Pontuacao } from './Folha';
import type { LadoDoPlacar } from './HUD';
import { desenharRetrato } from './retratos';

/** O fim de uma partida, do SEU lado da rede. Quem monta e' o `Game`. */
export interface ResultadoDoFim {
  venceu: boolean;
  /** AMISTOSO ou ONLINE. No circuito quem escreve e' a etapa. */
  rotulo: string;
  eu: LadoDoPlacar;
  ele: LadoDoPlacar;
  pontos: { voce: number; ele: number };
  linhas: LinhaDoFim[];
  /** Ha' JOGAR DE NOVO nesta tela? */
  podeRepetir: boolean;
}

export type TomDoFim = 'vitoria' | 'derrota' | 'campeao';

/** Quanto o painel leva pra chegar (ms): o placar vira depois, com ele ja' parado. */
const CHEGADA_MS = 560;

/**
 * O resultado: o calcadao visto de cima.
 *
 * O painel e' a calcada, com a borda em onda, e o que sobra a' direita e' a praia —
 * com quem acabou de jogar, porque a camera foi ate' la' (`core/festa.ts`). Por isso
 * nada aqui passa da onda: o outro lado da tela e' da pessoa.
 */
export class TelaDoFim {
  private readonly raiz = elemento('gameover');
  private readonly rotulo = elemento('go-rotulo');
  private readonly titulo = elemento('go-titulo');
  private readonly placar = elemento('go-placar');
  private readonly numeros = elemento('go-numeros');
  private readonly extra = elemento('go-extra');
  private relogio = 0;

  mostrar(r: ResultadoDoFim, tom: TomDoFim, rotulo: string, titulo: string, extras: HTMLElement[]): void {
    this.raiz.classList.toggle('derrota', tom === 'derrota');
    this.raiz.classList.toggle('campeao', tom === 'campeao');
    this.raiz.style.setProperty('--meu', corCss(r.eu.cor));
    this.raiz.style.setProperty('--dele', corCss(r.ele.cor));
    this.rotulo.textContent = rotulo;
    this.titulo.textContent = titulo;

    this.desenharPlacar(r);
    this.numeros.replaceChildren(...r.linhas.map(linhaDaTabela));
    this.extra.replaceChildren(...extras);
    this.extra.classList.toggle('hidden', extras.length === 0);
    this.raiz.classList.remove('hidden');
  }

  esconder(): void {
    clearTimeout(this.relogio);
    this.raiz.classList.add('hidden');
  }

  private desenharPlacar({ venceu, eu, ele, pontos }: ResultadoDoFim): void {
    const meu = ladoDoFim(eu, !venceu);
    const dele = ladoDoFim(ele, venceu);
    dele.raiz.classList.add('dele');
    this.placar.replaceChildren(meu.raiz, dele.raiz);

    clearTimeout(this.relogio);
    this.relogio = window.setTimeout(() => {
      meu.pontuacao.mostrar(pontos.voce, true);
      dele.pontuacao.mostrar(pontos.ele, true);
    }, CHEGADA_MS);
  }
}

function ladoDoFim(quem: LadoDoPlacar, perdeu: boolean): { raiz: HTMLElement; pontuacao: Pontuacao } {
  const raiz = el('div', perdeu ? 'fim-lado perdeu' : 'fim-lado');
  raiz.style.setProperty('--cor', corCss(quem.cor));
  const fotos = el('span', 'fim-fotos');
  for (const v of [quem.visual, quem.parceiro]) {
    if (!v) continue;
    const foto = el('span', 'fim-foto');
    foto.append(desenharRetrato(v, 'rosto'));
    fotos.append(foto);
  }
  const folhas = el('span', 'folhas');
  raiz.append(fotos, el('b', 'fim-nome', quem.nome), folhas);
  return { raiz, pontuacao: new Pontuacao(folhas) };
}

function linhaDaTabela(l: LinhaDoFim, i: number): HTMLElement {
  const linha = el('div', 'fim-linha');
  linha.style.setProperty('--i', String(i));
  linha.style.setProperty('--parte', l.parte.toFixed(3));
  linha.append(
    valor(l.meu, l.melhor === 'dele'),
    el('span', '', l.rotulo),
    valor(l.dele, l.melhor === 'meu'),
    el('i', 'fim-barra'),
  );
  return linha;
}

/** O numero grande e a unidade pequena: "89 KM/H" inteiro encostava no rotulo num celular baixo. */
function valor(texto: string, menor: boolean): HTMLElement {
  const [numero, unidade] = texto.split(' ');
  const b = el('b', menor ? 'menor' : '', numero);
  if (unidade) b.append(' ', el('small', '', unidade));
  return b;
}
