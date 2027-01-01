import * as THREE from 'three';
import { MAOS } from '../config';
import { clamp, clamp01, damp } from '../core/math';
import type { Acao } from './Hitter';
import { PesNaCanela } from './poses';

/**
 * As MAOS vao ate' a bola, por cima do clipe.
 *
 * Os gestos sao poses fixas, e a bola chega cada vez num lugar: a mao da cortada
 * passava a meio metro dela, a manchete recebia no ar. Aqui, depois do mixer, os dois
 * ossos de cada braco dobram ate' o punho chegar no lugar dele em volta da bola. O que o
 * braco nao alcanca o corpo da': o tronco tomba, o quadril vai atras (com os pes
 * plantados, e o joelho dobrando o que precisar), e na bola alta o calcanhar sobe.
 *
 * E' so' desenho. O toque ja' foi decidido pelo `Hitter`, e a raiz que o `Motor` manda
 * nao se mexe.
 */

type Ponto = readonly [number, number, number];

/**
 * Do centro da bola ate' cada punho, em metros, no espaco do corpo (+X esquerda, +Y
 * cima, +Z frente). Direito e esquerdo; sem o esquerdo, o golpe e' de uma mao so'.
 */
export const PUNHOS: Readonly<Record<Acao | 'tocaAqui', readonly [Ponto, Ponto | null]>> = {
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
  // Aqui nao ha' bola: e' a palma na palma do parceiro.
  tocaAqui: [[0, -0.09, -0.04], null],
};

/** Quem espalma vira a mao pra bola; na manchete ela segue o antebraco. */
const ESPALMA: ReadonlySet<Acao | 'tocaAqui'> = new Set(['levantamento', 'ataque', 'cortada', 'super', 'viagem', 'largada', 'bloqueio']);

/** Do quadril ao ombro, e do tornozelo ao bico do pe', em metros. */
const TRONCO = 0.48;
const PE = 0.16;
/** O joelho de quem vai no chao encosta na areia aqui: mais baixo, a perna entraria nela. */
const JOELHO_NA_AREIA = 0.06;
const ALTURA_DO_TORNOZELO = 0.085;

/** O que o atleta pede neste quadro. */
export interface PedidoDeToque {
  /** Onde a bola encontra as maos, em mundo. */
  readonly bola: THREE.Vector3;
  acao: Acao | 'tocaAqui';
  /** De 0 a 1, o quanto as maos ja' sao da bola, e o quanto o corpo. Ele sai antes: pesa mais. */
  maos: number;
  corpo: number;
  /** O tanto a mais (m) que este salto aparece. */
  sobe: number;
  apoio: 'chao' | 'ar' | 'peixinho';
}

/** Dois ossos, e a ponta do segundo no espaco dele. */
interface Membro { alto: THREE.Object3D; meio: THREE.Object3D; ponta: THREE.Vector3; fim: THREE.Object3D }

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _p = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _novo = new THREE.Vector3();
const _falta = new THREE.Vector3();
const _frente = new THREE.Vector3();
const _alvos = [new THREE.Vector3(), new THREE.Vector3()] as const;
const _alvo = new THREE.Vector3();
const _tornozelos = [new THREE.Vector3(), new THREE.Vector3()] as const;
const _joelhos = [new THREE.Vector3(), new THREE.Vector3()] as const;
const _jeito = new THREE.Vector3();
const _lugar = new THREE.Vector3();
const _escala = new THREE.Vector3();
const _giro = new THREE.Quaternion();
const _pai = new THREE.Quaternion();
const _mundo = new THREE.Quaternion();
const _tronco = new THREE.Quaternion();
const _CIMA = new THREE.Vector3(0, 1, 0);
const _BAIXO = new THREE.Vector3(0, -1, 0);
const _LADO = new THREE.Vector3(1, 0, 0);

/**
 * Onde a junta do meio fica pra dois ossos de `a` e `b` metros ligarem `de` a `ate`. Dos
 * lados possiveis, o que da' pra `jeito` (uma direcao).
 *
 * Se nao alcanca, `ate` e' trazido ate' onde da': o membro fica esticado pra ele.
 */
