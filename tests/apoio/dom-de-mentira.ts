/**
 * Um `document` que so' serve pra criar canvas, pros testes que montam uma
 * `Arena` inteira no Node: a quadra pinta a rede e as linhas em textura ao
 * nascer. As texturas nascem, ninguem desenha nelas.
 *
 * Importe ANTES de `Arena`.
 */
const contexto = (): unknown => {
  const guardado: Record<string | symbol, unknown> = {};
  return new Proxy(guardado, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === 'string' && /^create\w+Gradient$/.test(k)) return () => ({ addColorStop() {} });
      if (k === 'createPattern') return () => ({});
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData' || k === 'createImageData') {
        return (...a: number[]) => {
          const [w, h] = a.slice(-2) as [number, number];
          return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h };
        };
      }
      return () => undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};

(globalThis as unknown as { document: unknown }).document ??= {
  createElement: () => {
    const c = contexto();
    return { width: 1, height: 1, style: {}, getContext: () => c, toDataURL: () => '' };
  },
  createElementNS: () => ({ style: {}, addEventListener() {} }),
};
