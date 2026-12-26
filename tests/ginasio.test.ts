import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CAMERA, COURT, GINASIO } from '../src/config';
import { planejarGinasio } from '../src/world/ginasio';
import { RAIO_DAS_PLACAS } from '../src/world/buildPlacas';

/**
 * O salao nao tem colisor: arquibancada dentro da zona livre seria atravessada
 * no meio do rally, e parede perto demais deixaria a camera do lado de fora.
 */
const { lances, lugares } = planejarGinasio();
const B = GINASIO.arquibancada;

test('as cameras de jogo ficam dentro do salao, dos dois lados', () => {
  for (const c of [CAMERA.jogoPerto, CAMERA.jogoLonge]) {
    assert.ok(COURT.length / 2 + c.distancia < GINASIO.meiaZ - 1, `camera a ${c.distancia} m da linha de fundo`);
    assert.ok(c.altura < GINASIO.altura - 1.7, `camera a ${c.altura} m bate na trelica`);
  }
});

test('ninguem senta dentro do anel de placas nem atras da parede', () => {
  assert.ok(lugares.length > 400, `so' ${lugares.length} pessoas`);
  for (const l of lugares) {
    // 60 cm de perna pra frente do degrau.
    assert.ok(Math.abs(l.x) - 0.6 > RAIO_DAS_PLACAS.x || Math.abs(l.z) - 0.6 > RAIO_DAS_PLACAS.z, `${l.x}, ${l.z}`);
    assert.ok(Math.abs(l.x) < GINASIO.meiaX - 1 && Math.abs(l.z) < GINASIO.meiaZ - 1);
    // Olhando pra quadra: o +Z girado aponta pro meio, dentro de 60 graus.
    const d = Math.hypot(l.x, l.z);
    const deLado = Math.abs(l.x) - B.lado.comeco > 0 && Math.abs(l.z) < B.lado.meioComprimento + 0.1;
    const praDentro = deLado ? -Math.sign(l.x) * Math.sin(l.giro) : -Math.sign(l.z) * Math.cos(l.giro);
    assert.ok(praDentro > 0.7, `de costas a ${d.toFixed(1)} m`);
  }
});

test('os lances nao se atravessam no canto', () => {
  const fim = B.fileiras * B.fundo;
  const lado = lances.find((l) => l.z === 0)!;
  const fundo = lances.find((l) => l.x === 0)!;
  const separaX = Math.abs(lado.x) - fundo.meioComprimento;
  const separaZ = Math.abs(fundo.z) - lado.meioComprimento;
  assert.ok(separaX > 0 || separaZ > 0, 'canto com duas arquibancadas');
  assert.ok(Math.abs(lado.x) + fim < GINASIO.meiaX && Math.abs(fundo.z) + fim < GINASIO.meiaZ, 'arquibancada atravessa a parede');
});
