import { SOM } from '../config';
import { Limitador } from './mixagem';

/** O fundo que se ouve num lugar. */
export type Fundo = 'praia' | 'publico';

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
  /** O fundo de cada lugar: um ganho por tipo, criado com o contexto. */
  private fundos: Record<Fundo, GainNode> | null = null;
  private fundoPedido: Fundo | null = null;
  private animo = 0;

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
    this.criarFundos(this.ctx);
  }

  /**
   * As ondas e o burburinho: ruido em volta, passado por filtro, com um vai e
   * vem lento no volume. Dois ganhos que so' sobem e descem — nada nasce nem
   * morre quando o lugar muda.
   */
  private criarFundos(ctx: AudioContext): void {
    const ligar = (partes: ReadonlyArray<{ tipo: BiquadFilterType; freq: number; q: number; ganho: number; ritmo: number }>): GainNode => {
      const saida = ctx.createGain();
      saida.gain.value = 0;
      saida.connect(this.mestre!);
      partes.forEach((p, i) => {
        const fonte = ctx.createBufferSource();
        fonte.buffer = this.ruido;
        fonte.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = p.tipo; f.frequency.value = p.freq; f.Q.value = p.q;
        const g = ctx.createGain();
        g.gain.value = p.ganho;
        const vai = ctx.createOscillator();
        const quanto = ctx.createGain();
        vai.frequency.value = p.ritmo;
        quanto.gain.value = p.ganho * 0.7;
        vai.connect(quanto).connect(g.gain);
        fonte.connect(f).connect(g).connect(saida);
        // Cada camada comeca noutro ponto do ruido: juntas no mesmo, elas
        // virariam um som so', com um "tum" a cada volta do buffer.
        fonte.start(0, (i * 0.37) % 1.4);
        vai.start();
      });
      return saida;
    };
    this.fundos = {
      praia: ligar([
        { tipo: 'lowpass', freq: 420, q: 0.3, ganho: 0.9, ritmo: 0.11 },
        { tipo: 'bandpass', freq: 1500, q: 0.4, ganho: 0.35, ritmo: 0.083 },
      ]),
      publico: ligar([
        { tipo: 'bandpass', freq: 480, q: 0.8, ganho: 0.9, ritmo: 0.31 },
        { tipo: 'bandpass', freq: 950, q: 1.1, ganho: 0.6, ritmo: 0.47 },
        { tipo: 'bandpass', freq: 1900, q: 1.4, ganho: 0.2, ritmo: 0.73 },
      ]),
    };
    this.acertarFundo();
  }

  /**
   * O fundo do lugar, e o quanto o publico esta' animado (0 a 1): no meio de um
   * rally comprido o burburinho sobe, e o ponto cai em cima dele.
   */
  fundo(qual: Fundo | null, animo = 0): void {
    if (qual === this.fundoPedido && Math.abs(animo - this.animo) < 0.04) return;
    this.fundoPedido = qual;
    this.animo = animo;
    this.acertarFundo();
  }

  private acertarFundo(): void {
    if (!this.ctx || !this.fundos) return;
    const t = this.ctx.currentTime;
    const { praia, publico, publicoCheio } = SOM.fundo;
    this.fundos.praia.gain.setTargetAtTime(this.fundoPedido === 'praia' ? praia : 0, t, 0.6);
    this.fundos.publico.gain.setTargetAtTime(
      this.fundoPedido === 'publico' ? publico + (publicoCheio - publico) * this.animo : 0, t, 0.35,
    );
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

    const k = limpo ? (forca - SOM.pancada) / (1 - SOM.pancada) : 0;
    if (k <= 0) return;
    // A pancada: um estalo seco na frente, um grave que se sente no peito e o
    // vento da bola indo embora. Sao os tres que separam golpe de toque.
    this.rajada(ctx, 'highpass', 3400, 0.7, 0.5 * k, 0.001, 0.03);
    this.tom(ctx, 'sine', 120, 36, 0.95 * k, 0.34);
    const vento = this.rajada(ctx, 'bandpass', 1700, 0.9, 0.3 * k, 0.05, 0.38, ctx.currentTime + 0.03);
    vento.frequency.exponentialRampToValueAtTime(380, ctx.currentTime + 0.4);
  }

  /** As maos pararam a bola: dois tapas quase juntos, secos, sem vento atras. */
  bloqueio(forca: number): void {
    const ctx = this.pronto('toque');
    if (!ctx) return;
    this.rajada(ctx, 'bandpass', 2700, 0.8, 0.45 + forca * 0.5, 0.001, 0.045);
    this.rajada(ctx, 'bandpass', 1150, 1, 0.45 + forca * 0.4, 0.001, 0.08, ctx.currentTime + 0.014);
    this.tom(ctx, 'triangle', 250, 85, 0.45 + forca * 0.4, 0.12);
  }

  /**
   * A SUPER: a pancada com uma oitava a mais pra baixo, e o vento que primeiro
   * sobe e depois vai embora. E' o unico som do jogo que dura mais que o golpe.
   */
  super(): void {
    const ctx = this.pronto('toque');
    if (!ctx) return;
    const t = ctx.currentTime;
    this.rajada(ctx, 'highpass', 2600, 0.6, 0.85, 0.001, 0.05);
    this.tom(ctx, 'sine', 150, 28, 1.1, 0.75);
    this.tom(ctx, 'sawtooth', 92, 30, 0.28, 0.45);
    const vento = this.rajada(ctx, 'bandpass', 900, 0.8, 0.5, 0.05, 0.75, t + 0.02);
    vento.frequency.exponentialRampToValueAtTime(4200, t + 0.2);
    vento.frequency.exponentialRampToValueAtTime(300, t + 0.75);
  }

  /** O medidor encheu: uma quinta que sobe, com um brilho por cima. */
  energiaCheia(): void {
    const ctx = this.pronto('energia');
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tom(ctx, 'triangle', 587, 587, 0.15, 0.12, t);
    this.tom(ctx, 'triangle', 880, 884, 0.2, 0.36, t + 0.09);
    this.rajada(ctx, 'highpass', 5200, 0.7, 0.06, 0.12, 0.4, t + 0.05);
  }

  /** Um corpo na areia: o peixinho raspando, a queda de um salto. */
  areia(forca: number): void {
    const ctx = this.pronto('areia');
    if (!ctx) return;
    const f = this.rajada(ctx, 'bandpass', 1300, 0.5, 0.14 + forca * 0.42, 0.012, 0.14 + forca * 0.3);
    f.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.2 + forca * 0.25);
    if (forca > 0.5) this.tom(ctx, 'sine', 80, 38, 0.4 * forca, 0.16);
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

  /** A torcida reagindo a um ponto. */
  torcida(forca: number): void {
    const ctx = this.pronto('torcida');
    if (!ctx) return;
    // Muita gente gritando e' ruido em banda de voz que sobe e demora a cair.
    this.rajada(ctx, 'bandpass', 900, 0.6, 0.18 + 0.22 * forca, 0.25, 1.9);
    this.rajada(ctx, 'bandpass', 2200, 0.9, 0.08 + 0.1 * forca, 0.3, 1.6);
  }

  /** Dois parceiros batendo as maos: o estalo da palma, sem bola nenhuma no meio. */
  maos(): void {
    const ctx = this.pronto('maos');
    if (!ctx) return;
    this.rajada(ctx, 'bandpass', 1350, 0.9, 0.5, 0.001, 0.06);
    this.rajada(ctx, 'bandpass', 2700, 1.3, 0.28, 0.001, 0.03, ctx.currentTime + 0.005);
  }

  /** A bola chegando na mao de quem saca: abafado, quase so' o couro. */
  pegou(): void {
    const ctx = this.pronto('maos');
    if (!ctx) return;
    this.rajada(ctx, 'lowpass', 950, 0.5, 0.3, 0.002, 0.06);
    this.tom(ctx, 'sine', 185, 92, 0.26, 0.09);
  }

  /**
   * A arquibancada batendo palma junta. Cinco estalos espalhados em 45 ms: num so'
   * seria uma pessoa batendo palma muito alto. O grave e' o pe' na madeira.
   */
  palmas(forca: number): void {
    const ctx = this.pronto('palmas');
    if (!ctx) return;
    for (let i = 0; i < 5; i++) {
      const t = ctx.currentTime + i * 0.009 + Math.random() * 0.008;
      this.rajada(ctx, 'bandpass', 950 + i * 330, 1.1, 0.16 * forca, 0.002, 0.075, t);
    }
    this.tom(ctx, 'sine', 125, 62, 0.16 * forca, 0.11);
  }

  /**
   * O parceiro gritou: "SUA!" sobe, "MINHA!" desce. Duas silabas curtas de voz — um
   * dente de serra passado por duas bandas, que e' o que faz uma vogal.
   */
  grito(sua: boolean): void {
    const ctx = this.pronto('grito');
    if (!ctx) return;
    const silaba = (de: number, para: number, t: number, dur: number): void => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(de, t);
      o.frequency.linearRampToValueAtTime(para, t + dur);
      for (const [freq, pico] of [[720, 0.34], [1250, 0.2]] as const) {
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = freq;
        f.Q.value = 5;
        o.connect(f).connect(this.envelope(ctx, pico, 0.018, dur, t));
      }
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    const t = ctx.currentTime;
    silaba(sua ? 210 : 255, sua ? 235 : 240, t, 0.1);
    silaba(sua ? 285 : 225, sua ? 300 : 185, t + 0.1, 0.17);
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
