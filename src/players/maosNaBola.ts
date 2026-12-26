import * as THREE from 'three';
import { MAOS } from '../config';
import { clamp, clamp01, damp } from '../core/math';
import type { Acao } from './Hitter';

/**
 * As MAOS vao ate' a bola, por cima do clipe.
 *
 * Os gestos sao poses fixas, e a bola chega cada vez num lugar: a mao da cortada
 * passava a meio metro dela, a manchete recebia no ar. Aqui, depois do mixer, os dois
 * ossos de cada braco dobram ate' o punho chegar no lugar dele em volta da bola. O que o
 * braco nao alcanca o corpo da': inclina, escorrega um palmo, e no ar sobe mais.
 *
 * E' so' desenho. O toque ja' foi decidido pelo `Hitter`, e a raiz que o `Motor` manda
 * nao se mexe: quem anda e' o modelo dentro dela.
 */

type Ponto = readonly [number, number, number];

/**
 * Do centro da bola ate' cada punho, em metros, no espaco do corpo (+X esquerda, +Y
 * cima, +Z frente). Direito e esquerdo; sem o esquerdo, o golpe e' de uma mao so'.
 */
const PUNHOS: Readonly<Record<Acao, readonly [Ponto, Ponto | null]>> = {
  // A plataforma: ela bate no antebraco, um palmo antes da mao.
  manchete: [[-0.03, -0.13, 0.06], [0.03, -0.13, 0.06]],
  // Os dedos em volta dela, por baixo e por tras.
  levantamento: [[-0.12, -0.11, -0.05], [0.12, -0.11, -0.05]],
  ataque: [[-0.02, -0.09, -0.13], null],
  cortada: [[-0.02, -0.09, -0.13], null],
  super: [[-0.02, -0.09, -0.13], null],
  viagem: [[-0.02, -0.09, -0.13], null],
  largada: [[-0.02, -0.13, -0.09], null],
  bloqueio: [[-0.09, -0.08, -0.13], [0.09, -0.08, -0.13]],
  saque: [[0, -0.14, -0.08], null],
};

/** Quem espalma vira a mao pra bola; na manchete ela segue o antebraco. */
const ESPALMA: ReadonlySet<Acao> = new Set(['levantamento', 'ataque', 'cortada', 'super', 'viagem', 'largada', 'bloqueio']);

interface Braco { ombro: THREE.Object3D; cotovelo: THREE.Object3D; punho: THREE.Object3D }

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _p = new THREE.Vector3();
const _u = new THREE.Vector3();
const _polo = new THREE.Vector3();
const _novo = new THREE.Vector3();
const _falta = new THREE.Vector3();
const _soma = new THREE.Vector3();
const _alvos = [new THREE.Vector3(), new THREE.Vector3()] as const;
const _eixo = new THREE.Vector3();
const _escala = new THREE.Vector3();
const _giro = new THREE.Quaternion();
const _pai = new THREE.Quaternion();
const _mundo = new THREE.Quaternion();
const _rumo = new THREE.Quaternion();
const _raizInv = new THREE.Quaternion();
const _CIMA = new THREE.Vector3(0, 1, 0);

/**
 * Onde o cotovelo fica pra um braco de ossos `a` e `b` ligar `ombro` a `punho`. Dos dois
 * lados possiveis, o que esta' mais perto de onde ele ja' estava (`antes`).
 *
 * Se nao alcanca, `punho` e' trazido ate' onde da': o braco fica esticado pra ele.
 */
export function dobrarBraco(
  ombro: THREE.Vector3, punho: THREE.Vector3, antes: THREE.Vector3, a: number, b: number, out: THREE.Vector3,
): THREE.Vector3 {
  _u.subVectors(punho, ombro);
  const d = clamp(_u.length(), Math.abs(a - b) + 1e-3, (a + b) * 0.999);
  if (_u.lengthSq() < 1e-8) _u.copy(_CIMA).negate();
  _u.normalize();
  punho.copy(ombro).addScaledVector(_u, d);

  _polo.subVectors(antes, ombro);
  _polo.addScaledVector(_u, -_polo.dot(_u));
  // Braco reto na direcao da bola: o cotovelo cai pra baixo, ou pra qualquer lado.
  if (_polo.lengthSq() < 1e-6) _polo.set(0, -1, 0).addScaledVector(_u, _u.y);
  if (_polo.lengthSq() < 1e-6) _polo.set(1, 0, 0);
  _polo.normalize();

  const ao_longo = (a * a - b * b + d * d) / (2 * d);
  const altura = Math.sqrt(Math.max(0, a * a - ao_longo * ao_longo));
  return out.copy(ombro).addScaledVector(_u, ao_longo).addScaledVector(_polo, altura);
}

