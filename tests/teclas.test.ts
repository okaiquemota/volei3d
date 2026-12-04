import { test } from 'node:test';
import assert from 'node:assert/strict';

import { definir, nomeDaTecla, reservada, teclaDa, traduzir, validarMapa } from '../src/core/teclas';

/**
 * O que estes testes protegem: trocar uma tecla que nao "solta" a velha, ou
 * que deixa duas acoes na mesma tecla, nao quebra nada visivel — o jogador so'
 * descobre no meio do rally que o Espaco ainda pula, ou que o mergulho sumiu.
 */

test('sem troca nenhuma, cada tecla e\' ela mesma', () => {
  assert.equal(traduzir('Space', {}), 'Space');
  assert.equal(traduzir('KeyE', {}), 'KeyE');
  assert.equal(traduzir('ArrowUp', {}), 'ArrowUp');
});

test('a tecla nova faz a acao, e a velha para de fazer', () => {
  const m = definir({}, 'pular', 'KeyJ');
  assert.equal(traduzir('KeyJ', m), 'Space');
  assert.equal(traduzir('Space', m), null);
});

test('dar a uma acao a tecla de outra troca as duas', () => {
  const m = definir({}, 'pular', 'KeyC');
  assert.equal(teclaDa(m, 'pular'), 'KeyC');
  assert.equal(teclaDa(m, 'mergulho'), 'Space', 'o mergulho ficou com a tecla que o pulo largou');
  assert.equal(traduzir('KeyC', m), 'Space');
  assert.equal(traduzir('Space', m), 'KeyC');
});

test('os dois SHIFT valem a camera lenta, mesmo trocada de volta', () => {
  assert.equal(traduzir('ShiftRight', {}), 'ShiftLeft');
  const m = definir(definir({}, 'lento', 'KeyV'), 'lento', 'ShiftLeft');
  assert.deepEqual(m, {});
});

test('voltar ao padrao deixa o mapa vazio', () => {
  const m = definir(definir({}, 'tocar', 'KeyJ'), 'tocar', 'KeyE');
  assert.deepEqual(m, {});
});

test('save mexido a mao: acao desconhecida e tecla reservada caem fora', () => {
  const m = validarMapa({ pular: 'Escape', voar: 'KeyV', tocar: 'KeyJ', levantar: 7 });
  assert.deepEqual(m, { tocar: 'KeyJ' });
  assert.ok(reservada('F3') && reservada('Tab') && !reservada('KeyJ'));
});

test('o nome na tela', () => {
  assert.equal(nomeDaTecla('KeyJ'), 'J');
  assert.equal(nomeDaTecla('Space'), 'ESPACO');
  assert.equal(nomeDaTecla('Digit4'), '4');
});
