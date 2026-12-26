import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ATHLETE, COURT, EVENTO } from '../src/config';
import { LIMITE_DA_PRAIA, PRAIA } from '../src/world/praia';
import { ANUNCIOS, MEIA_ARQUIBANCADA, empurrarPraFora, planejarEvento, type Retangulo } from '../src/world/evento';

/**
 * O que estes testes protegem:
 *
 * A estrutura do campeonato nao tem colisor pro atleta. Uma placa meio metro pra
 * dentro da zona livre nao para ninguem: e' atravessada no meio do rally, e nada
 * acusa. E pra quem passeia ela e' parede — entao o caminho de entrar na quadra
 * e de sair dela tem que continuar aberto.
 */

const plano = planejarEvento();
const livreX = COURT.width / 2 + COURT.freeZone;
const livreZ = COURT.length / 2 + COURT.freeZone;

const invade = (r: Retangulo): boolean => PRAIA.some((l) =>
  Math.abs(r.x - l.posicao.x) < livreX + r.meiaX && Math.abs(r.z - l.posicao.z) < livreZ + r.meiaZ);

test('nada do campeonato entra na zona livre de quadra nenhuma', () => {
  const { largura } = EVENTO.placa;
  for (const p of plano.placas) {
    const deLado = Math.abs(Math.sin(p.giro)) > 0.5;
    assert.ok(!invade({ x: p.x, z: p.z, meiaX: deLado ? 0 : largura / 2, meiaZ: deLado ? largura / 2 : 0 }), `placa em ${p.x}, ${p.z}`);
  }
  for (const b of plano.bandeiras) assert.ok(!invade({ x: b.x, z: b.z, meiaX: 0.8, meiaZ: 0.3 }), `bandeira em ${b.x}, ${b.z}`);
  for (const p of plano.postes) assert.ok(!invade({ x: p.x, z: p.z, meiaX: 0.1, meiaZ: 0.1 }), `poste em ${p.x}, ${p.z}`);
  for (const o of plano.obstaculos) assert.ok(!invade(o), `obstaculo em ${o.x}, ${o.z}`);
  // A perna de quem senta no degrau de baixo sai 40 cm do degrau.
  for (const a of plano.assentos) assert.ok(!invade({ x: a.x, z: a.z, meiaX: 0.8, meiaZ: 0.4 }), `assento em ${a.x}, ${a.z}`);
});

test('toda quadra tem gente dos dois lados, olhando pra ela', () => {
  PRAIA.forEach((quadra, q) => {
    const seus = plano.assentos.filter((a) => a.quadra === q);
    for (const lado of [1, -1]) {
      const daqui = seus.filter((a) => Math.sign(a.x - quadra.posicao.x) === lado);
      assert.ok(daqui.length > 20, `${quadra.id}: ${daqui.length} pessoas do lado ${lado}`);
      // O +Z da pessoa, girado, aponta pra quadra.
      for (const a of daqui) assert.ok(Math.sin(a.giro) * -lado > 0.7, `${quadra.id}: alguem de costas`);
    }
  });
});

test('ninguem senta no ar: todo assento esta em cima de um degrau', () => {
  const alturas = new Set(Array.from({ length: EVENTO.arquibancada.fileiras }, (_, f) => ((f + 1) * EVENTO.arquibancada.degrau).toFixed(4)));
  for (const a of plano.assentos) {
    assert.ok(alturas.has(a.y.toFixed(4)), `assento a ${a.y}`);
    const banco = plano.arquibancadas.find((b) => Math.abs(b.x - a.x) <= MEIA_ARQUIBANCADA);
    assert.ok(banco, `assento fora de arquibancada: x=${a.x}`);
    assert.ok(Math.abs(a.z) <= EVENTO.arquibancada.meioComprimento);
  }
});

test('os anuncios existem, e dois vizinhos nunca sao iguais', () => {
  for (const p of [...plano.placas, ...plano.bandeiras]) assert.ok(Number.isInteger(p.anuncio) && p.anuncio >= 0 && p.anuncio < ANUNCIOS);
  for (const a of plano.placas) {
    for (const b of plano.placas) {
      if (a === b || a.giro !== b.giro) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) < EVENTO.placa.largura * 1.1) assert.notEqual(a.anuncio, b.anuncio, `iguais em ${a.x}, ${a.z}`);
    }
  }
});

test('quem nao encosta em nada sai com os mesmos numeros', () => {
  const p = { x: 0.1 + 0.2, z: -3.3000000000000003 };
  empurrarPraFora(p, ATHLETE.radius, plano.obstaculos);
  assert.equal(p.x, 0.1 + 0.2);
  assert.equal(p.z, -3.3000000000000003);
});

test('quem passeia nao atravessa a arquibancada nem a placa', () => {
  const passo = 0.1;
  // Andando reto da quadra central pra leste, na altura do meio da arquibancada.
  const p = { x: 0, z: 2 };
  let maisLonge = 0;
  for (let i = 0; i < 400; i++) {
    p.x -= passo;
    empurrarPraFora(p, ATHLETE.radius, plano.obstaculos);
    maisLonge = Math.min(maisLonge, p.x);
  }
  assert.ok(maisLonge > -livreX - EVENTO.folgaDasPlacas, `foi parar em x=${maisLonge.toFixed(2)}`);
});

test('de qualquer ponta de fora se chega em qualquer quadra andando', () => {
  // Uma busca numa grade de meio metro: canto da praia ate' o meio de cada quadra.
  const G = 0.5;
  const nx = Math.floor(LIMITE_DA_PRAIA.x / G);
  const nz = Math.floor(LIMITE_DA_PRAIA.z / G);
  const livre = (i: number, j: number): boolean => {
    const p = { x: i * G, z: j * G };
    const { x, z } = p;
    empurrarPraFora(p, ATHLETE.radius, plano.obstaculos);
    return p.x === x && p.z === z;
  };
  const visto = new Set<string>([`${-nx},${-nz}`]);
  const fila: Array<[number, number]> = [[-nx, -nz]];
  for (let k = 0; k < fila.length; k++) {
    const [i, j] = fila[k]!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const a = i + di;
      const b = j + dj;
      const chave = `${a},${b}`;
      if (Math.abs(a) > nx || Math.abs(b) > nz || visto.has(chave) || !livre(a, b)) continue;
      visto.add(chave);
      fila.push([a, b]);
    }
  }
  for (const l of PRAIA) {
    for (const lado of [1, -1]) {
      const alvo = `${Math.round(l.posicao.x / G)},${Math.round((lado * 4) / G)}`;
      assert.ok(visto.has(alvo), `${l.id}: nao da' pra entrar no lado ${lado}`);
    }
  }
});
