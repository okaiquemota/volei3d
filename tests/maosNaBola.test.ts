import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { MAOS } from '../src/config';
import { Animador } from '../src/players/Animador';
import { A_TOA, type EstadoDoCorpo } from '../src/players/animacoes';
import { FAMILIAS, VISUAL_PADRAO, visualDaFonte, type Familia } from '../src/players/corpos';
import type { Acao } from '../src/players/Hitter';
import { MaosNaBola, PUNHOS, dobrar, type PedidoDeToque } from '../src/players/maosNaBola';
import { corposDoPack } from './apoio/corpos-do-pack';

/**
 * O que estes testes protegem:
 *
 * As maos vao na bola DEPOIS do mixer, dobrando braco, tronco e perna por conta. Tudo
 * que pode dar errado aqui aparece como corpo quebrado e nunca como erro: osso que
 * estica, pe' que sai do lugar, joelho pra tras, e o corpo que nao volta pra pose.
 */

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

test('dobrar um membro: os ossos nao esticam, e a junta vai pro lado pedido', () => {
  const de = V(0, 1.4, 0);
  for (const jeito of [V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)]) {
    const ate = V(0.1, 1.5, 0.3);
    const meio = dobrar(de, ate, jeito, 0.18, 0.235, new THREE.Vector3());
    assert.ok(Math.abs(meio.distanceTo(de) - 0.18) < 1e-6);
    assert.ok(Math.abs(meio.distanceTo(ate) - 0.235) < 1e-6);
    // Longe da reta entre as pontas, e pro lado de `jeito`.
    const naReta = de.clone().lerp(ate, meio.clone().sub(de).dot(ate.clone().sub(de)) / ate.distanceToSquared(de));
    assert.ok(meio.clone().sub(naReta).dot(jeito) > 0.02, `a junta foi pro lado errado com ${jeito.toArray()}`);
  }
  // Longe demais: o alvo vem ate' onde o braco chega, na mesma direcao.
  const longe = V(0, 1.4, 5);
  dobrar(de, longe, V(0, -1, 0), 0.18, 0.235, new THREE.Vector3());
  assert.ok(Math.abs(longe.distanceTo(de) - 0.415) < 1e-3 && longe.z > 0.4);
});

interface Boneco { raiz: THREE.Object3D; modelo: THREE.Object3D; animador: Animador; maos: MaosNaBola }
const dono = async (familia: Familia): Promise<Boneco> => {
  const corpos = await corposDoPack();
  const raiz = new THREE.Object3D();
  const modelo = corpos.montar(familia === VISUAL_PADRAO.familia ? VISUAL_PADRAO : visualDaFonte(familia, 'worker'));
  raiz.add(modelo);
  raiz.updateMatrixWorld(true);
  return { raiz, modelo, animador: new Animador(modelo, corpos.animacoes(familia)), maos: new MaosNaBola(raiz, modelo) };
};
const pedido = (acao: Acao, bola: THREE.Vector3, peso: number, apoio: PedidoDeToque['apoio'] = 'chao'): PedidoDeToque =>
  ({ acao, bola, maos: peso, corpo: peso, sobe: 0, apoio });

function quadros(b: Boneco, estado: EstadoDoCorpo, p: PedidoDeToque, n: number): void {
  for (let i = 0; i < n; i++) {
    b.maos.antesDoClipe();
    b.animador.update(estado, 1 / 60);
    b.maos.depoisDoClipe(p, 1 / 60);
  }
  b.raiz.updateMatrixWorld(true);
}
const onde = (b: Boneco, nome: string): THREE.Vector3 => b.modelo.getObjectByName(nome)!.getWorldPosition(new THREE.Vector3());
/** A ponta da canela: a coxa e a canela deste rig tem o mesmo tamanho. */
const tornozelo = (b: Boneco, lado: string): THREE.Vector3 => {
  const canela = b.modelo.getObjectByName(`LowerLeg${lado}`)!;
  return canela.localToWorld(new THREE.Vector3(0, canela.position.length(), 0));
};
const punhoPedido = (acao: Acao, bola: THREE.Vector3, i: number): THREE.Vector3 => V(...PUNHOS[acao][i]!).add(bola);
const parado = (gesto: Acao, marca = 1): EstadoDoCorpo => ({ ...A_TOA, gesto, marcaDoGesto: marca });

/** Bolas de um rally de verdade, medidas dos pes: os 10%, 50% e 90% de `contatos.mts`. */
const BOLAS: ReadonlyArray<readonly [Acao, THREE.Vector3]> = [
  ['manchete', V(0.1, 0.32, 0.5)], ['manchete', V(-0.3, 0.78, 0.6)], ['manchete', V(0, 0.9, 0.45)], ['manchete', V(0.55, 0.7, 0.35)],
  ['levantamento', V(0, 1.78, 0.2)], ['levantamento', V(0.25, 1.85, 0.4)], ['levantamento', V(-0.4, 1.75, 0.3)], ['levantamento', V(0, 1.95, 0.1)],
  ['saque', V(0.1, 1.3, 0.55)],
];

