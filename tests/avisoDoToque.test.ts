import { test } from 'node:test';
import assert from 'node:assert/strict';

import { avisoDoToque, type ToqueVisto } from '../src/ui/avisoDoToque';

/**
 * O que estes testes protegem: cabe um aviso so' do lado do atleta, e o errado
 * manda consertar a coisa errada. Quem ganha de quem e' a regra inteira.
 */

const toque = (p: Partial<ToqueVisto> = {}): ToqueVisto => ({
  acao: 'manchete', qualidade: 0.9, leitura: null, velocidade: 10, ...p,
});
const texto = (p: Partial<ToqueVisto>): string => avisoDoToque(toque(p)).texto;

test('queimou vence tudo: a bola nem saiu como golpe', () => {
  for (const acao of ['manchete', 'cortada', 'super', 'largada'] as const) {
    assert.equal(texto({ acao, qualidade: 0.05, leitura: 'zona' }), 'QUEIMOU');
  }
});

test('num ataque quem fala e a barra, com a velocidade de verdade', () => {
  const a = avisoDoToque(toque({ acao: 'cortada', leitura: 'zona', qualidade: 0.5, velocidade: 20 }));
  assert.equal(a.texto, 'NO PONTO!');
  assert.equal(a.detalhe, '72 KM/H');
  // NA PONTA mandaria consertar a posicao; o que errou foi o dedo.
  assert.equal(texto({ acao: 'ataque', leitura: 'passou', qualidade: 0.3 }), 'PASSOU DO PONTO');
  assert.equal(texto({ acao: 'saque', leitura: 'cedo' }), 'CEDO');
});

test('jogada se apresenta pelo nome', () => {
  assert.equal(avisoDoToque(toque({ acao: 'super', leitura: 'zona', velocidade: 30 })).detalhe, '108 KM/H');
  assert.equal(texto({ acao: 'super', leitura: 'zona' }), 'SUPER!');
  assert.equal(texto({ acao: 'largada' }), 'LARGOU');
  assert.notEqual(texto({ acao: 'bloqueio', qualidade: 1 }), texto({ acao: 'bloqueio', qualidade: 0.5 }));
  // A viagem so' tem nome no ponto: fora dele o que ensina e' a leitura.
  assert.equal(texto({ acao: 'viagem', leitura: 'zona' }), 'VIAGEM!');
  assert.equal(texto({ acao: 'viagem', leitura: 'cedo' }), 'CEDO');
});

test('no passe fala o contato, em tres degraus', () => {
  assert.equal(texto({ qualidade: 0.2 }), 'NA PONTA');
  assert.equal(texto({ qualidade: 0.5 }), 'BOM');
  assert.equal(texto({ qualidade: 0.9 }), 'PERFEITO');
});