export function dobrar(
  de: THREE.Vector3, ate: THREE.Vector3, jeito: THREE.Vector3, a: number, b: number, out: THREE.Vector3,
): THREE.Vector3 {
  _u.subVectors(ate, de);
  const d = clamp(_u.length(), Math.abs(a - b) + 1e-3, (a + b) * 0.9995);
  if (_u.lengthSq() < 1e-8) _u.copy(_BAIXO);
  _u.normalize();
  ate.copy(de).addScaledVector(_u, d);

  // So' a parte de `jeito` que e' de lado, em relacao ao membro.
  _v.copy(jeito).addScaledVector(_u, -jeito.dot(_u));
  if (_v.lengthSq() < 1e-8) _v.set(_u.y, -_u.x, 0);
  if (_v.lengthSq() < 1e-8) _v.copy(_LADO);
  _v.normalize();

  const aoLongo = (a * a - b * b + d * d) / (2 * d);
  return out.copy(de).addScaledVector(_u, aoLongo).addScaledVector(_v, Math.sqrt(Math.max(0, a * a - aoLongo * aoLongo)));
}

export class MaosNaBola {
  private readonly bracos: Membro[] = [];
  private readonly pernas: Membro[] = [];
  private readonly quadril: THREE.Object3D | null;
  private readonly pes: PesNaCanela;
  /** O que o clipe deixou em cada osso, antes das maos. Ver `Olhar`, que faz igual. */
  private readonly base: Array<{ osso: THREE.Object3D; giro: THREE.Quaternion; lugar: THREE.Vector3 }> = [];
  private readonly altura: number;
  /** O tanto que o quadril ja' foi atras da bola e que o tronco tombou, em mundo. Amaciados. */
  private readonly foi = new THREE.Vector3();
  private readonly tombo = new THREE.Vector3();

  /** `raiz` e' o que o `Motor` gira; `modelo` e' o corpo dentro dela, ainda em repouso. */
  constructor(private readonly raiz: THREE.Object3D, private readonly modelo: THREE.Object3D) {
    this.altura = modelo.position.y;
    this.pes = new PesNaCanela(modelo);
    this.quadril = modelo.getObjectByName('Body') ?? null;
    for (const lado of ['R', 'L']) {
      const alto = modelo.getObjectByName(`UpperArm${lado}`);
      const meio = modelo.getObjectByName(`LowerArm${lado}`);
      const fim = modelo.getObjectByName(`Wrist${lado}`);
      if (alto && meio && fim) this.bracos.push({ alto, meio, fim, ponta: fim.position.clone() });
    }
    for (const { canela, pe, ponta } of this.pes.medidas) {
      if (canela.parent) this.pernas.push({ alto: canela.parent, meio: canela, fim: pe, ponta });
    }
    for (const osso of [this.quadril, ...[...this.bracos, ...this.pernas].flatMap((m) => [m.alto, m.meio, m.fim])]) {
      if (osso) this.base.push({ osso, giro: osso.quaternion.clone(), lugar: osso.position.clone() });
    }
  }

  /** Antes do mixer: devolve os ossos ao que o clipe deixou. */
  antesDoClipe(): void {
    for (const { osso, giro, lugar } of this.base) {
      osso.quaternion.copy(giro);
      osso.position.copy(lugar);
    }
  }

  depoisDoClipe(p: PedidoDeToque, dt: number): void {
    for (const { osso, giro, lugar } of this.base) {
      giro.copy(osso.quaternion);
      lugar.copy(osso.position);
    }
    this.modelo.position.y = this.altura + p.sobe;
    if (this.bracos.length < 2 || this.pernas.length < 2 || !this.quadril) return;

    const [direita, esquerda] = PUNHOS[p.acao];
    const usa = esquerda ? 2 : 1;
    // So' o rumo: no peixinho a raiz esta' deitada, e a bola nao.
    _frente.set(0, 0, 1).applyQuaternion(this.raiz.quaternion).setY(0).normalize();
    _giro.setFromAxisAngle(_CIMA, Math.atan2(_frente.x, _frente.z));
    _alvos[0].set(...direita).applyQuaternion(_giro).add(p.bola);
    if (esquerda) _alvos[1].set(...esquerda).applyQuaternion(_giro).add(p.bola);

    this.irAtras(p, usa, dt);
    if (p.maos <= 0) return;
    for (let i = 0; i < usa; i++) {
      const braco = this.bracos[i]!;
      const alvo = _alvos[i]!;
      medir(braco);
      alvo.lerpVectors(_p, alvo, p.maos);
      // O cotovelo fica do lado em que estava; braco reto, cai.
      levar(braco, alvo, _jeito.subVectors(_e, _s).addScaledVector(_BAIXO, 0.02));
      if (ESPALMA.has(p.acao)) espalmar(braco.fim, p.bola, p.maos);
    }
  }

