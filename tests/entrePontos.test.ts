import { test } from 'node:test';
import assert from 'node:assert/strict';
import './apoio/dom-de-mentira';
import * as THREE from 'three';

import { AI_SKILL, INTERVALO, MATCH } from '../src/config';
import { AIPlayer } from '../src/players/AI';
import type { Athlete } from '../src/players/Athlete';
import { Human } from '../src/players/Human';
import type { Input } from '../src/core/Input';
import { Arena } from '../src/world/Arena';

/**
 * O que estes testes protegem:
 *
 * Entre um ponto e o saque ninguem aparece em lugar nenhum: os corpos andam. O defeito
 * antigo nao dava erro — era um corte de cena a cada ponto —, e um pedaco dele volta
 * calado se alguem chamar `colocarEm` no caminho errado. Por isso o teste roda uma partida
 * de verdade, numa quadra inteira e fora da origem, e mede quanto cada um anda por quadro.
 */

const DT = 1 / 60;

/** Uma quadra longe da origem e girada, com sorteio de semente: o mesmo jogo toda vez. */
function quadra(dupla: boolean, semente = 11): Arena {
  let s = semente;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const a = new Arena('teste', new THREE.Vector3(26, 0, 0), Math.PI / 2);
  a.usarDupla(dupla);
  for (const x of a.atletas) if (x instanceof AIPlayer) x.assumir(null, AI_SKILL.normal);
  return a;
}

/** Joga ate' o estado virar `estado`. */
function ate(a: Arena, estado: string, segundos = 120): void {
  for (let t = 0; t < segundos; t += DT) {
    if (a.match.estadoAtual === estado) return;
    a.update(DT);
  }
  assert.fail(`nunca chegou em ${estado}`);
}

const noPlano = (p: THREE.Vector3, q: THREE.Vector3): number => Math.hypot(p.x - q.x, p.z - q.z);
/** Mais que isto num quadro (m) nao e' corrida: a mais rapida do elenco da' 13 cm. */
const SALTO = 0.2;

for (const dupla of [true, false]) {
  test(`${dupla ? 'em dupla' : 'um contra um'}, ninguem aparece no lugar: todo mundo volta andando, e a bola chega na mao pelo ar`, () => {
    const a = quadra(dupla);
    a.match.comecar();
    ate(a, 'rally');
    const antes = new Map<Athlete, THREE.Vector3>(a.atletas.map((x) => [x, new THREE.Vector3()]));
    const bola = new THREE.Vector3();
    let pontos = 0;
    let ha = 0;
    let demorou = 0;
    for (let t = 0; t < 150; t += DT) {
      for (const [x, p] of antes) p.copy(x.posicao);
      bola.copy(a.ball.posicao);
      const v = a.ball.velocidade.length();
      const era = a.match.estadoAtual;
      a.update(DT);
      const e = a.match.estadoAtual;
      ha = era === 'intervalo' ? ha + DT : 0;
      demorou = Math.max(demorou, ha);
      for (const [x, p] of antes) {
        assert.ok(noPlano(x.posicao, p) < SALTO, `${x.side} saltou ${noPlano(x.posicao, p).toFixed(2)} m em ${e}`);
      }
      const daBola = a.ball.posicao.distanceTo(bola);
      const voando = Math.max(v, a.ball.velocidade.length()) * DT;
      // Na mao, ela anda com quem segura: no saque viagem ele sobe a 8 m/s.
      if (era !== 'rally') assert.ok(daBola < voando * 1.3 + 0.16, `a bola saltou ${daBola.toFixed(2)} m em ${e}`);

      if (era !== 'intervalo' || e !== 'esperandoSaque') continue;
      pontos++;
      const saca = a.match.atletaDoSaque as Athlete;
      assert.ok(a.ball.estaCom(saca.ancoraDeSaque), 'o saque comeca com a bola na mao de quem saca');
      const lugar = a.court.posicaoDeSaque(saca.side, new THREE.Vector3());
      assert.ok(noPlano(saca.posicao, lugar) < 0.3, `sacando a ${noPlano(saca.posicao, lugar).toFixed(2)} m do lugar`);
      assert.ok(Math.abs(a.court.paraLocal(saca.posicao, new THREE.Vector3()).z) > a.court.halfLength, 'atras da linha');
      for (const x of a.atletas) {
        if (x === saca) continue;
        const la = x.lugarDoProximoPonto(false, x.side === saca.side, new THREE.Vector3());
        assert.ok(noPlano(x.posicao, la) < 0.6, `quem recebe esta a ${noPlano(x.posicao, la).toFixed(2)} m do lugar`);
      }
    }
    assert.ok(pontos >= 5, `so' ${pontos} pontos: o teste nao mediu nada`);
    assert.ok(demorou < MATCH.pointBreak + MATCH.esperaPeloSacador, `um intervalo de ${demorou.toFixed(1)} s`);
    assert.equal(a.entrePontos.pegadas, pontos);
  });
}

