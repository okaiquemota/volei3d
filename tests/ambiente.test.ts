import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AMBIENTES } from '../src/config';
import {
  HORAS, ambienteNaHora, andarAHora, caberNaSombra, direcaoNoCeu, horaDoPlacar, lerReceita, novoAmbiente,
} from '../src/world/ambiente';

/**
 * O que estes testes protegem: a hora do dia muda no meio do set, com gente
 * jogando. Nada aqui quebra alto — a luz so' fica errada — entao o que tem
 * regra e' conferido em numero.
 */

test('a hora inteira e a receita inteira, sem mistura', () => {
  const a = novoAmbiente();
  const b = novoAmbiente();
  HORAS.forEach((nome, i) => {
    ambienteNaHora(i, a);
    lerReceita(nome, b);
    for (const [c, cor] of Object.entries(b.cores)) assert.equal(a.cores[c as keyof typeof a.cores].getHex(), cor.getHex(), `${nome}: ${c}`);
    for (const [v, x] of Object.entries(b.valores)) assert.ok(Math.abs(a.valores[v as keyof typeof a.valores] - x) < 1e-9, `${nome}: ${v}`);
  });
  // Fora da faixa fica na ponta, em vez de inventar uma hora.
  assert.equal(ambienteNaHora(-3, a).cores.luz.getHex(), AMBIENTES.dia.cores.luz);
  assert.equal(ambienteNaHora(99, a).cores.luz.getHex(), AMBIENTES.noite.cores.luz);
});

/**
 * Do crepusculo pra noite quem ilumina troca. A direcao da luz so' pode pular
 * com a luz apagada: senao as sombras saltam na frente do jogador.
 */
test('o sol apaga antes de o refletor acender de outro lado', () => {
  const a = novoAmbiente();
  let antes: number | null = null;
  let pulos = 0;
  for (let t = 0; t <= 3; t += 0.002) {
    ambienteNaHora(t, a);
    const az = a.valores.luzAzimute;
    if (t > 1 && antes !== null && Math.abs(az - antes) > 2) {
      pulos++;
      assert.ok(a.valores.forcaDaLuz < 0.05, `a luz pulou de lado com forca ${a.valores.forcaDaLuz.toFixed(2)}`);
    }
    antes = az;
  }
  assert.equal(pulos, 1);
});

/** Escuro demais nao e' clima, e' nao ver a bola. Somando as duas luzes, sempre ha' com que jogar. */
test('em nenhuma hora a quadra fica no escuro', () => {
  const a = novoAmbiente();
  for (let t = 0; t <= 3; t += 0.01) {
    ambienteNaHora(t, a);
    const luz = a.valores.forcaDaLuz * Math.sin(THREE.MathUtils.degToRad(a.valores.luzAltura)) + a.valores.preenchimento;
    assert.ok(luz > 0.95, `hora ${t.toFixed(2)}: luz ${luz.toFixed(2)}`);
  }
});

test('o azimute zero e a frente da camera, e positivo e a direita da tela', () => {
  const d = new THREE.Vector3();
  direcaoNoCeu(0, 0, d);
  assert.ok(d.distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-9);
  // Olhando pra +Z, a direita da tela e' o -X.
  assert.ok(direcaoNoCeu(90, 0, d).x < -0.999);
  assert.ok(direcaoNoCeu(30, 90, d).y > 0.999);
  assert.ok(Math.abs(direcaoNoCeu(-145, 52, d).length() - 1) < 1e-9);
});

test('a noite chega antes de o set acabar, e nunca volta atras', () => {
  assert.equal(horaDoPlacar(0, 0, 15), 1, 'o set nao comeca na tarde');
  let antes = 0;
  for (let p = 0; p <= 14; p++) {
    const h = horaDoPlacar(p, p, 15);
    assert.ok(h >= antes);
    antes = h;
  }
  assert.equal(horaDoPlacar(11, 11, 15), 3, 'aos 11 iguais ja e noite');
  assert.equal(horaDoPlacar(14, 3, 15), 3, 'set facil tambem anoitece');
  assert.equal(horaDoPlacar(6, 5, 7), 3, 'set de 7 tambem');
});

test('o ceu vai atras do placar devagar, e para nele', () => {
  let h = 1;
  h = andarAHora(h, 3, 1);
  assert.ok(h > 1 && h < 1.1, `andou ${(h - 1).toFixed(3)} num segundo`);
  for (let i = 0; i < 600; i++) h = andarAHora(h, 1.5, 0.5);
  assert.equal(h, 1.5);
});

/** Canto fora do mapa e' atleta sem sombra — e so' no canto da quadra, de tarde. */
test('a camera de sombra cobre a caixa inteira, em qualquer hora', () => {
  const caixa = { centro: new THREE.Vector3(3, 1, -2), meia: new THREE.Vector3(36, 1.5, 16) };
  const paraALuz = new THREE.Vector3();
  const a = novoAmbiente();
  for (let t = 0; t <= 3; t += 0.25) {
    ambienteNaHora(t, a);
    direcaoNoCeu(a.valores.luzAzimute, a.valores.luzAltura, paraALuz);
    const cam = new THREE.OrthographicCamera();
    Object.assign(cam, caberNaSombra(paraALuz, caixa, 62));
    cam.up.set(0, 0, 1);
    cam.position.copy(caixa.centro).addScaledVector(paraALuz, 62);
    cam.lookAt(caixa.centro);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) {
      const canto = new THREE.Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(caixa.meia).add(caixa.centro).project(cam);
      assert.ok(Math.abs(canto.x) < 1.0001 && Math.abs(canto.y) < 1.0001 && Math.abs(canto.z) < 1, `hora ${t}: canto fora ${canto.toArray().map((v) => v.toFixed(3))}`);
    }
  }
});
