import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  A, BufferDeFotos, TAMANHO_DO_ATLETA, gerarCodigo, interpolar, lerCodigo, lerMensagem, type Foto,
} from '../src/online/protocolo';

/**
 * O que estes testes protegem: o visitante desenha o que o fio diz. Uma foto
 * aceita sem conferir trava o jogo dele (um campo que falta vira NaN e o
 * atleta some); uma interpolacao que mistura o discreto mostra o atleta
 * sacando e correndo ao mesmo tempo.
 */

const atleta = (x: number, toques = 0): number[] => {
  const v = new Array<number>(TAMANHO_DO_ATLETA).fill(0);
  v[A.px] = x; v[A.toques] = toques; v[A.chao] = 1;
  return v;
};
const foto = (t: number, x: number, extra: Partial<Foto> = {}): Foto => ({
  t, b: [x, 1, 0], bv: [0, 0, 0], bp: false, home: atleta(x), away: atleta(-x), pl: [0, 0], sq: 'home', e: 'rally',
  rs: null, cg: [-1, false, false], jt: -1, sn: [0, 0, 0], pv: 15, ...extra,
});

test('codigo da sala: 4 letras sem I nem O, e a leitura aceita minuscula e espaco', () => {
  for (let i = 0; i < 50; i++) {
    const c = gerarCodigo();
    assert.match(c, /^[A-HJ-NP-Z]{4}$/);
  }
  assert.equal(lerCodigo(' abcd '), 'ABCD');
  assert.equal(lerCodigo('AB1D'), null);
  assert.equal(lerCodigo('ABC'), null);
  assert.equal(lerCodigo('OIAB'), null);
});

test('mensagem estranha nao entra: JSON quebrado, tipo desconhecido, campo faltando', () => {
  assert.equal(lerMensagem('{'), null);
  assert.equal(lerMensagem('{"tipo":"hackear"}'), null);
  const f = foto(1, 0) as unknown as Record<string, unknown>;
  delete f.b;
  assert.equal(lerMensagem(JSON.stringify({ tipo: 'foto', foto: f })), null);
  assert.ok(lerMensagem(JSON.stringify({ tipo: 'foto', foto: foto(1, 0) })));
});

test('comando de fora nao corre mais rapido que o jogo deixa', () => {
  const m = lerMensagem(JSON.stringify({ tipo: 'comando', comando: { d: [3, 4], m: null, tq: false, fc: false, n: [0, 0, 0] } }));
  assert.ok(m && m.tipo === 'comando');
  if (m && m.tipo === 'comando') assert.ok(Math.abs(Math.hypot(...m.comando.d) - 1) < 1e-9);
  assert.equal(lerMensagem(JSON.stringify({ tipo: 'comando', comando: { d: [NaN, 0], m: null, tq: false, fc: false, n: [0, 0, 0] } })), null);
});

test('a posicao interpola, o discreto vem da foto mais perto', () => {
  const a = foto(0, 0);
  const b = foto(1, 10);
  b.home[A.toques] = 3;
  const meio = interpolar(a, b, 0.25);
  assert.equal(meio.home[A.px], 2.5);
  assert.equal(meio.b[0], 2.5);
  assert.equal(meio.home[A.toques], 0, 'antes da metade, ainda a foto de antes');
  assert.equal(interpolar(a, b, 0.75).home[A.toques], 3);
});

test('bola que vai pra mao do sacador salta, nao voa', () => {
  const a = foto(0, 0);
  const b = foto(1, 10, { bp: true });
  assert.equal(interpolar(a, b, 0.3).b[0], 0);
  assert.equal(interpolar(a, b, 0.7).b[0], 10);
});

test('o buffer amostra entre fotos, descarta a fora de ordem e nao extrapola', () => {
  const buf = new BufferDeFotos();
  buf.inserir(foto(1, 0));
  buf.inserir(foto(2, 10));
  buf.inserir(foto(1.5, 99)); // chegou atrasada: fora
  assert.equal(buf.amostrar(1.5)!.home[A.px], 5);
  assert.equal(buf.amostrar(0)!.home[A.px], 0);
  assert.equal(buf.amostrar(9)!.home[A.px], 10);
});

