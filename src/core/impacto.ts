import { IMPACTO } from '../config';
import { clamp01 } from './math';

/** O que a camera leva neste quadro. Aplicado so' em volta do desenho. */
export interface Tremor {
  /** Giros em radianos: pra cima, pro lado, e tombando. */
  giroX: number;
  giroY: number;
  giroZ: number;
  /** Deslocamento em metros, no plano da camera. */
  x: number;
  y: number;
  /** Quanto o FOV fecha (graus), e o mesmo soco de 0 a 1. */
  fov: number;
  soco: number;
}

export const novoTremor = (): Tremor => ({ giroX: 0, giroY: 0, giroZ: 0, x: 0, y: 0, fov: 0, soco: 0 });

/** Forca de um golpe, de 0 a 1, pela velocidade com que a bola SAIU. */
export function forcaDoGolpe(velocidade: number): number {
  return clamp01((velocidade - IMPACTO.leve) / (IMPACTO.cheio - IMPACTO.leve));
}

/** Balanco liso e sem sorteio: duas ondas que nunca batem juntas. */
const onda = (t: number, a: number, b: number, fase: number): number =>
  Math.sin(t * a + fase) * 0.62 + Math.sin(t * b + fase * 2.7) * 0.38;

/**
 * O peso dos golpes: congelada, tremor, soco na lente e a camera lenta do
 * ultimo ponto. Logica pura, com teste.
 *
 * Roda no RELOGIO. Em tempo de jogo, a congelada congelaria a si mesma.
 *
 * O tremor e' o quadrado do trauma: golpe medio quase nao mexe a camera, golpe
 * cheio sacode. Numa reta, todo ataque tremeria um pouco, e tremor que esta'
 * sempre la' deixa de dizer "este foi forte".
 */
export class Impacto {
  private trauma = 0;
  private parado = 0;
  private soco = 0;
  private lento = 0;
  private escala = 1;
  private t = 0;

  /** Alguem bateu na bola. Devolve a forca, de 0 a 1. */
  golpe(velocidade: number, meu: boolean): number {
    const f = forcaDoGolpe(velocidade) * (meu ? 1 : IMPACTO.doOutro);
    if (f <= 0) return 0;
    this.parado = Math.max(this.parado, IMPACTO.congelada * f);
    this.soco = Math.max(this.soco, f);
    this.tremer(f);
    return f;
  }

  /**
   * A SUPER: pesa inteira, venha de quem vier. Levar uma tem que assustar tanto
   * quanto dar.
   */
  golpeSuper(): number {
    const { congelada, escala, duracao } = IMPACTO.daSuper;
    this.parado = congelada;
    this.soco = 1;
    this.tremer(1);
    this.arrastar(escala, duracao);
    return 1;
  }

  /** So' o tremor: a bola que crava no chao, o corpo que cai. */
  tremer(f: number): void {
    this.trauma = Math.max(this.trauma, clamp01(f));
  }

  /** Camera lenta do lance: o mundo a `escala` por `segundos`. */
  arrastar(escala: number, segundos: number): void {
    this.escala = escala;
    this.lento = segundos;
  }

  /** O mundo esta' parado no contato? E' a hora de o braco terminar o gesto. */
  get congelando(): boolean { return this.parado > 0; }

  /** Um quadro de relogio. Devolve por quanto multiplicar o tempo do jogo. */
  passo(dt: number): number {
    if (dt <= 0) return 1;
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - IMPACTO.esfria * dt);
    this.soco *= Math.exp(-IMPACTO.voltaDoSoco * dt);
    if (this.soco < 0.004) this.soco = 0;

    let resto = dt;
    let andou = 0;
    if (this.parado > 0) {
      const p = Math.min(resto, this.parado);
      this.parado -= p;
      resto -= p;
      andou += p * IMPACTO.escalaDaCongelada;
    }
    if (this.lento > 0) {
      const l = Math.min(resto, this.lento);
      // O fim da camera lenta e' uma rampa: voltar de uma vez da' um tranco.
      const k = clamp01(this.lento / IMPACTO.ultimoPonto.volta);
      this.lento -= l;
      resto -= l;
      andou += l * (1 + (this.escala - 1) * k);
    }
    return (andou + resto) / dt;
  }

  tremor(out: Tremor): Tremor {
    const f = this.trauma * this.trauma;
    const t = this.t;
    out.giroX = f * IMPACTO.giro * onda(t, 71, 113, 0.4);
    out.giroY = f * IMPACTO.giro * onda(t, 64, 127, 2.1);
    out.giroZ = f * IMPACTO.giro * 0.7 * onda(t, 58, 97, 4.6);
    out.x = f * IMPACTO.desloca * onda(t, 67, 103, 1.2);
    out.y = f * IMPACTO.desloca * onda(t, 73, 119, 3.3);
    out.soco = this.soco;
    out.fov = this.soco * IMPACTO.soco;
    return out;
  }

  zerar(): void {
    this.trauma = 0;
    this.parado = 0;
    this.soco = 0;
    this.lento = 0;
  }
}