export class MaosNaBola {
  private readonly bracos: Braco[] = [];
  /** O que o clipe deixou em cada osso, antes das maos. Ver `Olhar`, que faz igual. */
  private readonly base: Array<{ osso: THREE.Object3D; giro: THREE.Quaternion }> = [];
  private readonly posicao = new THREE.Vector3();
  private readonly giro = new THREE.Quaternion();
  /** O tanto que o corpo ja' foi atras da bola, em mundo. Amaciado: quem salta de lugar e' defeito. */
  private readonly foi = new THREE.Vector3();

  /** `raiz` e' o que o `Motor` gira; `modelo` e' o corpo dentro dela. */
  constructor(private readonly raiz: THREE.Object3D, private readonly modelo: THREE.Object3D) {
    this.posicao.copy(modelo.position);
    this.giro.copy(modelo.quaternion);
    for (const lado of ['R', 'L']) {
      const ombro = modelo.getObjectByName(`UpperArm${lado}`);
      const cotovelo = modelo.getObjectByName(`LowerArm${lado}`);
      const punho = modelo.getObjectByName(`Wrist${lado}`);
      if (!ombro || !cotovelo || !punho) continue;
      this.bracos.push({ ombro, cotovelo, punho });
      for (const osso of [ombro, cotovelo, punho]) this.base.push({ osso, giro: osso.quaternion.clone() });
    }
  }

  /** Antes do mixer: devolve os bracos ao que o clipe deixou. */
  antesDoClipe(): void {
    for (const { osso, giro } of this.base) osso.quaternion.copy(giro);
  }

  /**
   * Depois do mixer. `bola` e' onde ela encontra as maos, em mundo; `peso`, de 0 a 1, o
   * quanto as maos ja' sao dela. `sobe` (m) e' o tanto a mais que este salto aparece.
   */
  depoisDoClipe(bola: THREE.Vector3, acao: Acao, peso: number, sobe: number, noChao: boolean, dt: number): void {
    for (const { osso, giro } of this.base) giro.copy(osso.quaternion);
    if (this.bracos.length < 2) return;

    const usa = PUNHOS[acao][1] ? 2 : 1;
    _soma.set(0, 0, 0);
    if (peso > 0) {
      // Do repouso, sem o quanto o corpo ja' foi: o que falta se mede sempre do mesmo lugar.
      this.porOCorpo(sobe, 0);
      this.rumoDoCorpo(_rumo);
      for (let i = 0; i < usa; i++) {
        const [x, y, z] = PUNHOS[acao][i]!;
        _alvos[i]!.set(x, y, z).applyQuaternion(_rumo).add(bola);
        _soma.add(this.oQueFalta(this.bracos[i]!, _alvos[i]!, _falta));
      }
      _soma.multiplyScalar(peso / usa);
      const plano = Math.hypot(_soma.x, _soma.z);
      if (plano > MAOS.vai) _soma.set((_soma.x * MAOS.vai) / plano, _soma.y, (_soma.z * MAOS.vai) / plano);
      _soma.y = noChao ? clamp(_soma.y, 0, MAOS.naPontaDoPe) : clamp(_soma.y, -MAOS.noAr, MAOS.noAr);
    }
    this.foi.set(
      damp(this.foi.x, _soma.x, MAOS.rapidez, dt), damp(this.foi.y, _soma.y, MAOS.rapidez, dt), damp(this.foi.z, _soma.z, MAOS.rapidez, dt),
    );
    this.porOCorpo(sobe, 1);
    if (peso <= 0) return;

    for (let i = 0; i < usa; i++) this.levar(this.bracos[i]!, _alvos[i]!, bola, peso, ESPALMA.has(acao));
  }

