import { Capacitor } from '@capacitor/core';

/**
 * No navegador do celular, entrar numa partida DEITA a tela e tira a barra de
 * endereco: a quadra e' larga, e o celular chega em pe'.
 *
 * So' o Android deixa (tela cheia e `orientation.lock`). Onde nao da' — iPhone, ou
 * a pagina aberta dentro de outro app — a promessa falha calada e vale a tela em
 * pe', que tambem funciona (ver `core/lente.ts`). O app instalado ja' nasce deitado.
 *
 * Chamar DENTRO do gesto (o toque no JOGAR): fora dele o navegador recusa.
 */
export function deitarATela(): void {
  if (saiuPorConta || document.fullscreenElement || !document.fullscreenEnabled) return;
  if (!matchMedia('(pointer: coarse)').matches || Capacitor.isNativePlatform()) return;
  document.removeEventListener('fullscreenchange', anotarASaida);
  document.addEventListener('fullscreenchange', anotarASaida);
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as TelaQueTrava).lock?.('landscape'))
    .catch(() => {});
}

/** O `lib.dom` tirou o `lock`: so' o Chrome no Android tem. */
type TelaQueTrava = ScreenOrientation & { lock?: (como: 'landscape') => Promise<void> };

/** Quem saiu da tela cheia sozinho nao e' puxado de volta na partida seguinte. */
let saiuPorConta = false;

function anotarASaida(): void {
  if (!document.fullscreenElement) saiuPorConta = true;
}
