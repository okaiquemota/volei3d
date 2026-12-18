import { ONLINE } from '../config';

/**
 * O relogio do anfitriao, visto do visitante. Logica pura, com teste.
 *
 * Tres perguntas, e as tres saem de duas medidas:
 *
 * - DESVIO: o relogio de la' menos o daqui, como chega nas fotos. Cada foto
 *   diz "t de la'" e chega num "agora daqui"; a diferenca e' o desvio MENOS o
 *   tempo de viagem. A foto que chegou mais depressa e' a que diz a verdade,
 *   entao ele sobe rapido e desce devagar — uma foto atrasada pela rede nao
 *   pode puxar o desenho pra tras.
 * - ATRASO: quanto atras da foto mais nova se desenha o atleta do outro. Um
 *   intervalo entre fotos mais o quanto elas vem chegando atrasadas
 *   (`variacao`). Fixo, ele era o maior pedaco do atraso que quem entra sentia.
 * - IDA E VOLTA: o visitante manda o proprio relogio no comando (`tc`) e a foto
 *   devolve o ultimo que chegou la' (`ec`). Com ela se sabe a que hora DE LA'
 *   um toque dado agora vai chegar — e e' ali que a bola e' desenhada.
 */
export class RelogioDoAnfitriao {
  private desvio: number | null = null;
  private variacao = 0;
  private idaEVolta: number | null = null;

  get pronto(): boolean { return this.desvio !== null; }

  /** Chegou uma foto tirada em `t` (relogio de la') no instante `agora` (daqui). */
  aoReceberFoto(t: number, agora: number): void {
    const amostra = t - agora;
    if (this.desvio === null || Math.abs(amostra - this.desvio) > 1) {
      this.desvio = amostra;
      this.variacao = 0;
      return;
    }
    this.desvio += (amostra - this.desvio) * (amostra > this.desvio ? 0.3 : 0.02);
    // O quanto ESTA foto chegou depois da mais rapida. A variacao guarda o pior
    // recente e esquece devagar (14% por segundo a 30 fotos).
    const atrasada = Math.max(0, this.desvio - amostra);
    this.variacao = Math.max(atrasada, this.variacao * 0.995);
  }

  /** A foto devolveu o relogio de um comando nosso (`tc`), lido agora. */
  aoReceberEco(tc: number, agora: number): void {
    const amostra = agora - tc;
    if (!(amostra >= 0) || amostra > 5) return;
    // Desce na hora (a volta mais rapida e' a que nao esperou fila nenhuma) e
    // sobe devagar: a amostra inclui a espera pela proxima foto, que nao e' rede.
    if (this.idaEVolta === null || amostra < this.idaEVolta) this.idaEVolta = amostra;
    else this.idaEVolta += (amostra - this.idaEVolta) * 0.05;
  }

  /** Atraso de desenho do atleta do outro, em segundos. */
  get atraso(): number {
    const conta = 1 / ONLINE.fotosPorSegundo + this.variacao + 0.01;
    return Math.min(ONLINE.atrasoMaximo, Math.max(ONLINE.atrasoMinimo, conta));
  }

  /** Ida e volta medida, em segundos (0 antes da primeira medida). */
  get rtt(): number { return this.idaEVolta ?? 0; }

  /** O instante (relogio de la') em que se desenha o atleta do outro. */
  instanteDoDesenho(agora: number): number {
    return agora + (this.desvio ?? 0) - this.atraso;
  }

  /**
   * O instante (relogio de la') em que um comando mandado AGORA chega la'.
   *
   * O desvio ja' desconta a viagem de la' pra ca'; somar a ida e volta inteira
   * poe de volta essa viagem e soma a de ca' pra la'.
   */
  instanteDaChegada(agora: number): number {
    return agora + (this.desvio ?? 0) + this.rtt;
  }
}
