import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { CAMERA, COURT } from '../src/config';
import { CameraRig } from '../src/core/CameraRig';
import { caberNoVao, campoVertical } from '../src/core/lente';
import { Court } from '../src/world/Court';

/**
 * O que estes testes protegem: a quadra CABE na tela, em pe' ou deitada.
 *
 * Em pe' ela nao cabia, e nada acusava: o jogo rodava, e o jogador saia do quadro.
 */

test('tela deitada fica com a lente de sempre', () => {
  for (const aspecto of [4 / 3, 16 / 10, 16 / 9, 20 / 9, 32 / 9]) assert.equal(campoVertical(aspecto), CAMERA.fov);
});

test('estreitando a tela, o campo de lado nao encolhe', () => {
  const deLado = (aspecto: number): number => Math.tan((campoVertical(aspecto) * Math.PI) / 360) * aspecto;
  const piso = deLado(CAMERA.aspectoMinimo);
  for (const aspecto of [1.2, 1, 3 / 4, 9 / 16, 9 / 19.5, 9 / 21]) {
    assert.ok(Math.abs(deLado(aspecto) - piso) < 1e-9, `aspecto ${aspecto.toFixed(2)}`);
  }
});

for (const [nome, largura, altura] of [
  ['celular em pe', 412, 915], ['celular pequeno em pe', 360, 640], ['tablet em pe', 768, 1024],
  ['celular deitado', 915, 412], ['computador', 1280, 720],
] as const) {
  test(`a quadra inteira cabe na largura: ${nome}`, () => {
    const court = new Court(new THREE.Vector3(26, 0, 3), 0.4);
    for (const lado of ['home', 'away'] as const) {
      const camera = new THREE.PerspectiveCamera(campoVertical(largura / altura), largura / altura, CAMERA.near, CAMERA.far);
      const rig = new CameraRig(camera, court, lado);
      rig.jogar(court, lado, new THREE.Object3D(), new THREE.Object3D());
      for (let enquadramento = 0; enquadramento < 2; enquadramento++) {
        camera.updateMatrixWorld(true);
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
          const p = court.paraMundo(new THREE.Vector3((x * COURT.width) / 2, 0, (z * COURT.length) / 2)).project(camera);
          assert.ok(Math.abs(p.x) <= 1.001, `${lado}, enquadramento ${enquadramento}: quina em x=${p.x.toFixed(2)}`);
          assert.ok(Math.abs(p.y) <= 1, `${lado}, enquadramento ${enquadramento}: quina em y=${p.y.toFixed(2)}`);
        }
        // A roda inteira pra la': da camera de ombro pra tatica.
        rig.aproximar(1e4);
        rig.encaixar();
      }
    }
  });
}

test('o boneco do criador ocupa exatamente o vao que a tela deixa', () => {
  const foto = { campo: 0, inclinacao: 0 };
  for (const vao of [{ topo: 0.1, base: 0.63 }, { topo: 0.15, base: 0.5 }, { topo: 0.4, base: 0.9 }, { topo: 0, base: 1 }]) {
    caberNoVao(vao, 1.6, 3.7, 2.1, foto);
    const camera = new THREE.PerspectiveCamera(foto.campo, 0.45, 0.1, 100);
    camera.position.set(0, 1.6, 3.7);
    camera.rotateX(foto.inclinacao);
    camera.updateMatrixWorld(true);
    const naTela = (y: number): number => (1 - new THREE.Vector3(0, y, 0).project(camera).y) / 2;
    assert.ok(Math.abs(naTela(2.1) - vao.topo) < 1e-4, `cabeca em ${naTela(2.1).toFixed(3)}, queria ${vao.topo}`);
    assert.ok(Math.abs(naTela(0) - vao.base) < 1e-4, `pes em ${naTela(0).toFixed(3)}, queria ${vao.base}`);
  }
});
