import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GravadorDoLance } from '../src/core/rastro';

/**
 * O que estes testes protegem: o rastro mostra o lance que DECIDIU o ponto. Se
 * o anel perder o fim (onde a bola caiu) ou misturar o lance anterior, o
 * jogador ve' um caminho que a bola nao fez — e acredita nele.
 */

test('o rastro vai do primeiro ao ultimo ponto gravado', () => {
  const g = new GravadorDoLance(100);
  for (let i = 0; i < 50; i++) g.gravar(i, 0, 0);
  const out = new Float32Array(10 * 3);
  assert.equal(g.amostrar(10, out), 10);
  assert.equal(out[0], 0);
  assert.equal(out[9 * 3], 49);
});

test('passando da capacidade, fica o fim do caminho, e nao o comeco', () => {
  const g = new GravadorDoLance(20);
  for (let i = 0; i < 50; i++) g.gravar(i, 0, 0);
  const out = new Float32Array(5 * 3);
  g.amostrar(5, out);
  assert.equal(out[0], 30, 'o mais antigo que sobrou');
  assert.equal(out[4 * 3], 49, 'o ultimo e\' onde a bola caiu');
});

test('um toque novo apaga o lance anterior', () => {
  const g = new GravadorDoLance(20);
  for (let i = 0; i < 10; i++) g.gravar(i, 0, 0);
  g.zerar();
  g.gravar(100, 1, 2);
  const out = new Float32Array(6);
  assert.equal(g.amostrar(2, out), 1);
  assert.deepEqual([...out.slice(0, 3)], [100, 1, 2]);
});

test('vazio nao desenha nada', () => {
  assert.equal(new GravadorDoLance(5).amostrar(3, new Float32Array(9)), 0);
});
