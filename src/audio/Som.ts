import { Limitador } from './mixagem';

/**
 * O som do jogo, sintetizado na hora pelo Web Audio. Nenhum arquivo.
 *
 * Cada som e' uma receita curta de oscilador, ruido e filtro — o bastante pra
 * dizer o que aconteceu, que e' o trabalho do som num jogo de leitura: o toque
 * diz "a bola saiu, e com que forca", o quique diz "caiu", o apito diz "acabou
 * o ponto". Nada disso precisa ser realista; precisa ser DISTINTO.
 *
 * Tres cuidados que custam caro se faltarem:
 *
 * - **O navegador nasce mudo.** Um `AudioContext` criado antes de um gesto do
 *   usuario fica suspenso, e o primeiro som nunca toca. Ele nasce no primeiro
 *   toque/tecla (`destravar`), que no fluxo real e' o clique no menu.
 * - **Aba escondida para o som.** Sem suspender o contexto, uma torcida
 *   agendada continuaria tocando no fundo — e no celular, com o app minimizado.
 * - **Nada aqui roda por quadro.** Cada som cria os nos que usa e eles se
 *   desligam sozinhos (`stop` agendado); o que e' por evento pode alocar. O
 *   ruido, que e' o unico buffer, e' criado uma vez.
 */
export class Som {
  private ctx: AudioContext | null = null;
  private mestre: GainNode | null = null;
  private ruido: AudioBuffer | null = null;
  private volume = 0.65;
  private readonly limite = new Limitador();

