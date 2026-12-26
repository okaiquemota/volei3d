import { test } from 'node:test';
import assert from 'node:assert/strict';

import { aberturaDoAnel, anelDaHora, horaDoToque, tempoAteOAlcance, type Faixa, type Hora } from '../src/core/contato';
import { AI, ANEL, BALL, CONTATO, HIT, TOQUE } from '../src/config';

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

test('a bola que sobe e volta conta na volta: ninguem pega o passe na subida', () => {
  // Um metro acima da cabeca e subindo: entra no alcance depois do alto, e nao agora.
  const t = tempoAteOAlcance(0.3, 1.5, 0.3, 0, 8, 0)!;
  const y = 1.5 + 8 * t - (BALL.gravity * t * t) / 2;
  assert.ok(Math.abs(y - HIT.verticalReach) < 0.01 && 8 - BALL.gravity * t < 0, `a ${y.toFixed(2)} m, subindo a ${(8 - BALL.gravity * t).toFixed(1)}`);
  // A que nem passa da mao se pega agora mesmo.
  assert.equal(tempoAteOAlcance(0.3, 1.5, 0.3, 0, 2, 0), 0);
});

const hora = (
  p: [number, number, number], v: [number, number, number], corrida: [number, number] = [0, 0], alta: Faixa = CONTATO.levantar,
): Hora | null => horaDoToque(...p, ...v, ...corrida, alta, { em: 0, x: 0, y: 0, z: 0 });

test('a bola mansa se pega na testa, a dura na plataforma, e o ataque de pe no alto', () => {
  const passe = hora([0.2, 5, 0.2], [0, 0, 0])!;
  assert.ok(passe.y >= CONTATO.levantar[0] - 0.02 && passe.y <= CONTATO.levantar[1] + 0.02, `passe a ${passe.y.toFixed(2)} m`);

  // Cortada chegando rasa: passa da mao alta a mais de um metro do corpo, e chega nele pela cintura.
  const cortada = hora([0, 2.6, 7], [0, -2, -20])!;
  assert.ok(cortada.y < HIT.bumpMaxHeight, `cortada pega a ${cortada.y.toFixed(2)} m`);
  assert.ok(Math.hypot(cortada.x, cortada.z) < HIT.reachRadius * TOQUE.zonaLimpa, 'na ponta do braco');

  const ataque = hora([0.2, 5, 0.2], [0, 0, 0], [0, 0], CONTATO.atacar)!;
  assert.ok(ataque.y > passe.y + 0.15, `ataque a ${ataque.y.toFixed(2)}, passe a ${passe.y.toFixed(2)}`);
  assert.ok(ataque.em < passe.em, 'mais alto e mais cedo');
});

/**
 * A hora prometida nao anda. O anel fecha contando com ela, e o clique ja' foi dado: se
 * o "melhor momento" fosse empurrado pra frente a cada quadro, a bola cairia no chao
 * esperando.
 */
test('a hora do toque e a mesma vista de longe e de perto', () => {
  for (const [p, v] of [
    [[0.4, 4.5, 3], [0, 3, -3]],
    [[0, 2.5, 8], [0, -1, -17]],
    [[-0.6, 3.5, 0.5], [0.3, 1, -0.2]],
  ] as Array<[[number, number, number], [number, number, number]]>) {
    const [x, y, z] = p;
    const [vx, vy, vz] = v;
    const primeira = hora(p, v)!.em;
    for (let t = 0; t < primeira - 0.02; t += 1 / 60) {
      const h = hora([x + vx * t, y + vy * t - (BALL.gravity * t * t) / 2, z + vz * t], [vx, vy - BALL.gravity * t, vz])!;
      assert.ok(Math.abs(t + h.em - primeira) < 0.025, `${p}: aos ${t.toFixed(2)} s a hora virou ${(t + h.em).toFixed(3)} (era ${primeira.toFixed(3)})`);
    }
  }
});

test('correndo pra bola, a hora conta com quem para embaixo dela', () => {
  // A bola cai a dois metros, e eu chego la' antes: parado ela nao e' minha.
  assert.equal(hora([0, 4, 2.2], [0, 0, 0]), null);
  const h = hora([0, 4, 2.2], [0, 0, 0], [0, 6.5])!;
  assert.ok(Math.hypot(h.x, h.z) < 0.1, `passou reto por ela: ${h.z.toFixed(2)}`);
});

test('o anel do chao fecha no toque, e ja esta fechado no quadro do clique', () => {
  assert.equal(anelDaHora(ANEL.antecedencia + 0.01), null);
  assert.equal(anelDaHora(ANEL.antecedencia), 1);
  assert.equal(anelDaHora(ANEL.agora), 0);
  assert.equal(anelDaHora(0), 0);
  let antes = 1;
  for (let t = ANEL.antecedencia; t >= 0; t -= 0.02) {
    const a = anelDaHora(t)!;
    assert.ok(a <= antes + 1e-9);
    antes = a;
  }
});

test('no ar o anel so fecha: do surgimento ao ponto certo, sem salto na borda', () => {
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
