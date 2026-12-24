import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { CAMERA, FESTA } from '../src/config';
import { anguloDaFesta, cameraDaFesta, vooDaFesta } from '../src/core/festa';

/**
 * A camera do fim do set vai ate' a PESSOA, onde quer que ela tenha parado. O
 * que da' errado aqui nao quebra nada: ela so' termina dentro da arquibancada, do
 * outro lado da rede, ou com quem ganhou escondido atras do resultado.
 */

const DEITADA = 16 / 9;
const EM_PE = 412 / 915;

/** Quem jogou em todo canto do campo dele (com a zona livre), o outro em quatro lugares do dele. */
function* lugares(): Generator<{ eu: THREE.Vector3; ele: THREE.Vector3 }> {
  for (const lado of [-1, 1]) {
    for (let x = -7.5; x <= 7.5; x += 1.5) {
      for (let z = 0.4; z <= 11.6; z += 1.4) {
        for (const [ox, oz] of [[0, 5], [-6, 1], [3.8, 7.8], [7, 11]] as const) {
          yield { eu: new THREE.Vector3(x, 0, z * lado), ele: new THREE.Vector3(ox, 0, -oz * lado) };
        }
      }
    }
  }
}

/** A camera de verdade nesse lugar, e como ler um ponto na tela dela. */
function filmar(eu: THREE.Vector3, ele: THREE.Vector3, aspecto: number, balanco = 0) {
  const angulo = anguloDaFesta(eu, ele, aspecto);
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, aspecto, 0.1, 400);
  const alvo = new THREE.Vector3();
  cameraDaFesta(eu, angulo + balanco, CAMERA.fov, aspecto, camera.position, alvo);
  camera.lookAt(alvo);
  camera.updateMatrixWorld(true);
  return { camera, naTela: (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera) };
}

test('a tela do resultado so abre com a camera parada', () => {
  assert.equal(vooDaFesta(0), 0);
  assert.equal(vooDaFesta(FESTA.camera), 0, 'primeiro o lance');
  let antes = 0;
  for (let t = 0; t < 5; t += 0.05) {
    const agora = vooDaFesta(t);
    assert.ok(agora >= antes, `a camera voltou em ${t.toFixed(2)} s`);
    antes = agora;
  }
  assert.equal(vooDaFesta(FESTA.tela), 1);
  assert.ok(FESTA.daPraPular > FESTA.camera, 'o clique da ultima bola nao pula nada');
});

test('de qualquer canto da quadra, a camera fica dentro da zona livre e do seu lado da rede', () => {
  for (const aspecto of [DEITADA, EM_PE]) {
    for (const { eu, ele } of lugares()) {
      // O balanco passa um pouco do limite; as placas do estadio estao a 8,5 e 12,5.
      for (const vai of [0, -FESTA.balanco, FESTA.balanco]) {
        const { position: p } = filmar(eu, ele, aspecto, vai).camera;
        const onde = `eu em ${eu.x},${eu.z.toFixed(1)}: camera em ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
        assert.ok(Math.abs(p.x) < 8.1 && Math.abs(p.z) < 12.1, `fora da zona livre: ${onde}`);
        assert.ok(p.z * Math.sign(eu.z) > 0.6, `na rede ou do outro lado: ${onde}`);
      }
    }
  }
});

test('deitada, a pessoa fica inteira na metade da direita, onde o resultado nao chega', () => {
  for (const { eu, ele } of lugares()) {
    const { naTela } = filmar(eu, ele, DEITADA);
    const pes = naTela(eu.x, 0, eu.z);
    const maos = naTela(eu.x, 2.45, eu.z);
    assert.ok(Math.abs(pes.x - FESTA.deitado.noQuadro) < 0.03, `pes em x ${pes.x.toFixed(2)}`);
    assert.ok(pes.y > -0.95 && maos.y < 0.95, `cortada: pes ${pes.y.toFixed(2)}, maos ${maos.y.toFixed(2)}`);
  }
});

test('em pe, ela fica no meio e acima do resultado, que comeca a 47% da altura', () => {
  const alto = 1 - 2 * 0.47;
  const { naTela } = filmar(new THREE.Vector3(1, 0, -4), new THREE.Vector3(0, 0, 5), EM_PE);
  const pes = naTela(1, 0, -4);
  const maos = naTela(1, 2.1, -4);
  assert.ok(Math.abs(pes.x) < 0.02);
  assert.ok(pes.y > alto - 0.03 && maos.y < 1, `pes ${pes.y.toFixed(2)}, maos ${maos.y.toFixed(2)}`);
});

test('no meio do campo, o adversario aparece do lado direito de quem jogou, separado dele', () => {
  for (const lado of [-1, 1]) {
    const eu = new THREE.Vector3(1.2, 0, 3.4 * lado);
    const ele = new THREE.Vector3(-0.6, 0, -4.5 * lado);
    const { naTela } = filmar(eu, ele, DEITADA);
    const vao = naTela(ele.x, 1, ele.z).x - naTela(eu.x, 1, eu.z).x;
    assert.ok(vao > 0.15 && vao < 0.55, `vao de ${vao.toFixed(2)} na tela, lado ${lado}`);
  }
});
