import { test } from 'node:test';
import assert from 'node:assert/strict';

import { IMPACTO } from '../src/config';
import { Impacto, forcaDoGolpe, novoTremor } from '../src/core/impacto';

const Q = 1 / 60;

test('passe nao pesa, cortada cheia pesa tudo', () => {
  assert.equal(forcaDoGolpe(8), 0);
  assert.equal(forcaDoGolpe(IMPACTO.cheio), 1);
  const i = new Impacto();
  i.golpe(8, true);
  assert.equal(i.passo(Q), 1);
  assert.equal(i.tremor(novoTremor()).fov, 0);
});

test('a congelada tira exatamente o tempo prometido, em qualquer taxa de quadros', () => {
  for (const qps of [30, 60, 144]) {
    const i = new Impacto();
    i.golpe(40, true);
    let jogo = 0;
    for (let n = 0; n < qps; n++) jogo += (1 / qps) * i.passo(1 / qps);
    const perdido = 1 - jogo;
    const devia = IMPACTO.congelada * (1 - IMPACTO.escalaDaCongelada);
    assert.ok(Math.abs(perdido - devia) < 1e-6, `${qps} qps perdeu ${perdido.toFixed(4)} s`);
    assert.equal(i.congelando, false);
  }
});

test('o tremor morre sozinho, e o golpe do outro pesa menos', () => {
  const meu = new Impacto();
  const dele = new Impacto();
  assert.ok(meu.golpe(26, true) > dele.golpe(26, false));

  let pico = 0;
  const t = novoTremor();
  for (let n = 0; n < 60; n++) {
    meu.passo(Q);
    meu.tremor(t);
    pico = Math.max(pico, Math.abs(t.giroX), Math.abs(t.giroY));
    assert.ok(Math.abs(t.giroX) <= IMPACTO.giro && Math.abs(t.x) <= IMPACTO.desloca);
  }
  assert.ok(pico > IMPACTO.giro * 0.2, 'o golpe cheio tem que mexer a camera');
  assert.equal(t.giroX, 0);
  assert.ok(t.soco < 0.01);
});

test('a camera lenta do ultimo ponto volta ao normal em rampa, sem tranco', () => {
  const i = new Impacto();
  const { escala, duracao } = IMPACTO.ultimoPonto;
  i.arrastar(escala, duracao);
  let antes = i.passo(Q);
  assert.ok(Math.abs(antes - escala) < 1e-6);
  for (let n = 0; n < 60 * duracao + 5; n++) {
    const agora = i.passo(Q);
    assert.ok(agora >= antes - 1e-6 && agora - antes < 0.08, `pulou de ${antes} pra ${agora}`);
    antes = agora;
  }
  assert.equal(antes, 1);
});
