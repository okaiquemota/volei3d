import { test } from 'node:test';
import assert from 'node:assert/strict';

import { aberturaDoAnel, tempoAteOAlcance } from '../src/core/contato';
import { AI, ANEL, BALL, HIT } from '../src/config';

/**
 * O que estes testes protegem: o anel promete "a hora e' esta". Um anel que
 * fecha cedo, tarde ou pra uma bola que nao vem ensina o tempo errado — e o
 * jogador culpa o proprio dedo.
 */

/** Voo de verdade, a passo fino: em que instante a bola entra no alcance? */
function entradaMedida(p: [number, number, number], v: [number, number, number]): number | null {
  let [x, y, z] = p;
  let [vx, vy, vz] = v;
  const dt = 1 / 1000;
  for (let t = 0; t < 3; t += dt) {
    if (Math.hypot(x, z) <= HIT.reachRadius && y <= HIT.verticalReach && y >= -HIT.lowReach) return t;
    x += vx * dt; y += vy * dt; z += vz * dt;
    vy -= BALL.gravity * dt;
  }
  return null;
}

test('o anel sabe quando a bola chega: bate com o voo passo a passo', () => {
  const lances: Array<[[number, number, number], [number, number, number]]> = [
    [[0, 6, 0.4], [0, 0, 0]],          // cai na cabeca
    [[0.5, 5, 6], [0, 3, -7]],         // arco vindo da rede
    [[0, 2.4, 7], [0, 1, -18]],        // cortada na altura do peito
    [[3, 4, 3], [-3, 2, -3]],          // na diagonal
  ];
  for (const [p, v] of lances) {
    const previsto = tempoAteOAlcance(...p, ...v);
    const medido = entradaMedida(p, v);
    assert.ok(previsto !== null && medido !== null, `${p} / ${v}: ${previsto} x ${medido}`);
    assert.ok(Math.abs(previsto - medido) < 0.01, `${p}: ${previsto.toFixed(3)} x ${medido.toFixed(3)}`);
  }
});

test('bola que nao vem nao acende anel nenhum', () => {
  // Se afastando; passando ao largo; parada longe; caindo a tres metros.
  assert.equal(tempoAteOAlcance(0, 1.5, 4, 0, 0, 8), null);
  assert.equal(tempoAteOAlcance(4, 1.5, 4, 0, 0, -8), null);
  assert.equal(tempoAteOAlcance(3, 1.5, 0, 0, 0, 0), null);
  assert.equal(tempoAteOAlcance(3, 5, 0, 0, 0, 0), null);
  // Chega no corpo, mas ja' enterrada: vai quicar antes.
  assert.equal(tempoAteOAlcance(0, 0.5, 7, 0, -4, -6), null);
});

test('ja no alcance, o tempo e zero', () => {
  assert.equal(tempoAteOAlcance(0.5, 1.2, 0.5, 0, -3, 0), 0);
});

test('correr pra bola fecha o anel mais cedo', () => {
  const parado = tempoAteOAlcance(0, 2, 5, 0, 1, -6)!;
  const correndo = tempoAteOAlcance(0, 2, 5, 0, 1, -6 - 6.5)!;
  assert.ok(correndo < parado, `${correndo} x ${parado}`);
});

test('o anel so fecha: do surgimento ao ponto certo, sem salto na borda', () => {
  assert.equal(aberturaDoAnel(-1, null), null);
  assert.equal(aberturaDoAnel(-1, ANEL.antecedencia + 0.01), null);
  assert.equal(aberturaDoAnel(-1, ANEL.antecedencia), 1);
  let antes = 1;
  for (let t = ANEL.antecedencia; t >= 0; t -= 0.05) {
    const a = aberturaDoAnel(-1, t)!;
    assert.ok(a <= antes + 1e-9);
    antes = a;
  }
  // Na ponta do braco os dois trechos se encontram.
  assert.ok(Math.abs(aberturaDoAnel(-1, 0)! - aberturaDoAnel(0, 0)!) < 1e-9);
  // Fechado exatamente quando o toque sai limpo.
  assert.equal(aberturaDoAnel(AI.qualidadeParaBater, 0), 0);
  assert.equal(aberturaDoAnel(1, 0), 0);
});