test('quem ganha o ponto em dupla bate as maos, de frente um pro outro e na mesma altura', () => {
  const a = quadra(true, 5);
  a.match.comecar();
  let vistas = 0;
  for (let t = 0; t < 90; t += DT) {
    const antes = a.entrePontos.batidas;
    a.update(DT);
    if (a.entrePontos.batidas === antes) continue;
    vistas++;
    // De qual lado foi ninguem conta: basta uma dupla junta, de frente, e nao uma dentro da outra.
    const como = (['home', 'away'] as const).map((l) => {
      const [p, q] = a.dupla(l)!.jogadores;
      return { longe: noPlano(p.posicao, q.posicao), deFrente: p.motor.frente.dot(q.motor.frente) };
    });
    assert.ok(como.some((c) => c.longe > 0.7 && c.longe < 1.1 && c.deFrente < -0.9), JSON.stringify(como));
  }
  assert.ok(vistas >= 3, `so' ${vistas} toques de mao`);
});

/** Um teclado de mentira, so' com o que esta' apertado. */
function teclado(): { input: Input; teclas: Set<string> } {
  const teclas = new Set<string>();
  const input = {
    usandoToque: false, eixoX: 0, eixoZ: 0, pointerX: 0, pointerY: 0,
    isDown: (t: string) => teclas.has(t), wasPressed: () => false, wasReleased: () => false,
    isMouseDown: () => false, wasMousePressed: () => false, wasMouseReleased: () => false,
  };
  return { input: input as unknown as Input, teclas };
}

function comHumano(a: Arena, input: Input): Human {
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(a.court.paraMundo(new THREE.Vector3(0, 10, -21), new THREE.Vector3()));
  camera.lookAt(a.court.paraMundo(new THREE.Vector3(), new THREE.Vector3()));
  camera.updateMatrixWorld(true);
  const eu = new Human('EU', 'home', 0xffffff, a.court, a.ball, a.rally);
  eu.input = input;
  eu.camera = camera;
  a.ocupar('home', eu);
  return eu;
}

test('quem joga volta sozinho pro lugar, e segurando um direcional vai pra onde quiser', () => {
  for (const segura of [false, true]) {
    const a = quadra(false, 3);
    const { input, teclas } = teclado();
    const eu = comHumano(a, input);
    a.match.comecar();
    // O humano parado perde o saque pelo relogio: e' o ponto do outro, e ele recebe.
    ate(a, 'intervalo');
    assert.equal(a.match.quemSaca, 'away');
    const daqui = eu.posicao.clone();
    if (segura) teclas.add('KeyW');
    ate(a, 'esperandoSaque');
    const lugar = a.court.posicaoDeSpawn('home', new THREE.Vector3());
    if (!segura) assert.ok(noPlano(eu.posicao, lugar) < 0.6, 'solto, ele volta pro lugar');
    else {
      assert.ok(noPlano(eu.posicao, daqui) > 1, 'segurando W, ele anda');
      assert.ok(noPlano(eu.posicao, lugar) > 1, 'e ninguem o devolve pro lugar');
    }
  }
});

test('o botao que ja estava apertado quando o saque comecou nao saca', () => {
  const a = quadra(false, 3);
  const { input, teclas } = teclado();
  comHumano(a, input);
  teclas.add('KeyE');
  a.match.comecar();
  for (let t = 0; t < 3; t += DT) a.update(DT);
  assert.equal(a.match.estadoAtual, 'esperandoSaque', 'sacou com o dedo do ponto passado');
  teclas.delete('KeyE');
  a.update(DT);
  teclas.add('KeyE');
  for (let t = 0; t < 0.6; t += DT) a.update(DT);
  teclas.delete('KeyE');
  for (let t = 0; t < 0.3; t += DT) a.update(DT);
  assert.equal(a.match.estadoAtual, 'rally', 'solto e apertado de novo, saca');
});

test('trocar de atleta e recompor a quadra ainda poem cada um no lugar na hora', () => {
  const a = quadra(true, 7);
  a.match.comecar();
  ate(a, 'intervalo');
  for (let t = 0; t < INTERVALO.reacao + 0.3; t += DT) a.update(DT);
  a.recompor();
  for (const x of a.atletas) {
    const la = x.lugarDoProximoPonto(false, false, new THREE.Vector3());
    assert.ok(noPlano(x.posicao, la) < 0.05, `${x.side} a ${noPlano(x.posicao, la).toFixed(2)} m do lugar`);
  }
});
