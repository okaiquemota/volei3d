import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  FOLGA_DO_PASSEIO, dentroDoPasseio, fimDaAreiaSeca, linhaDaAgua, linhaDaAguaGlsl, planejarOrla,
} from '../src/world/orla';
import { LIMITE_DA_PRAIA } from '../src/world/praia';
import { ORLA } from '../src/config';

/**
 * O que estes testes protegem:
 *
 * A orla e' so' desenho, sem colisor. Um coqueiro dentro da area de passeio nao
 * empurra ninguem — ele e' atravessado; um guarda-sol na areia molhada fica com
 * o pe' dentro da onda. Nada quebra, nada avisa, e a praia passa a parecer mal
 * montada. E a linha da agua e' escrita DUAS vezes (aqui e no shader do mar):
 * se as duas divergirem, quem acusa e' so' o olho.
 */

const COM_PE_NO_CHAO = new Set(['coqueiro', 'guardaSol', 'barraca']);

test('mesma semente, mesma praia', () => {
  assert.deepEqual(planejarOrla(123), planejarOrla(123));
  assert.notDeepEqual(planejarOrla(123), planejarOrla(124));
});

test('a semente padrao planta tudo o que o config pede', () => {
  const pecas = planejarOrla();
  const conta = (tipo: string): number => pecas.filter((p) => p.tipo === tipo).length;
  assert.equal(conta('coqueiro'), ORLA.coqueiros);
  assert.equal(conta('guardaSol'), ORLA.guardaSois);
  assert.equal(conta('barraca'), ORLA.barracas);
  assert.equal(conta('ilha'), 1);
  assert.ok(conta('morro') >= 6, 'a serra tem que fechar o horizonte de terra');
});

test('nada com pe no chao fica onde se anda, nem na areia molhada', () => {
  // Varias sementes: a regra e' do plantio, nao de uma praia que deu sorte.
  for (const semente of [ORLA.semente, 1, 2, 99, 4242]) {
    for (const p of planejarOrla(semente)) {
      if (!COM_PE_NO_CHAO.has(p.tipo)) continue;
      assert.ok(!dentroDoPasseio(p.x, p.z), `${p.tipo} em (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) dentro do passeio`);
      assert.ok(p.z <= fimDaAreiaSeca(p.x) - 1 + 1e-9, `${p.tipo} em (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) na areia molhada`);
    }
  }
});

test('a onda nunca chega onde se anda', () => {
  // Na mare' mais alta a beira sobe `vaiEVem` alem da linha media.
  for (let x = -250; x <= 250; x += 0.5) {
    const beiraMaisAlta = linhaDaAgua(x) - ORLA.vaiEVem;
    assert.ok(beiraMaisAlta > LIMITE_DA_PRAIA.z + FOLGA_DO_PASSEIO, `agua em z=${beiraMaisAlta.toFixed(2)} no x=${x}`);
  }
});

test('o shader do mar desenha a mesma linha da agua que o plantio usa', () => {
  // Traduz o GLSL gerado pra JS e compara ponto a ponto. Os numeros saem com
  // quatro casas, entao a folga e' de milimetros.
  const glsl = linhaDaAguaGlsl();
  const corpo = glsl
    .replace(/^float linhaDaAgua\(float x\) \{ return /, '')
    .replace(/; \}$/, '')
    .replace(/\bsin\(/g, 'Math.sin(');
  assert.ok(!corpo.includes('float'), `GLSL com forma inesperada: ${glsl}`);
  const emJs = new Function('x', `return ${corpo};`) as (x: number) => number;
  for (let x = -300; x <= 300; x += 7.3) {
    assert.ok(Math.abs(emJs(x) - linhaDaAgua(x)) < 0.01, `x=${x}: shader ${emJs(x)} contra ${linhaDaAgua(x)}`);
  }
});

test('as barracas nao se encostam', () => {
  const barracas = planejarOrla().filter((p) => p.tipo === 'barraca');
  for (let i = 0; i < barracas.length; i++) {
    for (let j = i + 1; j < barracas.length; j++) {
      const d = Math.hypot(barracas[i].x - barracas[j].x, barracas[i].z - barracas[j].z);
      assert.ok(d >= 12, `barracas a ${d.toFixed(1)} m`);
    }
  }
});
