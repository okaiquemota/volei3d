import type * as THREE from 'three';
import { ATAQUE } from '../config';
import { Athlete } from './Athlete';

/**
 * Um atleta que NAO pensa nem simula: o do jogo online, no navegador do
 * visitante.
 *
 * Quem decide onde ele esta' e o que ele faz e' o anfitriao; o fantoche so'
 * recebe o estado (`online/sincronia.ts`, `aplicarAtleta`) e se desenha. Por
 * isso ele e' um `Athlete` como os outros — o `Animador`, o olhar, o tombo do
 * mergulho e a bola na mao do sacador saem do mesmo estado do `Motor` de
 * sempre, e o boneco do visitante se move igual ao do anfitriao.
 */
export class Fantoche extends Athlete {
  /**
   * A barra de quem entrou na sala, no atleta dele: o braco arma enquanto ela enche. Do
   * outro lado ninguem sabe a barra, e o braco so' sai da bola que vem.
   */
  carga: number | null = null;

  protected override get ondeToquei(): THREE.Vector3 { return this.ball.posicao; }
  protected override get armandoOSaque(): boolean { return this.carga !== null; }
  protected override get armandoOAtaque(): boolean { return (this.carga ?? 0) >= ATAQUE.cargaMinimaParaAtacar; }

  override update(dt: number): void {
    this.sincronizarVisual(dt);
  }
}