import * as THREE from 'three';
import { Court } from '../src/world/Court';
import { EntradaRemota } from '../src/online/EntradaRemota';

test('entrada remota: o contador que sobe vira UM aperto, e o primeiro comando so\' marca', () => {
  const e = new EntradaRemota(new Court());
  const cmd = (pulos: number, tq = false) => ({ d: [0, 0] as [number, number], m: null, tq, fc: false, n: [pulos, 0, 0] as [number, number, number] });
  e.receber(cmd(5));
  assert.equal(e.wasPressed('Space'), false, 'chegar com contador alto nao pula');
  e.receber(cmd(6));
  assert.equal(e.wasPressed('Space'), true);
  e.fimDoQuadro();
  assert.equal(e.wasPressed('Space'), false, 'vale um quadro so');
  e.receber(cmd(6));
  assert.equal(e.wasPressed('Space'), false, 'comando repetido nao pula de novo');
  e.receber(cmd(6, true));
  assert.equal(e.isDown('KeyE'), true, 'segurar o toque vem no estado');
});

test('entrada remota: direcao e mira em espaco local viram mundo pela quadra de quem simula', () => {
  const quadra = new Court(new THREE.Vector3(26, 0, 0), Math.PI / 2);
  const e = new EntradaRemota(quadra);
  e.receber({ d: [0, 1], m: [1, 2], tq: false, fc: false, n: [0, 0, 0] });
  const d = e.direcao(new THREE.Vector3());
  assert.ok(Math.abs(d.length() - 1) < 1e-9, 'girar nao muda o tamanho da direcao');
  const m = new THREE.Vector3();
  assert.equal(e.mira(m), true);
  const volta = quadra.paraLocal(m, new THREE.Vector3());
  assert.ok(Math.abs(volta.x - 1) < 1e-6 && Math.abs(volta.z - 2) < 1e-6);
});

import { Motor } from '../src/players/Motor';
import { aplicarAtleta, fotografarAtleta } from '../src/online/sincronia';
import type { Athlete } from '../src/players/Athlete';

test('atleta vai e volta pelo fio entre DUAS quadras diferentes, e chega no mesmo lugar dela', () => {
  // O anfitriao joga numa quadra girada e deslocada; o visitante desenha noutra.
  const deLa = new Court(new THREE.Vector3(26, 0, -4), Math.PI / 3);
  const daqui = new Court(new THREE.Vector3(-10, 0, 7), -Math.PI / 5);
  const livre = (p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 => out.copy(p);
  const fingir = (m: Motor) => ({ motor: m, sacando: true, hitter: { toques: 7, ultimaAcao: 'cortada' } }) as unknown as Athlete;

  const original = new Motor(livre);
  original.colocarEm(deLa.paraMundo(new THREE.Vector3(1.5, 0, -3)), new THREE.Vector3(1, 0, 0).applyQuaternion(deLa.quaternion));
  original.moverPara(new THREE.Vector3(0, 0, 1).applyQuaternion(deLa.quaternion));
  for (let i = 0; i < 30; i++) original.update(1 / 60);

  const fio = JSON.parse(JSON.stringify(fotografarAtleta(fingir(original), deLa))) as number[];
  const copia = fingir(new Motor(livre));
  aplicarAtleta(fio, copia, daqui);

  const localOriginal = deLa.paraLocal(original.posicao, new THREE.Vector3());
  const localCopia = daqui.paraLocal(copia.motor.posicao, new THREE.Vector3());
  assert.ok(localOriginal.distanceTo(localCopia) < 1e-6, 'mesmo ponto da quadra');
  assert.ok(Math.abs(original.velocidadeHorizontal.length() - copia.motor.velocidadeHorizontal.length()) < 1e-6,
    'a velocidade gira e nao encolhe');
  assert.equal(copia.sacando, true);
  assert.equal(copia.hitter.toques, 7);
  assert.equal(copia.hitter.ultimaAcao, 'cortada');
});
