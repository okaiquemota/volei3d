import * as THREE from 'three';
import { BALL, CAUDA, IMPACTO } from '../config';
import { preverQueda } from '../core/ballistics';
import { clamp01 } from '../core/math';
import {
  MAX_SUBPASSOS, PASSO, novoContatoNaRede, simularBola, type ContatoNaRede, type TipoDeContato,
} from '../world/Physics';
import type { Colisores } from '../world/buildCourt';
import type { Court, Side } from '../world/Court';
import { criarBola } from '../world/textures';

const _contato = new THREE.Vector3();
const _eixo = new THREE.Vector3();
const _inverso = new THREE.Quaternion();

/** Quem tocou por ultimo. O Match usa isso pra decidir de quem e' o ponto. */
export interface Tocador {
  readonly side: Side;
}

/** O que o som quer saber da bola. Ver `Ball.ouvinte`. */
export interface OuvinteDaBola {
  tocada(velocidade: number, por: Tocador | null): void;
  /** Velocidade vertical de chegada na areia, em m/s (positiva). */
  quicou(velocidadeDeChegada: number): void;
  redeTocada(velocidade: number): void;
}

export type AoTocarOChao = (tipo: 'chao' | 'fora', ponto: THREE.Vector3) => void;
export type AoTocarARede = () => void;
export type AoTocar = (por: Tocador) => void;

/**
 * A bola.
 *
 * Ela nao conhece regra nenhuma: so' avisa "bati no chao aqui", "bati na rede".
 * Quem interpreta e' o Match. E' a mesma separacao do prototipo, e e' o que
 * deixa a bola reutilizavel em qualquer quadra.
 *
 * O acumulador de passo fixo vive aqui. O resto do jogo roda em dt variavel
 * (como no rpk.fps); so' a bola precisa de passo fixo, porque so' ela e'
 * prevista.
 */
export class Ball {
  readonly mesh: THREE.Mesh;
  readonly velocidade = new THREE.Vector3();

  /** Quando presa, a bola e' cinematica e segue a ancora (a mao do sacador). */
  private ancora: THREE.Object3D | null = null;

  /** Segundos que faltam pra ela assentar na mao que a pegou. Ver `prender`. */
  private assentando = 0;

  private acumulador = 0;
  private dormindo = false;
  /** Bateram nela AGORA: este quadro ainda e' o do contato, com ela na mao. Ver `update`. */
  private naMao = false;

  /**
   * A bola dentro da malha da rede: de que lado entrou e quanto afunda.
   *
   * E' estado da BOLA porque a mola da rede depende dele de um passo pro
   * outro. A arena le' pra deformar o pano.
   */
  readonly naRede: ContatoNaRede = novoContatoNaRede();

  /** Ultimo agente que tocou. Null no saque, antes do primeiro toque. */
  ultimoTocador: Tocador | null = null;
  /** Segundos desde o ultimo toque. A IA usa pro tempo de reacao. */
  tempoDesdeOToque = 999;
  /** Quantos toques esta bola ja' levou. So' cresce: cada toque e' uma bola nova pra ler. */
  toques = 0;

  /**
   * Quem OUVE a bola: o som. Um campo separado, e nao um gancho nos tres
   * `ao...` de cima, porque aqueles tem dono (a partida e a arena) e quem chega
   * depois e embrulha um deles perde o gancho no primeiro foco — ver "Um evento
   * com dono nao serve de gancho" no CLAUDE.md. Este tem dono so' o `Game`, que
   * liga na quadra em foco e desliga nas outras.
   */
  ouvinte: OuvinteDaBola | null = null;

  aoTocarOChao: AoTocarOChao | null = null;
  aoTocarARede: AoTocarARede | null = null;
  /**
   * Alguem bateu na bola.
   *
   * A bola nao sabe o que e' um saque nem o que e' o quarto toque — ela so'
   * sabe que foi tocada. Quem traduz isso em regra e' a partida.
   */
  aoTocar: AoTocar | null = null;

  private readonly descartaveis: Array<{ dispose(): void }> = [];