test('a mao chega na bola, com os pes no lugar e nenhum osso esticado', async () => {
  for (const familia of FAMILIAS) {
    for (const [acao, bola] of BOLAS) {
      const b = await dono(familia);
      const sozinho = await dono(familia);
      const n = 40;
      quadros(b, parado(acao), pedido(acao, bola, 1), n);
      quadros(sozinho, parado(acao), pedido(acao, bola, 0), n);
      const caso = `${familia} ${acao} ${bola.toArray()}`;

      for (const [i, lado] of (['R', 'L'] as const).entries()) {
        if (!PUNHOS[acao][i]) continue;
        const faltou = onde(b, `Wrist${lado}`).distanceTo(punhoPedido(acao, bola, i));
        assert.ok(faltou < 0.08, `${caso}: a mao ${lado} ficou a ${(faltou * 100).toFixed(0)} cm de onde devia`);
      }
      for (const lado of ['R', 'L']) {
        const subiu = tornozelo(b, lado).y - tornozelo(sozinho, lado).y;
        const andou = Math.hypot(tornozelo(b, lado).x - tornozelo(sozinho, lado).x, tornozelo(b, lado).z - tornozelo(sozinho, lado).z);
        assert.ok(andou < 0.012, `${caso}: o pe' ${lado} andou ${(andou * 100).toFixed(1)} cm`);
        assert.ok(subiu > -0.01 && subiu < MAOS.naPontaDoPe + 0.01, `${caso}: o tornozelo ${lado} subiu ${(subiu * 100).toFixed(1)} cm`);
        const pe = onde(b, `Foot${lado}`).distanceTo(tornozelo(b, lado));
        const pePuro = onde(sozinho, `Foot${lado}`).distanceTo(tornozelo(sozinho, lado));
        assert.ok(Math.abs(pe - pePuro) < 0.005, `${caso}: o sapato ${lado} esticou ${((pe - pePuro) * 100).toFixed(1)} cm`);
        // O joelho sai pra frente da reta do quadril ao tornozelo, e nunca entra na areia.
        const q = onde(b, `UpperLeg${lado}`);
        const j = onde(b, `LowerLeg${lado}`);
        const reta = tornozelo(b, lado).sub(q);
        const praFrente = j.clone().sub(q).addScaledVector(reta, -j.clone().sub(q).dot(reta) / reta.lengthSq()).z;
        assert.ok(praFrente > -0.01, `${caso}: o joelho ${lado} dobrou ${(-praFrente * 100).toFixed(0)} cm pra tras`);
        assert.ok(j.y > 0.04, `${caso}: o joelho ${lado} a ${(j.y * 100).toFixed(0)} cm da areia`);
      }
    }
  }
});

test('sem bola, o corpo volta exatamente pra pose do clipe', async () => {
  for (const familia of FAMILIAS) {
    const b = await dono(familia);
    const sozinho = await dono(familia);
    const bola = V(0.4, 0.4, 0.6);
    for (const x of [b, sozinho]) quadros(x, parado('manchete'), pedido('manchete', bola, x === b ? 1 : 0), 20);
    for (const x of [b, sozinho]) quadros(x, A_TOA, pedido('manchete', bola, 0), 60);
    b.modelo.traverse((o) => {
      const outro = sozinho.modelo.getObjectByName(o.name);
      if (!(o as THREE.Bone).isBone || !outro) return;
      const longe = o.getWorldPosition(new THREE.Vector3()).distanceTo(outro.getWorldPosition(new THREE.Vector3()));
      assert.ok(longe < 1e-3, `${familia}: ${o.name} ficou a ${(longe * 1000).toFixed(1)} mm da pose`);
    });
  }
});

test('o corpo nao salta: nem indo na bola, nem voltando', async () => {
  const b = await dono('masculino');
  const bola = V(0.3, 0.5, 0.65);
  let antes: THREE.Vector3 | null = null;
  let pior = 0;
  for (let i = 0; i < 60; i++) {
    const vai = Math.min(1, i / 10) * (i < 25 ? 1 : Math.max(0, 1 - (i - 25) / 10));
    quadros(b, { ...A_TOA, preparo: 'manchete' }, pedido('manchete', bola, vai), 1);
    const quadril = onde(b, 'Body');
    if (antes) pior = Math.max(pior, quadril.distanceTo(antes));
    antes = quadril;
  }
  // 9 cm num quadro sao 5,4 m/s: um corpo que desaba pra uma bola baixa. Mais que isto e' corte.
  assert.ok(pior < 0.09, `o quadril andou ${(pior * 100).toFixed(0)} cm num quadro`);
});