  /** O corpo, quando o braco nao alcanca: tomba, vai atras, e a perna acompanha. */
  private irAtras(p: PedidoDeToque, usa: number, dt: number): void {
    _falta.set(0, 0, 0);
    if (p.corpo > 0) {
      for (let i = 0; i < usa; i++) _falta.add(oQueFalta(this.bracos[i]!, _alvos[i]!, p.apoio === 'peixinho', _frente, _novo));
      _falta.multiplyScalar(p.corpo / usa);
    }
    const noChao = p.apoio === 'chao';
    const { x, y, z } = _falta;
    const plano = Math.hypot(x, z);
    const baixo = Math.max(0, -y);

    // Pra bola; e se ela esta' nos pes, pra frente.
    _u.set(x, 0, z).addScaledVector(_frente, baixo * 0.5);
    const angulo = Math.min(noChao ? MAOS.tomba : MAOS.tombaNoAr, plano * 0.8 + baixo * 0.8);
    if (_u.lengthSq() > 1e-8) _u.normalize();
    // O ombro ja' anda so' de o tronco tombar. O resto e' do quadril.
    const andou = Math.sin(angulo) * TRONCO;
    _s.set(x - _u.x * andou, 0, z - _u.z * andou);
    if (_s.length() > MAOS.vai) _s.setLength(MAOS.vai);
    _s.y = clamp(y + TRONCO * (1 - Math.cos(angulo)), noChao ? -MAOS.agacha : -MAOS.noAr, noChao ? MAOS.agacha : MAOS.noAr);
    amaciar(this.foi, _s, dt);
    amaciar(this.tombo, _u.multiplyScalar(angulo), dt);
    if (this.foi.lengthSq() + this.tombo.lengthSq() < 1e-6) return;

    // Na ponta do pe': o calcanhar sobe e o bico fica.
    const calcanhar = noChao ? clamp(this.foi.y, 0, MAOS.naPontaDoPe) : 0;
    if (noChao) {
      for (let i = 0; i < 2; i++) {
        medir(this.pernas[i]!);
        _tornozelos[i]!.copy(_p).setY(_p.y + calcanhar);
        // O joelho sai pra onde saia. Medido agora: o quadril tombado leva a coxa junto.
        _u.subVectors(_p, _s);
        _joelhos[i]!.subVectors(_e, _s);
        _joelhos[i]!.addScaledVector(_u, -_joelhos[i]!.dot(_u) / _u.lengthSq()).addScaledVector(_frente, 0.05);
        if (calcanhar > 0) this.pernas[i]!.fim.quaternion.multiply(_giro.setFromAxisAngle(_LADO, Math.asin(calcanhar / PE)));
      }
    }

    const quadril = this.quadril!;
    quadril.matrixWorld.decompose(_lugar, _tronco, _escala);
    const tombou = this.tombo.length();
    if (tombou > 1e-4) _tronco.premultiply(_giro.setFromAxisAngle(_v.crossVectors(_CIMA, this.tombo).divideScalar(tombou), tombou));
    _lugar.add(this.foi);
    porEmMundo(quadril, _lugar, _tronco);

    if (noChao) {
      // Duas voltas bastam: a primeira acerta a altura, e a segunda o que sobrou dela.
      for (let volta = 0; volta < 2; volta++) {
        _lugar.y += this.oQueAPernaDeixa();
        porEmMundo(quadril, _lugar, _tronco);
      }
      for (let i = 0; i < 2; i++) levar(this.pernas[i]!, _tornozelos[i]!, _joelhos[i]!);
    }
    this.pes.aplicar();
  }

