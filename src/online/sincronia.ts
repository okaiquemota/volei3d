import * as THREE from 'three';
import type { Athlete } from '../players/Athlete';
import type { EstadoVisivelDoMotor } from '../players/Motor';
import type { Court } from '../world/Court';
import { A, ACOES, LEITURAS, TAMANHO_DO_ATLETA } from './protocolo';

/**
 * Atleta <-> vetor do fio, nos dois sentidos, em espaco LOCAL da quadra.
 *
 * Local, e nao mundo, pela regra do projeto (ver CLAUDE.md, "Espaco local da
 * quadra"): a quadra do anfitriao e a do visitante nao precisam ser a mesma
 * quadra da praia. Posicao passa por `paraLocal`/`paraMundo`; velocidade e
 * rumo GIRAM (`applyQuaternion`) e nunca passam por `transformDirection`, que
 * normalizaria uma corrida a 6 m/s pra 1 m/s sem avisar ninguem.
 */

const _e: EstadoVisivelDoMotor = {
  posicao: new THREE.Vector3(),
  velocidadeHorizontal: new THREE.Vector3(),
  velocidadeVertical: 0,
  frente: new THREE.Vector3(),
  noChao: true,
  voando: false,
  levantar: 0,
  pouso: 99,
  vooAnterior: 0,
  deitado: 0,
};
const _v = new THREE.Vector3();

export function fotografarAtleta(a: Athlete, court: Court, out: number[] = new Array<number>(TAMANHO_DO_ATLETA)): number[] {
  a.motor.copiarVisivel(_e);
  court.paraLocal(_e.posicao, _v);
  out[A.px] = _v.x; out[A.py] = _v.y; out[A.pz] = _v.z;
  _v.copy(_e.velocidadeHorizontal).applyQuaternion(court.quaternionInv);
  out[A.vhx] = _v.x; out[A.vhz] = _v.z;
  out[A.vv] = _e.velocidadeVertical;
  _v.copy(_e.frente).applyQuaternion(court.quaternionInv);
  out[A.fx] = _v.x; out[A.fz] = _v.z;
  out[A.chao] = _e.noChao ? 1 : 0;
  out[A.voo] = _e.voando ? 1 : 0;
  out[A.levantar] = _e.levantar;
  out[A.pouso] = Math.min(_e.pouso, 99);
  out[A.vooAnterior] = _e.vooAnterior;
  out[A.deitado] = _e.deitado;
  out[A.sacando] = a.sacando ? 1 : 0;
  out[A.toques] = a.hitter.toques;
  out[A.acao] = a.hitter.ultimaAcao ? ACOES.indexOf(a.hitter.ultimaAcao) : -1;
  out[A.colocado] = a.motor.colocacoes;
  out[A.qualidade] = a.hitter.ultimaQualidade;
  out[A.leitura] = a.hitter.ultimaLeitura ? LEITURAS.indexOf(a.hitter.ultimaLeitura) : -1;
  out[A.velocidade] = a.hitter.ultimaVelocidade;
  out[A.energia] = a.energia;
  return out;
}

/** Tudo de um vetor de atleta no atleta: o corpo (`aplicarCorpo`) e o resto (`aplicarDiscreto`). */
export function aplicarAtleta(v: readonly number[], a: Athlete, court: Court): void {
  aplicarCorpo(v, a, court);
  aplicarDiscreto(v, a);
}

/**
 * So' o que o `Motor` mostra: onde, pra onde, no ar, deitado. E' o que o
 * anfitriao aceita do visitante — saque, toques e gesto sao decisao da
 * partida, e o visitante nao manda neles.
 */
export function aplicarCorpo(v: readonly number[], a: Athlete, court: Court): void {
  court.paraMundo(_e.posicao.set(v[A.px]!, v[A.py]!, v[A.pz]!), _e.posicao);
  _e.velocidadeHorizontal.set(v[A.vhx]!, 0, v[A.vhz]!).applyQuaternion(court.quaternion);
  _e.velocidadeVertical = v[A.vv]!;
  _e.frente.set(v[A.fx]!, 0, v[A.fz]!).applyQuaternion(court.quaternion);
  _e.noChao = v[A.chao] === 1;
  _e.voando = v[A.voo] === 1;
  _e.levantar = v[A.levantar]!;
  _e.pouso = v[A.pouso]!;
  _e.vooAnterior = v[A.vooAnterior]!;
  _e.deitado = v[A.deitado]!;
  a.motor.definirVisivel(_e);
}

/** O que a partida decide sobre o atleta: sacando, quantos toques, o ultimo gesto, como ele saiu, a energia. */
export function aplicarDiscreto(v: readonly number[], a: Athlete): void {
  a.sacando = v[A.sacando] === 1;
  a.hitter.toques = v[A.toques]!;
  a.hitter.ultimaAcao = ACOES[v[A.acao]!] ?? null;
  a.hitter.ultimaQualidade = v[A.qualidade]!;
  a.hitter.ultimaLeitura = LEITURAS[v[A.leitura]!] ?? null;
  a.hitter.ultimaVelocidade = v[A.velocidade]!;
  a.energia = v[A.energia]!;
}

/** Ponto de mundo -> par local (x, z) do fio. */
export function pontoParaFio(p: THREE.Vector3, court: Court): [number, number] {
  court.paraLocal(p, _v);
  return [_v.x, _v.z];
}

/** Direcao de mundo -> par local (x, z) do fio. Gira, nao translada. */
export function direcaoParaFio(d: THREE.Vector3, court: Court): [number, number] {
  _v.copy(d).applyQuaternion(court.quaternionInv);
  return [_v.x, _v.z];
}
