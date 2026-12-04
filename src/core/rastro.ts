/**
 * O caminho da bola desde o ultimo toque. Logica pura, com teste.
 *
 * Um anel de tamanho fixo, alocado uma vez: a gravacao roda todo quadro, e a
 * regra do projeto e' nada de alocar no laco.
 */
export class GravadorDoLance {
  private readonly xs: Float32Array;
  private readonly ys: Float32Array;
  private readonly zs: Float32Array;
  private n = 0;
  /** Onde entra a proxima amostra. */
  private cabeca = 0;

  constructor(readonly capacidade: number) {
    this.xs = new Float32Array(capacidade);
    this.ys = new Float32Array(capacidade);
    this.zs = new Float32Array(capacidade);
  }

  get tamanho(): number { return this.n; }

  /** Novo lance: o caminho comeca de novo (alguem tocou na bola). */
  zerar(): void {
    this.n = 0;
    this.cabeca = 0;
  }

  gravar(x: number, y: number, z: number): void {
    this.xs[this.cabeca] = x;
    this.ys[this.cabeca] = y;
    this.zs[this.cabeca] = z;
    this.cabeca = (this.cabeca + 1) % this.capacidade;
    if (this.n < this.capacidade) this.n++;
  }

  /**
   * `k` pontos igualmente espacados, do mais antigo ao mais novo, em `out`
   * (x, y, z seguidos). Devolve quantos escreveu. O primeiro e o ultimo sempre
   * entram: o rastro tem que comecar no toque e acabar onde a bola caiu.
   */
  amostrar(k: number, out: Float32Array): number {
    const quantos = Math.min(k, this.n, Math.floor(out.length / 3));
    if (quantos === 0) return 0;
    const inicio = (this.cabeca - this.n + this.capacidade) % this.capacidade;
    for (let i = 0; i < quantos; i++) {
      const t = quantos === 1 ? this.n - 1 : Math.round((i * (this.n - 1)) / (quantos - 1));
      const j = (inicio + t) % this.capacidade;
      out[i * 3] = this.xs[j]!;
      out[i * 3 + 1] = this.ys[j]!;
      out[i * 3 + 2] = this.zs[j]!;
    }
    return quantos;
  }
}
