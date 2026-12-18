import { lerMensagem, type Mensagem } from './protocolo';

export type Papel = 'anfitriao' | 'visitante';

/**
 * Um fio com o outro jogador, atraves do servidor de salas (`servidor/`).
 *
 * WebSocket, e nao WebRTC ponto a ponto: WebRTC precisaria de servidor de
 * sinalizacao do mesmo jeito, e falha atras de muita rede domestica e de
 * celular (NAT simetrico) sem um servidor TURN no meio. Pelo servidor de
 * salas sempre passa, e o atraso extra e' o da Cloudflare, que fica perto.
 */
export class Conexao {
  aoReceber: ((m: Mensagem) => void) | null = null;
  /** Caiu, fechou ou nunca abriu. Chamado uma vez so'. */
  aoFechar: ((motivo: string) => void) | null = null;
  /** Quando chegou a ultima mensagem (relogio do navegador, em segundos). */
  ultimaChegada = 0;

  private readonly ws: WebSocket;
  private fechou = false;

  constructor(servidor: string, readonly codigo: string, readonly papel: Papel) {
    this.ws = new WebSocket(`${servidor}/sala/${codigo}?papel=${papel}`);
    this.ultimaChegada = performance.now() / 1000;
    this.ws.onmessage = (e) => {
      this.ultimaChegada = performance.now() / 1000;
      if (typeof e.data !== 'string') return;
      const m = lerMensagem(e.data);
      if (m) this.aoReceber?.(m);
    };
    this.ws.onclose = () => this.encerrar('fechou');
    this.ws.onerror = () => this.encerrar('erro');
  }

  get aberta(): boolean { return this.ws.readyState === WebSocket.OPEN; }

  enviar(m: Mensagem): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(m));
  }

  fechar(): void {
    this.fechou = true;
    try { this.ws.close(); } catch { /* ja' fechado */ }
  }

  private encerrar(motivo: string): void {
    if (this.fechou) return;
    this.fechou = true;
    this.aoFechar?.(motivo);
  }
}