  /**
   * A bola estica quando voa rapido e amassa quando bate. So' no DESENHO, e no
   * shader: a malha gira com o efeito, e uma escala nela giraria junto. (x, y,
   * z) e' o eixo no espaco da malha, w e' quanto ela mede ao longo dele.
   */
  private readonly forma = { value: new THREE.Vector4(0, 1, 0, 1) };
  private amassado = 0;
  private quantoAmassou = 0;
  private readonly eixoDoAmasso = new THREE.Vector3(0, 1, 0);

  constructor(private court: Court, private colisores: Colisores) {
    const textura = criarBola();
    const geometria = new THREE.SphereGeometry(BALL.radius, 28, 20);
    const material = new THREE.MeshStandardMaterial({
      map: textura,
      roughness: 0.42,
      metalness: 0,
      // Um quarto da propria cor acesa: o lado da sombra e' o que se ve' de
      // baixo, e a bola escura contra o ceu e' justamente a que se perde.
      emissive: 0xffffff,
      emissiveMap: textura,
      emissiveIntensity: 0.25,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.forma = this.forma;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 forma;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // O volume fica: o que cresce ao longo do eixo encolhe em volta dele.
          float emVolta = 1.0 / sqrt(forma.w);
          transformed = transformed * emVolta + forma.xyz * dot(transformed, forma.xyz) * (forma.w - emVolta);`);
    };
    this.descartaveis.push(textura, geometria, material);

    this.mesh = new THREE.Mesh(geometria, material);
    this.mesh.castShadow = true;
  }

  get posicao(): THREE.Vector3 { return this.mesh.position; }
  get presa(): boolean { return this.ancora !== null; }
  /** Ja' assentou na areia e parou de quicar. */
  get parada(): boolean { return this.dormindo; }
  /** Raio em metros. Quem preve a queda precisa dele pro alvo do contato. */
  get raio(): number { return BALL.radius; }

  /** Reposiciona e zera o movimento. */
  teleportar(posicao: THREE.Vector3): void {
    this.mesh.position.copy(posicao);
    this.velocidade.set(0, 0, 0);
    this.acumulador = 0;
    this.dormindo = false;
    this.sairDaRede();
  }

  /** Esquece o contato com a malha. Bola que foi pra outro lugar nao esta' nela. */
  private sairDaRede(): void {
    this.naRede.lado = 0;
    this.naRede.afundamento = 0;
  }

  /**
   * Prende a bola na mao do sacador. `assenta`: ela veio pelo ar, e os poucos centimetros
   * que sobram ate' a mao somem nestes segundos em vez de num quadro.
   */
  prender(ancora: THREE.Object3D, assenta = 0): void {
    if (this.ancora !== ancora) this.assentando = assenta;
    this.ancora = ancora;
    this.velocidade.set(0, 0, 0);
    this.dormindo = false;
    this.esquecerToques();
    this.sairDaRede();
  }

  soltar(): void {
    this.ancora = null;
  }

  estaCom(ancora: THREE.Object3D): boolean { return this.ancora === ancora; }

  /** Joga a bola fora do jogo: nao e' toque de ninguem. */
  lancar(velocidade: THREE.Vector3): void {
    this.soltar();
    this.dormindo = false;
    // O resto do quadro em que ela dormiu: sem zerar, ela sairia com dois quadros num so'.
    this.acumulador = 0;
    this.velocidade.copy(velocidade);
    this.sairDaRede();
  }

  esquecerToques(): void {
    this.ultimoTocador = null;
    this.tempoDesdeOToque = 999;
  }

  /**
   * Aplica um toque: define a velocidade e registra quem bateu.
   *
   * O spin e' so' visual. Nao ha' efeito Magnus — a trajetoria continua sendo
   * a parabola que os solvers resolveram, e e' isso que mantem o jogo legivel.
   */
  bater(velocidade: THREE.Vector3, por: Tocador | null): void {
    this.soltar();
    this.dormindo = false;
    this.velocidade.copy(velocidade);
    this.ultimoTocador = por;
    this.tempoDesdeOToque = 0;
    this.toques++;
    this.naMao = true;
    this.amassar(velocidade, velocidade.length());

    if (por) this.aoTocar?.(por);
    this.ouvinte?.tocada(velocidade.length(), por);
  }

  update(dt: number): void {
    this.tempoDesdeOToque += dt;

    if (this.ancora) {
      this.ancora.getWorldPosition(_contato);
      const falta = this.assentando;
      this.assentando = Math.max(0, falta - dt);
      this.mesh.position.lerp(_contato, falta > dt ? dt / falta : 1);
      return;
    }

    if (this.dormindo) return;

    // Sem isto ela ja' aparecia a um palmo da mao no quadro do toque — e e' ele que a
    // congelada do golpe segura na tela.
    if (this.naMao) {
      this.naMao = false;
      this.desenhar(dt);
      return;
    }

    // Passo fixo com acumulador. O teto de sub-passos evita a espiral da morte:
    // se um quadro demorou demais, perde-se tempo de jogo em vez de travar.
    this.acumulador = Math.min(this.acumulador + dt, PASSO * MAX_SUBPASSOS);

    while (this.acumulador >= PASSO) {
      this.acumulador -= PASSO;
      // A velocidade de CHEGADA, antes do passo refletir ela: e' a que diz o
      // quanto a queda bateu.
      const vyAntes = this.velocidade.y;
      const velAntes = this.ouvinte ? this.velocidade.length() : 0;

      const contato = simularBola(
        this.mesh.position, this.velocidade, this.court, this.colisores, PASSO, _contato, this.naRede,
      );

      if (contato === 'chao' || contato === 'fora') {
        this.amassar(THREE.Object3D.DEFAULT_UP, -vyAntes);
        this.aoTocarOChao?.(contato, _contato);
        this.ouvinte?.quicou(-vyAntes);
      } else if (contato === 'rede' || contato === 'poste') {
        this.aoTocarARede?.();
        this.ouvinte?.redeTocada(velAntes);
      }

      // Dormir evita o tremor eterno na areia: sem isso a bola fica quicando
      // em micrometros pra sempre e o rally nunca "assenta".
      if (
        this.velocidade.lengthSq() < BALL.sleepSpeed * BALL.sleepSpeed &&
        this.mesh.position.y <= BALL.radius + 0.02
      ) {
        this.velocidade.set(0, 0, 0);
        this.dormindo = true;
        break;
      }
    }

    this.desenhar(dt);
  }

  /**
   * O giro e a forma. Separado do `update` porque quem entrou numa sala online
   * nao simula a bola, so' a desenha.
   */
  desenhar(dt: number): void {
    this.girar(dt);

    this.amassado = Math.max(0, this.amassado - dt);
    const v = this.velocidade.length();
    let aoLongo = 1;
    if (this.amassado > 0) {
      _eixo.copy(this.eixoDoAmasso);
      aoLongo = 1 - this.quantoAmassou * (this.amassado / IMPACTO.tempoDoAmassado);
    } else if (v > CAUDA.leve) {
      _eixo.copy(this.velocidade).divideScalar(v);
      aoLongo = 1 + IMPACTO.estica * clamp01((v - CAUDA.leve) / (CAUDA.cheia - CAUDA.leve));
    }
    if (aoLongo !== 1) _eixo.applyQuaternion(_inverso.copy(this.mesh.quaternion).invert());
    this.forma.value.set(_eixo.x, _eixo.y, _eixo.z, aoLongo);
  }

  /** Bateu em alguma coisa com esta velocidade: achata no sentido da batida. */
  private amassar(eixo: THREE.Vector3, velocidade: number): void {
    const f = clamp01(velocidade / IMPACTO.cheio);
    if (f < 0.2) return;
    this.eixoDoAmasso.copy(eixo).normalize();
    this.quantoAmassou = IMPACTO.amassa * f;
    this.amassado = IMPACTO.tempoDoAmassado;
  }

  /** Giro visual, perpendicular ao movimento. E' o que deixa o toque legivel. */
  private girar(dt: number): void {
    const plana = _eixo.set(this.velocidade.x, 0, this.velocidade.z);
    if (plana.lengthSq() < 1e-4) return;

    plana.normalize().cross(THREE.Object3D.DEFAULT_UP).negate();
    this.mesh.rotateOnWorldAxis(plana, BALL.visualSpin * dt);
  }

  /** Onde a bola vai cruzar a altura `alvoY` descendo, e em quanto tempo. */
  preverPouso(alvoY: number, out: THREE.Vector3): number {
    return preverQueda(this.mesh.position, this.velocidade, alvoY, out);
  }

  dispose(): void {
    for (const d of this.descartaveis) d.dispose();
  }
}

export type { TipoDeContato };
