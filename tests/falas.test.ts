import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FALAS, falaDoParceiro, situacaoDoPonto, type PontoDaDupla } from '../src/match/falas';

const ponto = (p: Partial<PontoDaDupla> = {}): PontoDaDupla =>
  ({ nosso: true, dequem: 'voce', destaque: 'CORTADA!', porUm: null, ...p });

test('o parceiro elogia o que foi seu, e assume o que foi dele', () => {
  assert.equal(situacaoDoPonto(ponto()), 'elogio');
  assert.equal(situacaoDoPonto(ponto({ destaque: 'SUPER CORTADA!' })), 'golaco');
  assert.equal(situacaoDoPonto(ponto({ dequem: 'ele' })), 'dele');
  assert.equal(situacaoDoPonto(ponto({ nosso: false, destaque: null })), 'erroSeu');
  assert.equal(situacaoDoPonto(ponto({ nosso: false, destaque: null, dequem: 'ele' })), 'erroDele');
});

test('cortada que ninguem segurava nao e culpa de ninguem', () => {
  assert.equal(situacaoDoPonto(ponto({ nosso: false, destaque: 'CORTADA!' })), 'tomamos');
  assert.equal(situacaoDoPonto(ponto({ nosso: false, destaque: null, dequem: null })), 'tomamos');
  // E ponto que eles deram nao e' elogio.
  assert.equal(situacaoDoPonto(ponto({ destaque: null })), 'deGraca');
});

test('a bola do set fala mais alto', () => {
  assert.equal(situacaoDoPonto(ponto({ porUm: 'nos' })), 'falta1');
  assert.equal(situacaoDoPonto(ponto({ nosso: false, porUm: 'eles' })), 'segura');
  // Pontuamos, e mesmo assim falta um so' pra eles: o elogio continua valendo.
  assert.equal(situacaoDoPonto(ponto({ porUm: 'eles' })), 'elogio');
});

test('duas vezes seguidas na mesma situacao nao repete a frase', () => {
  for (let vez = 0; vez < 6; vez++) assert.notEqual(falaDoParceiro(ponto(), vez), falaDoParceiro(ponto(), vez + 1));
});

test('toda fala cabe no balao, sem acento', () => {
  for (const falas of Object.values(FALAS)) {
    for (const f of falas) assert.match(f, /^[A-Z0-9' ]{2,20}!$/, f);
  }
});
