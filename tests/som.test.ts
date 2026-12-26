import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SOM } from '../src/config';
import {
  Limitador, bipDoSaque, compassoDasPalmas, intensidadeDoQuique, intensidadeDoToque, vibracaoDoToque, volumeDoNivel,
} from '../src/audio/mixagem';

/**
 * O que estes testes protegem:
 *
 * A mixagem erra calada. Um som que toca todo quadro nao quebra nada — ele so'
 * vira um zumbido que faz o jogador desligar o som, e ninguem acha a causa
 * ouvindo. Os dois casos que fariam isso (a bola na malha da rede, que
 * encosta por varios passos seguidos, e o bip do saque, que e' lido todo
 * quadro) tem teste.
 */

test('desligado vale zero, e o resto sobe', () => {
  assert.equal(volumeDoNivel('desligado'), 0);
  assert.ok(volumeDoNivel('baixo') < volumeDoNivel('medio'));
  assert.ok(volumeDoNivel('medio') < volumeDoNivel('alto'));
});

test('passe manso ainda soa, e cortada soa mais', () => {
  const passe = intensidadeDoToque(3);
  const cortada = intensidadeDoToque(24);
  assert.ok(passe >= 0.25, `passe ${passe}`);
  assert.equal(cortada, 1);
  assert.ok(intensidadeDoToque(12) > passe && intensidadeDoToque(12) < cortada);
});

test('bola rolando na areia nao soa; queda de verdade soa', () => {
  assert.equal(intensidadeDoQuique(0.5), 0);
  assert.ok(intensidadeDoQuique(6) > 0);
  assert.ok(intensidadeDoQuique(14) <= 1);
});

test('a bola na rede nao vira metralhadora', () => {
  const l = new Limitador();
  let sons = 0;
  // 30 passos de 1/100 s com a bola encostada na malha.
  for (let i = 0; i < 30; i++) if (l.pode('rede', i / 100)) sons++;
  assert.equal(sons, 1);
  // Tipos diferentes nao se atrapalham.
  assert.ok(l.pode('toque', 0.01));
});

test('o bip do saque toca uma vez por segundo, so nos ultimos tres', () => {
  const bips: number[] = [];
  let antes: number | null = 8;
  for (let t = 8; t > 0; t -= 1 / 60) {
    const b = bipDoSaque(antes, t);
    if (b !== null) bips.push(b);
    antes = t;
  }
  assert.deepEqual(bips, [3, 2, 1]);
  assert.equal(bipDoSaque(null, 2), null);
});

test('as palmas do ponto de jogo apertam o compasso, e nao viram zumbido', () => {
  let antes = Infinity;
  for (let t = 0; t <= 8; t += 0.5) {
    const agora = compassoDasPalmas(t);
    assert.ok(agora <= antes && agora >= SOM.palmas.depressa, `${agora.toFixed(2)} s aos ${t} s`);
    antes = agora;
  }
  assert.equal(antes, SOM.palmas.depressa);
});

test('ataque vibra mais que passe', () => {
  assert.ok(vibracaoDoToque('ataque') > vibracaoDoToque('manchete'));
  assert.equal(vibracaoDoToque('saque'), vibracaoDoToque('cortada'));
  assert.equal(vibracaoDoToque('bloqueio'), vibracaoDoToque('cortada'));
  assert.equal(vibracaoDoToque('largada'), vibracaoDoToque('manchete'));
  assert.ok(vibracaoDoToque('super') > vibracaoDoToque('cortada'));
});
