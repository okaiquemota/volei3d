import { test } from 'node:test';
import assert from 'node:assert/strict';

import { INTERVALO, escolherDica, textoDaDica, type EstadoDoLance, type IdDaDica } from '../src/core/dicas';

/**
 * O que estes testes protegem: uma dica que aparece toda partida, ou duas no
 * mesmo lance, ensina o jogador a ignorar dicas. Nada quebra na tela — elas so'
 * param de ser lidas.
 */

const lance = (p: Partial<EstadoDoLance> = {}): EstadoDoLance => ({
  rallyVivo: true, sacando: false, bolaNoMeuLado: false, meusToques: 0,
  barraDeToque: false, carregando: false, acabouDeQueimar: false, pontosPerdidos: 0, ...p,
});
const nenhuma = new Set<IdDaDica>();

test('bola vindo pro meu lado ensina o passe e o ataque', () => {
  assert.equal(escolherDica(lance({ bolaNoMeuLado: true }), nenhuma, Infinity), 'bolaVindo');
});

test('dica vista nao volta', () => {
  assert.equal(escolherDica(lance({ bolaNoMeuLado: true }), new Set(['bolaVindo'] as const), Infinity), null);
});

test('uma de cada vez: perto da anterior, nada aparece', () => {
  assert.equal(escolherDica(lance({ bolaNoMeuLado: true }), nenhuma, INTERVALO - 0.1), null);
  assert.equal(escolherDica(lance({ bolaNoMeuLado: true }), nenhuma, INTERVALO + 0.1), 'bolaVindo');
});

test('o que acabou de acontecer passa na frente', () => {
  const e = lance({ bolaNoMeuLado: true, barraDeToque: true, acabouDeQueimar: true });
  assert.equal(escolherDica(e, nenhuma, Infinity), 'queimou');
});

test('no saque nao se ensina rally', () => {
  assert.equal(escolherDica(lance({ sacando: true, carregando: true, bolaNoMeuLado: true }), nenhuma, Infinity), null);
});

test('terceiro toque avisa que tem que passar', () => {
  const vistas = new Set<IdDaDica>(['bolaVindo']);
  assert.equal(escolherDica(lance({ bolaNoMeuLado: true, meusToques: 2 }), vistas, Infinity), 'terceiroToque');
});

test('os poderes chegam depois de perder pontos, um de cada vez', () => {
  const fora = lance({ rallyVivo: false });
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 0 }, nenhuma, Infinity), null);
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 1 }, nenhuma, Infinity), 'mergulho');
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 2 }, new Set(['mergulho'] as const), Infinity), 'lento');
});

test('o texto fala a tecla que o jogador escolheu', () => {
  const t = textoDaDica('mergulho', 'teclado', (a) => (a === 'mergulho' ? 'J' : '?'));
  assert.ok(t.includes(' J '), t);
  assert.ok(textoDaDica('bolaVindo', 'toque', () => '?').startsWith('TOQUE NA QUADRA'));
});