  /**
   * Quanto o quadril tem que descer (negativo) pras duas pernas alcancarem os pes, que ela
   * nao estica; ou subir, com o joelho entrando na areia.
   */
  private oQueAPernaDeixa(): number {
    let desce = 0;
    let sobe = 0;
    for (let i = 0; i < 2; i++) {
      medir(this.pernas[i]!);
      const pe = _alvo.copy(_tornozelos[i]!);
      const coxa = _s.distanceTo(_e);
      const canela = _e.distanceTo(_p);
      const perna = (coxa + canela) * 0.999;
      const teto = pe.y + Math.sqrt(Math.max(0, perna * perna - (_s.x - pe.x) ** 2 - (_s.z - pe.z) ** 2));
      desce = Math.max(desce, _s.y - teto);
      sobe = Math.max(sobe, _tornozelos[i]!.y - ALTURA_DO_TORNOZELO + JOELHO_NA_AREIA - dobrar(_s, pe, _joelhos[i]!, coxa, canela, _novo).y);
    }
    return desce > 0 ? -desce : sobe;
  }
}

/** As tres juntas de um membro, em mundo: `_s`, `_e` e `_p`. */
function medir(m: Membro): void {
  m.meio.updateWorldMatrix(true, false);
  _s.setFromMatrixPosition(m.alto.matrixWorld);
  _e.setFromMatrixPosition(m.meio.matrixWorld);
  _p.copy(m.ponta).applyMatrix4(m.meio.matrixWorld);
}

/**
 * Quanto o ombro teria que andar pra este punho chegar no alvo. No peixinho o braco vai
 * esticado pra frente: a bola entre o ombro e a mao faz o corpo ficar pra tras.
 */
function oQueFalta(braco: Membro, alvo: THREE.Vector3, esticado: boolean, frente: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  medir(braco);
  const alcance = (_s.distanceTo(_e) + _e.distanceTo(_p)) * 0.96;
  out.subVectors(alvo, _s);
  if (esticado) return out.addScaledVector(frente, -alcance);
  const longe = out.length();
  return longe > alcance ? out.multiplyScalar(1 - alcance / longe) : out.set(0, 0, 0);
}

/** Dobra o membro ate' a ponta dele chegar em `alvo`, com a junta do meio pro lado de `jeito`. */
function levar(m: Membro, alvo: THREE.Vector3, jeito: THREE.Vector3): void {
  medir(m);
  dobrar(_s, alvo, jeito, _s.distanceTo(_e), _e.distanceTo(_p), _novo);
  virar(m.alto, _u.subVectors(_e, _s), _v.subVectors(_novo, _s));
  medir(m);
  virar(m.meio, _u.subVectors(_p, _e), _v.subVectors(alvo, _e));
}

/** Os dedos (+Y do punho) pra bola, puxando pra cima: a palma fica atras dela. */
function espalmar(punho: THREE.Object3D, bola: THREE.Vector3, peso: number): void {
  punho.updateWorldMatrix(true, false);
  punho.matrixWorld.decompose(_p, _mundo, _escala);
  _u.copy(_CIMA).applyQuaternion(_mundo);
  _v.subVectors(bola, _p).normalize().addScaledVector(_CIMA, 0.9).normalize();
  virar(punho, _u, _v.lerp(_u, 1 - clamp01(peso)));
}

/** Gira um osso, em mundo, o que leva a direcao `de` ate' `para`. */
function virar(osso: THREE.Object3D, de: THREE.Vector3, para: THREE.Vector3): void {
  osso.parent!.matrixWorld.decompose(_novo, _pai, _escala);
  _mundo.multiplyQuaternions(_pai, osso.quaternion);
  _giro.setFromUnitVectors(de.normalize(), para.normalize());
  osso.quaternion.copy(_pai.invert().multiply(_mundo.premultiply(_giro)));
}

function porEmMundo(osso: THREE.Object3D, lugar: THREE.Vector3, giro: THREE.Quaternion): void {
  osso.parent!.matrixWorld.decompose(_novo, _pai, _escala);
  osso.position.copy(lugar);
  osso.parent!.worldToLocal(osso.position);
  osso.quaternion.copy(_pai.invert()).multiply(giro);
}

function amaciar(v: THREE.Vector3, alvo: THREE.Vector3, dt: number): void {
  v.set(damp(v.x, alvo.x, MAOS.rapidez, dt), damp(v.y, alvo.y, MAOS.rapidez, dt), damp(v.z, alvo.z, MAOS.rapidez, dt));
}