  /** So' o giro em volta da vertical: no mergulho a raiz esta' deitada, e a bola nao. */
  private rumoDoCorpo(out: THREE.Quaternion): THREE.Quaternion {
    _u.set(0, 0, 1).applyQuaternion(this.raiz.quaternion);
    return out.setFromAxisAngle(_CIMA, Math.atan2(_u.x, _u.z));
  }

  /** Poe o modelo no lugar: subido, e inclinado e escorregado atras da bola. */
  private porOCorpo(sobe: number, quanto: number): void {
    _raizInv.copy(this.raiz.quaternion).invert();
    const plano = Math.hypot(this.foi.x, this.foi.z) * quanto;
    // Inclinar primeiro: os pes ficam, e e' assim que se alcanca uma bola.
    const inclina = Math.min(MAOS.inclina, plano / MAOS.ombro);
    const escorrega = plano > 1e-4 ? (plano - Math.sin(inclina) * MAOS.ombro) / plano : 0;
    _p.set(this.foi.x * quanto * escorrega, this.foi.y * quanto + sobe, this.foi.z * quanto * escorrega).applyQuaternion(_raizInv);
    this.modelo.position.copy(this.posicao).add(_p);
    this.modelo.quaternion.copy(this.giro);
    if (inclina > 1e-4) {
      _eixo.set(this.foi.z, 0, -this.foi.x).normalize().applyQuaternion(_raizInv);
      this.modelo.quaternion.premultiply(_giro.setFromAxisAngle(_eixo, inclina));
    }
  }

  /** Quanto o ombro teria que andar pra este punho chegar no alvo. */
  private oQueFalta({ ombro, cotovelo, punho }: Braco, alvo: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    punho.updateWorldMatrix(true, false);
    _s.setFromMatrixPosition(ombro.matrixWorld);
    _e.setFromMatrixPosition(cotovelo.matrixWorld);
    _p.setFromMatrixPosition(punho.matrixWorld);
    const braco = (_s.distanceTo(_e) + _e.distanceTo(_p)) * 0.97;
    out.subVectors(alvo, _s);
    const longe = out.length();
    return longe > braco ? out.multiplyScalar(1 - braco / longe) : out.set(0, 0, 0);
  }

  private levar({ ombro, cotovelo, punho }: Braco, alvo: THREE.Vector3, bola: THREE.Vector3, peso: number, espalma: boolean): void {
    punho.updateWorldMatrix(true, false);
    _s.setFromMatrixPosition(ombro.matrixWorld);
    _e.setFromMatrixPosition(cotovelo.matrixWorld);
    _p.setFromMatrixPosition(punho.matrixWorld);
    const a = _s.distanceTo(_e);
    const b = _e.distanceTo(_p);
    alvo.lerpVectors(_p, alvo, peso);
    dobrarBraco(_s, alvo, _e, a, b, _novo);

    apontarPara(ombro, _u.subVectors(_e, _s), _polo.subVectors(_novo, _s));
    punho.updateWorldMatrix(true, false);
    _e.setFromMatrixPosition(cotovelo.matrixWorld);
    _p.setFromMatrixPosition(punho.matrixWorld);
    apontarPara(cotovelo, _u.subVectors(_p, _e), _polo.subVectors(alvo, _e));
    if (!espalma) return;

    // Os dedos (+Y do punho) pra bola, puxando pra cima: a palma fica atras dela.
    punho.updateWorldMatrix(true, false);
    punho.matrixWorld.decompose(_p, _mundo, _escala);
    _u.copy(_CIMA).applyQuaternion(_mundo);
    _polo.subVectors(bola, _p).normalize().addScaledVector(_CIMA, 0.9).normalize();
    apontarPara(punho, _u, _polo.lerp(_u, 1 - clamp01(peso)));
  }
}

/** Gira um osso, em mundo, o que leva a direcao `de` ate' `para`. */
function apontarPara(osso: THREE.Object3D, de: THREE.Vector3, para: THREE.Vector3): void {
  osso.parent!.matrixWorld.decompose(_p, _pai, _escala);
  _mundo.multiplyQuaternions(_pai, osso.quaternion);
  _giro.setFromUnitVectors(de.normalize(), para.normalize());
  osso.quaternion.copy(_pai.invert().multiply(_mundo.premultiply(_giro)));
}
