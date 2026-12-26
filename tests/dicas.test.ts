import { test } from 'node:test';
import assert from 'node:assert/strict';

import { INTERVALO, escolherDica, textoDaDica, type EstadoDoLance, type IdDaDica } from '../src/core/dicas';

/**
 * O que estes testes protegem: uma dica que aparece toda partida, ou duas no
 * mesmo lance, ensina o jogador a ignorar dicas. Nada quebra na tela — elas so'
 * param de ser lidas.
 */

const lance = (p: Partial<EstadoDoLance> = {}): EstadoDoLance => ({
  rallyVivo: true, sacando: false, bolaMinha: false, meusToques: 0,
  anelNaBola: false, carregando: false, acabouDeQueimar: false, pontosPerdidos: 0,
  meusSaques: 0, superPronta: false, fuiBloqueado: false, emDupla: false, parceiroLevanta: false, ...p,
});
const nenhuma = new Set<IdDaDica>();

test('bola vindo pro meu lado ensina o passe e o ataque', () => {
  assert.equal(escolherDica(lance({ bolaMinha: true }), nenhuma, Infinity), 'bolaVindo');
});

test('dica vista nao volta', () => {
  assert.equal(escolherDica(lance({ bolaMinha: true }), new Set(['bolaVindo'] as const), Infinity), null);
});

test('uma de cada vez: perto da anterior, nada aparece', () => {
  assert.equal(escolherDica(lance({ bolaMinha: true }), nenhuma, INTERVALO - 0.1), null);
  assert.equal(escolherDica(lance({ bolaMinha: true }), nenhuma, INTERVALO + 0.1), 'bolaVindo');
});

test('o que acabou de acontecer passa na frente', () => {
  const e = lance({ bolaMinha: true, anelNaBola: true, acabouDeQueimar: true });
  assert.equal(escolherDica(e, nenhuma, Infinity), 'queimou');
});

test('no saque nao se ensina rally', () => {
  assert.equal(escolherDica(lance({ sacando: true, carregando: true, bolaMinha: true }), nenhuma, Infinity), null);
});

test('terceiro toque avisa que tem que passar', () => {
  const vistas = new Set<IdDaDica>(['bolaVindo']);
  assert.equal(escolherDica(lance({ bolaMinha: true, meusToques: 2 }), vistas, Infinity), 'terceiroToque');
});

test('em dupla a dica fala com quem tem a bola', () => {
  const dupla = (p: Partial<EstadoDoLance>): EstadoDoLance => lance({ emDupla: true, ...p });
  const sabeTocar = new Set<IdDaDica>(['bolaVindo']);
  // A bola do parceiro nao e' assunto: a dica mandaria clicar numa bola que nao e' sua.
  assert.equal(escolherDica(dupla({ bolaMinha: false, meusToques: 2 }), nenhuma, Infinity), null);
  assert.equal(escolherDica(dupla({ bolaMinha: true, meusToques: 1 }), sabeTocar, Infinity), 'levante');
  assert.equal(escolherDica(dupla({ parceiroLevanta: true, meusToques: 1 }), sabeTocar, Infinity), 'corra');
  // Sozinho, o segundo toque e' seu de qualquer jeito.
  assert.equal(escolherDica(lance({ bolaMinha: true, meusToques: 1 }), sabeTocar, Infinity), null);
});

test('a regra da dupla vem na primeira folga, e so em dupla', () => {
  const folga = lance({ rallyVivo: false });
  assert.equal(escolherDica({ ...folga, emDupla: true }, nenhuma, Infinity), 'dupla');
  assert.equal(escolherDica(folga, nenhuma, Infinity), null);
});

test('os poderes chegam depois de perder pontos, um de cada vez', () => {
  const fora = lance({ rallyVivo: false });
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 0 }, nenhuma, Infinity), null);
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 1 }, nenhuma, Infinity), 'mergulho');
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 2 }, new Set(['mergulho'] as const), Infinity), 'lento');
});

test('as jogadas se ensinam quando ha o que fazer com elas', () => {
  // O segundo saque em diante; no primeiro o assunto e' sacar.
  const sacando = lance({ rallyVivo: false, sacando: true });
  assert.equal(escolherDica(sacando, nenhuma, Infinity), null);
  assert.equal(escolherDica({ ...sacando, meusSaques: 1 }, nenhuma, Infinity), 'viagem');

  const fora = lance({ rallyVivo: false });
  assert.equal(escolherDica({ ...fora, superPronta: true, pontosPerdidos: 4 }, nenhuma, Infinity), 'super');
  assert.equal(escolherDica({ ...fora, fuiBloqueado: true }, nenhuma, Infinity), 'largada');
  const sabeDefender = new Set(['mergulho', 'lento'] as const);
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 3 }, sabeDefender, Infinity), 'bloqueio');
  assert.equal(escolherDica({ ...fora, pontosPerdidos: 5 }, new Set([...sabeDefender, 'bloqueio'] as const), Infinity), 'largada');
  // No meio do rally ninguem le' sobre bloqueio.
  assert.equal(escolherDica(lance({ superPronta: true, fuiBloqueado: true, pontosPerdidos: 9 }), nenhuma, Infinity), null);
});

test('o texto fala a tecla que o jogador escolheu', () => {
  const t = textoDaDica('mergulho', 'teclado', (a) => (a === 'mergulho' ? 'J' : '?'));
  assert.ok(t.includes(' J '), t);
  assert.ok(textoDaDica('bolaVindo', 'toque', () => '?').startsWith('TOQUE NA QUADRA'));
  // No dedo nao ha' botao direito.
  assert.ok(textoDaDica('largada', 'teclado', () => 'R').includes('BOTAO DIREITO OU R'));
  assert.ok(!textoDaDica('largada', 'toque', () => 'LARGAR').includes('DIREITO'));
});
