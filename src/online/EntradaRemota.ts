import * as THREE from 'three';
import type { Court } from '../world/Court';
import { comandoParado, type Comando } from './protocolo';

const _local = new THREE.Vector3();

/**
 * O que o visitante esta' apertando, do jeito que o `Human` le' teclas.
 *
 * Mora no ANFITRIAO, dentro do atleta remoto: `isDown`/`wasPressed` respondem
 * pelo ultimo comando que chegou pela rede, e as mesmas teclas padrao do jogo
 * (`KeyE` tocar, `Space` pular) fazem o mesmo trabalho. O `Human` nao ganhou
 * caminho novo — a regra de sempre (ver CLAUDE.md, "Controle, teclas trocadas").
 *
 * Direcao e mira chegam em espaco LOCAL da quadra (a regra do projeto: nada de
 * coordenada absoluta no fio) e viram mundo aqui, pela quadra do anfitriao.
 */
export class EntradaRemota {
  private comando: Comando = comandoParado();
  /** Os contadores do ultimo comando visto (pulos, mergulhos, levantamentos). */
  private vistos: [number, number, number] | null = null;
  private readonly apertadas = new Set<string>();

  constructor(private readonly court: Court) {}

  /** Chegou um comando. As acoes de instante viram "apertou agora" se o contador subiu. */
  receber(c: Comando): void {
    if (this.vistos) {
      const [pulos, mergulhos, levantadas] = this.vistos;
      // Com o corpo vindo junto (`c`), pulo e mergulho ja' aconteceram la' e
      // chegam no corpo. Apertar aqui de novo faria o motor daqui pular por
      // cima do pulo que chegou — no ar e dentro do tempo de "coyote" — e o
      // atleta subiria o dobro ate' o proximo comando.
      if (!c.c && c.n[0] > pulos) this.apertadas.add('Space');
      if (!c.c && c.n[1] > mergulhos) this.apertadas.add('KeyC');
      if (c.n[2] > levantadas) this.apertadas.add('KeyR');
    }
    // O primeiro comando so' marca de onde os contadores partem: um visitante
    // que entrou com contadores ja' altos nao pula tres vezes ao chegar.
    this.vistos = [c.n[0], c.n[1], c.n[2]];
    this.comando = c;
  }

  /** Chamado depois de o atleta ler o quadro: "apertou agora" vale um quadro so'. */
  fimDoQuadro(): void {
    this.apertadas.clear();
  }

  /** Sem comando (o outro caiu): solta tudo, pra ele nao ficar correndo sozinho. */
  zerar(): void {
    this.comando = comandoParado();
    this.apertadas.clear();
  }

  // ----- o que o `Human` le' (ver `TeclasDoHumano`)

  isDown(code: string): boolean {
    if (code === 'KeyE') return this.comando.tq;
    if (code === 'KeyF') return this.comando.fc;
    return false;
  }

  wasPressed(code: string): boolean {
    return this.apertadas.has(code);
  }

  isMouseDown(): boolean { return false; }
  wasMousePressed(): boolean { return false; }

  // ----- o que o `Human.remoto` le'

  direcao(out: THREE.Vector3): THREE.Vector3 {
    _local.set(this.comando.d[0], 0, this.comando.d[1]);
    // Direcao gira, nao translada: `applyQuaternion`, nunca `paraMundo` (ver
    // CLAUDE.md, "Espaco local da quadra").
    return out.copy(_local.applyQuaternion(this.court.quaternion));
  }

  /** A barra de forca como esta' na tela do visitante (ver `Comando.k`). */
  carga(): number {
    return this.comando.k;
  }

  mira(out: THREE.Vector3): boolean {
    const m = this.comando.m;
    if (!m) return false;
    this.court.paraMundo(_local.set(m[0], 0, m[1]), out);
    return true;
  }
}
