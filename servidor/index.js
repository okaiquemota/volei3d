/**
 * O servidor de salas do volei3d: um Worker da Cloudflare com um Durable
 * Object por sala.
 *
 * Ele NAO joga. Quem simula a partida e' o navegador do anfitriao (ver
 * `src/online/protocolo.ts`); aqui so' se junta os dois da mesma sala e se
 * repassa o que um manda pro outro. Por isso o arquivo e' curto, e deve
 * continuar curto: regra de jogo aqui seria uma segunda verdade.
 *
 * Uma sala tem no maximo um ANFITRIAO e um VISITANTE. Os avisos que o servidor
 * manda (`chegou`, `saiu`, `cheia`, `semSala`) sao mensagens do mesmo
 * protocolo do jogo.
 *
 * Usa a API de hibernacao (`acceptWebSocket`): uma sala parada nao fica
 * cobrando tempo de processamento enquanto os dois estao no menu.
 */

/** Quem pode abrir uma sala: o jogo publicado, o app Android e o servidor de desenvolvimento. */
const ORIGENS = [
  'https://okaiquemota.github.io',
  'https://localhost', // app Android (Capacitor)
  'http://localhost',
];

/** O mesmo alfabeto de `lerCodigo` no jogo: 4 letras, sem I nem O. */
const CODIGO = /^[A-HJ-NP-Z]{4}$/;

/** Maior mensagem aceita. Uma foto do jogo tem uns 600 bytes; isto e' folga. */
const MAIOR_MENSAGEM = 8 * 1024;

function origemPermitida(origem) {
  if (!origem) return false;
  return ORIGENS.some((o) => origem === o || origem.startsWith(o + ':'));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/saude') return new Response('ok');

    const m = url.pathname.match(/^\/sala\/([A-Z]{4})$/);
    if (!m || !CODIGO.test(m[1])) return new Response('sala?', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
    if (!origemPermitida(req.headers.get('Origin'))) return new Response('origem', { status: 403 });

    const sala = env.SALAS.get(env.SALAS.idFromName(m[1]));
    return sala.fetch(req);
  },
};

export class Sala {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(req) {
    const papel = new URL(req.url).searchParams.get('papel');
    if (papel !== 'anfitriao' && papel !== 'visitante') return new Response('papel?', { status: 400 });

    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor, [papel]);

    const outro = papel === 'anfitriao' ? 'visitante' : 'anfitriao';
    const mesmos = this.ctx.getWebSockets(papel).filter((w) => w !== servidor);
    const outros = this.ctx.getWebSockets(outro);

    // O navegador nao le o status de um upgrade recusado: a recusa vai como
    // mensagem, e a conexao fecha logo em seguida.
    if (mesmos.length > 0) {
      servidor.send(JSON.stringify({ tipo: 'cheia' }));
      servidor.close(4000, 'cheia');
    } else if (papel === 'visitante' && outros.length === 0) {
      servidor.send(JSON.stringify({ tipo: 'semSala' }));
      servidor.close(4004, 'sem sala');
    } else if (outros.length > 0) {
      // Os dois estao aqui: cada um fica sabendo do outro.
      servidor.send(JSON.stringify({ tipo: 'chegou' }));
      for (const w of outros) w.send(JSON.stringify({ tipo: 'chegou' }));
    }

    return new Response(null, { status: 101, webSocket: cliente });
  }

  webSocketMessage(ws, mensagem) {
    if (typeof mensagem !== 'string' || mensagem.length > MAIOR_MENSAGEM) return;
    const [papel] = this.ctx.getTags(ws);
    const outro = papel === 'anfitriao' ? 'visitante' : 'anfitriao';
    for (const w of this.ctx.getWebSockets(outro)) {
      try { w.send(mensagem); } catch { /* o outro caiu: o close dele avisa */ }
    }
  }

  webSocketClose(ws) {
    this.avisarSaida(ws);
  }

  webSocketError(ws) {
    this.avisarSaida(ws);
  }

  avisarSaida(ws) {
    const [papel] = this.ctx.getTags(ws);
    const outro = papel === 'anfitriao' ? 'visitante' : 'anfitriao';
    for (const w of this.ctx.getWebSockets(outro)) {
      try { w.send(JSON.stringify({ tipo: 'saiu' })); } catch { /* ja' foi */ }
    }
  }
}