  constructor() {
    const destravar = (): void => this.destravar();
    window.addEventListener('pointerdown', destravar, { capture: true });
    window.addEventListener('keydown', destravar, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  /** Volume geral, de 0 a 1. Zero nem cria o contexto de audio. */
  definirVolume(v: number): void {
    this.volume = v;
    if (this.mestre && this.ctx) this.mestre.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  private destravar(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const Contexto = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Contexto) return;
    try {
      this.ctx = new Contexto();
    } catch {
      return; // sem audio, o jogo continua mudo como sempre foi
    }
    this.mestre = this.ctx.createGain();
    this.mestre.gain.value = this.volume;
    // Um compressor no fim segura o pico de dois sons juntos (toque + apito)
    // sem estourar, e deixa subir o volume geral sem medo.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.mestre.connect(comp).connect(this.ctx.destination);

    const n = Math.floor(this.ctx.sampleRate * 1.5);
    this.ruido = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Pode tocar agora? Contexto vivo, volume acima de zero, fora do limite. */
  private pronto(tipo: string): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || !this.mestre || this.volume <= 0 || ctx.state !== 'running') return null;
    if (!this.limite.pode(tipo, ctx.currentTime)) return null;
    return ctx;
  }

  // ----------------------------------------------------------- peças

  /** Envelope de ganho: sobe em `ataque`, cai exponencial ate' `fim`. */
  private envelope(ctx: AudioContext, pico: number, ataque: number, fim: number, t0: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, pico), t0 + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + fim);
    g.connect(this.mestre!);
    return g;
  }

  /** Uma rajada de ruido filtrado. */
  private rajada(
    ctx: AudioContext, tipo: BiquadFilterType, freq: number, q: number,
    pico: number, ataque: number, dur: number, t0 = ctx.currentTime,
  ): BiquadFilterNode {
    const fonte = ctx.createBufferSource();
    fonte.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = tipo;
    f.frequency.value = freq;
    f.Q.value = q;
    fonte.connect(f).connect(this.envelope(ctx, pico, ataque, dur, t0));
    // Comeca num ponto sorteado do buffer: o mesmo trecho de ruido toda vez
    // soaria como o MESMO som gravado, e o ouvido percebe a repeticao.
    fonte.start(t0, Math.random() * 1.2, dur + 0.05);
    return f;
  }

  /** Um tom com queda de altura (o "corpo" de um impacto). */
  private tom(
    ctx: AudioContext, forma: OscillatorType, de: number, para: number,
    pico: number, dur: number, t0 = ctx.currentTime,
  ): void {
    const o = ctx.createOscillator();
    o.type = forma;
    o.frequency.setValueAtTime(de, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, para), t0 + dur);
    o.connect(this.envelope(ctx, pico, 0.004, dur, t0));
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // ----------------------------------------------------------- jogo

  /**
   * Alguem tocou na bola. `forca` de 0 a 1 (ver `intensidadeDoToque`);
   * `limpo` falso deixa o som abafado — e' o QUEIMOU que o ouvido pega antes
   * do olho ler o aviso.
   */
  toque(forca: number, limpo = true): void {
    const ctx = this.pronto('toque');
    if (!ctx) return;
    // O tapa: ruido agudo e curto. Quanto mais forte, mais claro.
    this.rajada(ctx, 'bandpass', limpo ? 1800 + forca * 1600 : 900, 1.2, 0.35 + forca * 0.55, 0.002, 0.07);
    // O corpo da bola: um baque grave que desce.
    this.tom(ctx, 'sine', 170 + forca * 60, 70, 0.5 + forca * 0.4, 0.14);
  }

  /** A bola chegou na areia. `forca` de 0 a 1 (ver `intensidadeDoQuique`). */
  quique(forca: number): void {
    if (forca <= 0) return;
    const ctx = this.pronto('quique');
    if (!ctx) return;
    // Areia e' surda: ruido grave, sem tom.
    this.rajada(ctx, 'lowpass', 380 + forca * 300, 0.7, 0.25 + forca * 0.6, 0.004, 0.16);
    this.tom(ctx, 'sine', 95, 45, 0.25 + forca * 0.35, 0.12);
  }

  /** A bola na malha ou no poste. */
  rede(): void {
    const ctx = this.pronto('rede');
    if (!ctx) return;
    // Corda vibrando: ruido em banda estreita, com um tremor de amplitude.
    const f = this.rajada(ctx, 'bandpass', 520, 6, 0.55, 0.01, 0.32);
    const lfo = ctx.createOscillator();
    const prof = ctx.createGain();
    lfo.frequency.value = 22;
    prof.gain.value = 180;
    lfo.connect(prof).connect(f.frequency);
    lfo.start();
    lfo.stop(ctx.currentTime + 0.4);
  }

  /** O apito do ponto. */
  apito(): void {
    const ctx = this.pronto('apito');
    if (!ctx) return;
    const t0 = ctx.currentTime;
    // Duas notas proximas batendo uma na outra: e' a "aspereza" de um apito.
    for (const freq of [2750, 2930]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      const vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      vib.frequency.value = 28;
      vibG.gain.value = 45;
      vib.connect(vibG).connect(o.frequency);
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = freq;
      filtro.Q.value = 3;
      o.connect(filtro).connect(this.envelope(ctx, 0.09, 0.015, 0.42, t0));
      o.start(t0); vib.start(t0);
      o.stop(t0 + 0.5); vib.stop(t0 + 0.5);
    }
  }

  /** A torcida reagindo a um ponto. So' onde ha' torcida (o estadio). */
  torcida(forca: number): void {
    const ctx = this.pronto('torcida');
    if (!ctx) return;
    // Muita gente gritando e' ruido em banda de voz que sobe e demora a cair.
    this.rajada(ctx, 'bandpass', 900, 0.6, 0.18 + 0.22 * forca, 0.25, 1.9);
    this.rajada(ctx, 'bandpass', 2200, 0.9, 0.08 + 0.1 * forca, 0.3, 1.6);
  }

  /** O bip do relogio de saque. O ultimo segundo e' mais agudo. */
  bip(ultimo: boolean): void {
    const ctx = this.pronto('bip');
    if (!ctx) return;
    this.tom(ctx, 'triangle', ultimo ? 1320 : 880, ultimo ? 1300 : 870, 0.22, 0.12);
  }

  /** Fim de partida: arpejo que sobe na vitoria e desce na derrota. */
  fim(venceu: boolean): void {
    const ctx = this.pronto('fim');
    if (!ctx) return;
    const notas = venceu ? [523, 659, 784, 1047] : [440, 392, 330, 262];
    notas.forEach((n, i) => this.tom(ctx, 'triangle', n, n, 0.28, venceu && i === 3 ? 0.6 : 0.22, ctx.currentTime + i * 0.13));
  }

  /** Clique de interface: mover o foco, confirmar. */
  ui(tipo: 'mover' | 'confirmar'): void {
    const ctx = this.pronto('ui');
    if (!ctx) return;
    if (tipo === 'mover') this.tom(ctx, 'sine', 1400, 1350, 0.06, 0.04);
    else this.tom(ctx, 'triangle', 660, 990, 0.14, 0.09);
  }
}
