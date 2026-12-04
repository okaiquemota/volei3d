import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONTROLE_DE_JOGO } from '../src/config';
import { BOTOES_DO_JOGO, Repetidor, bordas, direcaoDoAnalogico } from '../src/core/controleDeJogo';
import { lerJoystick } from '../src/core/joystick';

/**
 * O que estes testes protegem: o controle passa pelo MESMO caminho do teclado
 * e do joystick de toque. Se o sinal do analogico ou a borda de um botao
 * escorregar, o sintoma e' "o controle esta' estranho", nunca um erro.
 */

test('analogico pra cima anda pra frente (y da Gamepad API e\' pra baixo)', () => {
  const e = lerJoystick(0, -1, 1, CONTROLE_DE_JOGO.zonaMorta);
  assert.ok(Math.abs(e.z - 1) < 1e-9 && Math.abs(e.x) < 1e-9);
});

test('analogico descansando fora do zero nao anda', () => {
  const e = lerJoystick(0.08, -0.1, 1, CONTROLE_DE_JOGO.zonaMorta);
  assert.equal(e.x, 0);
  assert.equal(e.z, 0);
});

test('borda: apertar e soltar aparecem uma vez cada', () => {
  assert.deepEqual(bordas([false, false], [true, false]), { apertados: [0], soltos: [] });
  assert.deepEqual(bordas([true, false], [true, false]), { apertados: [], soltos: [] });
  assert.deepEqual(bordas([true, false], [false, false]), { apertados: [], soltos: [0] });
});

test('os botoes do jogo sao teclas que o jogo ja\' le', () => {
  assert.equal(BOTOES_DO_JOGO[0], 'Space');
  assert.equal(BOTOES_DO_JOGO[7], 'KeyE');
  assert.equal(BOTOES_DO_JOGO[9], 'Escape');
});

test('no menu, a diagonal anda pelo eixo maior', () => {
  assert.equal(direcaoDoAnalogico(0.9, 0.6), 'ArrowRight');
  assert.equal(direcaoDoAnalogico(-0.2, -0.8), 'ArrowUp');
  assert.equal(direcaoDoAnalogico(0.3, 0.3), null);
});

test('segurar a direcao repete no ritmo, e nao a cada quadro', () => {
  const r = new Repetidor();
  let vezes = 0;
  for (let t = 0; t < 1; t += 1 / 60) if (r.passo('ArrowDown', 1 / 60)) vezes++;
  // 1 na hora + repeticoes depois do atraso, no intervalo.
  const esperado = 1 + Math.floor((1 - CONTROLE_DE_JOGO.atrasoDaRepeticao) / CONTROLE_DE_JOGO.intervaloDaRepeticao) + 1;
  assert.ok(vezes >= esperado - 1 && vezes <= esperado, `vezes ${vezes}, esperado ~${esperado}`);
  assert.equal(r.passo(null, 1 / 60), null);
  assert.equal(r.passo('ArrowUp', 1 / 60), 'ArrowUp');
});
