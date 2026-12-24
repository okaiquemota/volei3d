import { el, reanimar } from './dom';

/** Quanto a folha leva pra virar. A mesma conta das duas animacoes do CSS. */
const VIRADA_MS = 480;

/**
 * Um cartao do placar de folhinha: duas metades paradas e duas abas que viram.
 *
 * A de cima cai mostrando o numero velho; a de baixo assenta com o novo. As
 * paradas ficam por tras: a de cima ja' com o novo, a de baixo com o velho ate'
 * a aba cobrir.
 */
export class Folha {
  readonly raiz = el('span', 'folha');
  private readonly cima = el('i', 'cima');
  private readonly baixo = el('i', 'baixo');
  private readonly abaCima = el('i', 'aba-cima');
  private readonly abaBaixo = el('i', 'aba-baixo');
  private numero = '';
  private relogio = 0;

  constructor() {
    this.raiz.append(this.cima, this.baixo, this.abaCima, this.abaBaixo);
  }

  mostrar(numero: string, virando: boolean): void {
    if (numero === this.numero) return;
    const antes = this.numero;
    this.numero = numero;
    // Uma virada ainda no ar termina agora: senao ela assentaria por cima desta.
    this.assentar();
    if (!virando) return;

    this.baixo.dataset.n = antes;
    this.abaCima.dataset.n = antes;
    reanimar(this.raiz, 'virando');
    this.relogio = window.setTimeout(() => this.assentar(), VIRADA_MS);
  }

  private assentar(): void {
    clearTimeout(this.relogio);
    this.raiz.classList.remove('virando');
    for (const parte of [this.cima, this.baixo, this.abaCima, this.abaBaixo]) parte.dataset.n = this.numero;
  }
}

/** Os dois cartoes de um lado: 07, e nunca 7. */
export class Pontuacao {
  private readonly dezena = new Folha();
  private readonly unidade = new Folha();

  constructor(caixa: HTMLElement) {
    caixa.append(this.dezena.raiz, this.unidade.raiz);
    this.mostrar(0, false);
  }

  mostrar(pontos: number, virando: boolean): void {
    this.dezena.mostrar(String(Math.floor(pontos / 10) % 10), virando);
    this.unidade.mostrar(String(pontos % 10), virando);
    this.dezena.raiz.classList.toggle('zero', pontos < 10);
  }
}
