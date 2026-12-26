import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { Match, pontoDeJogo, type AtletaDaPartida, type MotivoDoPonto } from '../src/match/Match';
import { Court, type Side } from '../src/world/Court';
import { MATCH } from '../src/config';

/**
 * As regras sao logica pura, entao da' pra testa-las sem navegador — e vale,
 * porque sao o tipo de coisa que quebra silenciosamente: um saque que vai pro
 * lado errado nao trava nada, so' deixa a partida estranha.
 *
 * A bola aqui e' um dublê. O Match so' precisa dela pra prender no saque,
 * esquecer toques e saber quem tocou por ultimo.
 */

class AtletaFalso implements AtletaDaPartida {
  readonly ancoraDeSaque = new THREE.Object3D();
  preparou = 0;
  terminou = 0;

  constructor(readonly side: Side, readonly nome: string) {}

  prepararSaque(): void { this.preparou++; }
  aoComecarORally(): void {}
  aoTerminarOPonto(): void { this.terminou++; }
}

function montar() {
  const court = new Court();
  const home = new AtletaFalso('home', 'VOCE');
  const away = new AtletaFalso('away', 'CPU');

  const bola = {
    posicao: new THREE.Vector3(0, 1, -4),
    velocidade: new THREE.Vector3(),
    ultimoTocador: null as { side: Side } | null,
    aoTocarOChao: null as ((tipo: 'chao' | 'fora', ponto: THREE.Vector3) => void) | null,
    prender(): void {},
    soltar(): void {},
    esquecerToques(): void { this.ultimoTocador = null; },
  };

  const pontos: Array<{ lado: Side; motivo: MotivoDoPonto }> = [];
  // O dublê da bola tem so' o que o Match usa; o cast reconhece isso.
  const match = new Match(court, bola as never, home, away, {
    pontoFeito: ({ lado, motivo }) => pontos.push({ lado, motivo }),
  });

  return { match, court, bola, home, away, pontos };
}

/** Leva a partida ate' o rally: comeca, saca e registra o toque do sacador. */
function iniciarRally(m: ReturnType<typeof montar>): void {
  m.match.comecar();
  m.match.registrarToque(m.match.quemSaca);
}

test('bola no chao dentro da quadra: ponto de quem NAO tem aquele lado', () => {
  const m = montar();
  iniciarRally(m);

  // Caiu no campo Home -> ponto do Away.
  m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, -4));

  assert.equal(m.match.placar.away, 1);
  assert.equal(m.match.placar.home, 0);
  assert.equal(m.pontos[0]!.motivo, 'BOLA NO CHAO');
});

test('bola fora: ponto de quem NAO tocou por ultimo', () => {
  const m = montar();
  iniciarRally(m);

  m.bola.ultimoTocador = { side: 'home' };
  m.bola.aoTocarOChao!('fora', new THREE.Vector3(20, 0, -4));

  assert.equal(m.match.placar.away, 1, 'quem mandou pra fora perde o ponto');
});

test('quarto toque do mesmo lado e' + "' ponto do adversario", () => {
  const m = montar();
  iniciarRally(m);

  // O saque ja' contou como inicio do rally; agora tres toques seguidos do Home.
  for (let i = 0; i < MATCH.maxTouches + 1; i++) m.match.registrarToque('home');

  assert.equal(m.match.placar.away, 1);
  assert.equal(m.pontos[0]!.motivo, 'QUATRO TOQUES');
});

test('a contagem de toques zera quando a bola cruza a rede', () => {
  const m = montar();
  iniciarRally(m);

  m.match.registrarToque('home');
  m.match.registrarToque('home');
  assert.equal(m.match.toquesDoLado('home'), 2);

  // A bola atravessa: o Match percebe pelo lado em que ela esta'.
  m.bola.posicao.set(0, 2, 4);
  m.match.update(1 / 60);
  assert.equal(m.match.toquesDoLado('home'), 0, 'o cruzamento devolve a posse');

  // E agora o Home pode tocar tres vezes de novo sem perder o ponto.
  m.bola.posicao.set(0, 2, -4);
  m.match.update(1 / 60);
  for (let i = 0; i < MATCH.maxTouches; i++) m.match.registrarToque('home');
  assert.equal(m.match.placar.away, 0);
});

test('um rally marca UM ponto so', () => {
  const m = montar();
  iniciarRally(m);

  m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, -4));
  m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, -4));
  m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, -4));

  assert.equal(m.match.placar.away, 1, 'a bola quicando de novo nao pode pontuar');
});

test('quem faz o ponto passa a sacar', () => {
  const m = montar();
  iniciarRally(m);
  assert.equal(m.match.quemSaca, 'home');

  m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, -4)); // ponto do Away
  assert.equal(m.match.quemSaca, 'away');

  // Passado o intervalo, o Away saca de fato.
  m.match.update(MATCH.pointBreak + 0.1);
  assert.equal(m.away.preparou, 1);
});

test('vitoria exige dois pontos de vantagem, com teto', () => {
  const m = montar();
  m.match.comecar();

  const pontoPara = (lado: Side): void => {
    m.match.registrarToque(m.match.quemSaca);
    // Quem perde o ponto e' o dono do lado em que a bola cai.
    const z = lado === 'home' ? 4 : -4;
    m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, z));
    m.match.update(MATCH.pointBreak + 0.1);
  };

  // 14 a 14: ninguem venceu ainda.
  for (let i = 0; i < 14; i++) { pontoPara('home'); pontoPara('away'); }
  assert.equal(m.match.estadoAtual === 'acabou', false, `14 a 14 nao acaba`);

  // 15 a 14 tambem nao, porque falta a vantagem de dois.
  pontoPara('home');
  assert.equal(m.match.estadoAtual === 'acabou', false, '15 a 14 nao acaba');

  // 16 a 14 acaba.
  pontoPara('home');
  assert.equal(m.match.vencedor, 'home');
});

test('o teto encerra uma partida que nao sai do lugar', () => {
  const m = montar();
  m.match.comecar();

  const pontoPara = (lado: Side): void => {
    m.match.registrarToque(m.match.quemSaca);
    m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, lado === 'home' ? 4 : -4));
    m.match.update(MATCH.pointBreak + 0.1);
  };

  // Alternando sempre, ninguem abre dois de vantagem: quem decide e' o teto.
  for (let i = 0; i < 60 && !m.match.vencedor; i++) {
    pontoPara(i % 2 === 0 ? 'home' : 'away');
  }

  assert.ok(m.match.vencedor, 'o teto tem que encerrar');
  const placar = m.match.placar;
  assert.equal(Math.max(placar.home, placar.away), MATCH.hardCap);
});

test('so o lado que saca inicia o rally', () => {
  const m = montar();
  m.match.comecar();
  assert.equal(m.match.rallyVivo, false);

  m.match.registrarToque('away'); // nao e' o sacador
  assert.equal(m.match.rallyVivo, false, 'toque do outro lado nao inicia nada');

  m.match.registrarToque('home');
  assert.equal(m.match.rallyVivo, true);
});

test('o amistoso curto acaba no alvo dele, e o teto acompanha', () => {
  const m = montar();
  m.match.pontosParaVencer = 7;
  m.match.comecar();

  const pontoPara = (lado: Side): void => {
    m.match.registrarToque(m.match.quemSaca);
    m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, lado === 'home' ? 4 : -4));
    m.match.update(MATCH.pointBreak + 0.1);
  };

  for (let i = 0; i < 6; i++) pontoPara('home');
  assert.equal(m.match.vencedor, null, '6 a 0 num set de 7 ainda nao acabou');
  pontoPara('home');
  assert.equal(m.match.vencedor, 'home', '7 a 0 acaba');

  // Empatado sempre, quem encerra e' o teto: alvo + a mesma folga do set de 15.
  const n = montar();
  n.match.pontosParaVencer = 7;
  n.match.comecar();
  const pontoN = (lado: Side): void => {
    n.match.registrarToque(n.match.quemSaca);
    n.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, lado === 'home' ? 4 : -4));
    n.match.update(MATCH.pointBreak + 0.1);
  };
  for (let i = 0; i < 60 && !n.match.vencedor; i++) pontoN(i % 2 === 0 ? 'home' : 'away');
  const p = n.match.placar;
  assert.equal(Math.max(p.home, p.away), 7 + (MATCH.hardCap - MATCH.pointsToWin));
});

test('ponto de jogo: so quem fecha o set com o proximo ponto', () => {
  assert.equal(pontoDeJogo(0, 0, 15), null);
  assert.equal(pontoDeJogo(13, 10, 15), null);
  assert.equal(pontoDeJogo(14, 10, 15), 'home');
  assert.equal(pontoDeJogo(3, 6, 7), 'away');
  // 14 a 14: fazer o proximo da' 15 a 14, e ainda falta um.
  assert.equal(pontoDeJogo(14, 14, 15), null);
  assert.equal(pontoDeJogo(16, 15, 15), 'home');
  // No teto, qualquer um dos dois fecha.
  assert.equal(pontoDeJogo(24, 24, 15), 'ambos');
  // Partida ja' acabada nao tem ponto de jogo.
  assert.equal(pontoDeJogo(15, 10, 15), null);
});

test('a faixa do ponto cabe inteira na pausa, e ainda sobra quadra pra ver', () => {
  const faixa = MATCH.esperaDoAviso + MATCH.announcement;
  assert.ok(faixa <= MATCH.pointBreak - 0.2, `a faixa leva ${faixa} s e a pausa tem ${MATCH.pointBreak}`);
  // Entrando junto com a queda, ela tampava justo onde a bola caiu.
  assert.ok(MATCH.esperaDoAviso >= 0.3);
});

// ---------------------------------------------------------------- em dupla

function montarDupla() {
  const m = montar();
  const casa = [m.home, new AtletaFalso('home', 'B')] as const;
  const fora = [m.away, new AtletaFalso('away', 'D')] as const;
  m.match.escalar('home', casa);
  m.match.escalar('away', fora);
  m.match.comecar();
  /** O ponto inteiro: saca quem esta' na vez, e `lado` faz. */
  const ponto = (lado: Side): void => {
    m.match.registrarToque(m.match.quemSaca, 'saque');
    m.bola.aoTocarOChao!('chao', new THREE.Vector3(0, 0, lado === 'home' ? 4 : -4));
    m.match.update(MATCH.pointBreak + 0.1);
  };
  return { ...m, casa, fora, ponto };
}

test('em dupla quem pontua sacando continua no saque, e quem toma o saque passa a vez', () => {
  const { match, casa, fora, ponto } = montarDupla();
  assert.equal(match.atletaDoSaque, casa[0]);
  ponto('home');
  assert.equal(match.atletaDoSaque, casa[0], 'fez o ponto sacando: continua');
  ponto('away');
  assert.equal(match.atletaDoSaque, fora[0], 'o primeiro saque deles e do primeiro');
  ponto('home');
  assert.equal(match.atletaDoSaque, casa[1], 'tomou o saque: agora e o outro');
  ponto('away');
  assert.equal(match.atletaDoSaque, fora[1]);
  ponto('home');
  assert.equal(match.atletaDoSaque, casa[0]);
  match.comecar();
  assert.equal(match.atletaDoSaque, casa[0], 'partida nova, vez nova');
});

test('so quem saca prepara o saque; os outros tres vao pro lugar deles', () => {
  const { match, casa, fora } = montarDupla();
  assert.deepEqual([...casa, ...fora].map((a) => a.preparou), [1, 0, 0, 0]);
  assert.deepEqual([...casa, ...fora].map((a) => a.terminou), [0, 1, 1, 1]);
  assert.equal(match.quemSaca, 'home');
});

test('ninguem toca duas vezes seguidas, menos depois de bloquear', () => {
  const { match, bola, casa, fora } = montarDupla();
  const [a, b] = casa;
  const toca = (quem: AtletaFalso, acao: Parameters<typeof match.registrarToque>[1]): void => {
    bola.ultimoTocador = quem;
    match.registrarToque(quem.side, acao);
  };
  toca(a, 'saque');
  assert.ok(!match.podeTocar(a) && !match.podeTocar(b), 'saque que voltou da rede nao se joga');
  assert.ok(match.podeTocar(fora[0]) && match.podeTocar(fora[1]));

  toca(fora[0], 'manchete');
  assert.ok(!match.podeTocar(fora[0]), 'acabou de tocar');
  assert.ok(match.podeTocar(fora[1]));
  toca(fora[1], 'levantamento');
  assert.ok(match.podeTocar(fora[0]) && !match.podeTocar(fora[1]));
  toca(fora[0], 'cortada');

  toca(b, 'bloqueio');
  assert.ok(match.podeTocar(b) && match.podeTocar(a), 'o bloqueio nao conta');
});

test('sozinho quem passou tambem ataca', () => {
  const m = montar();
  iniciarRally(m);
  m.bola.ultimoTocador = m.away;
  m.match.registrarToque('away', 'manchete');
  assert.ok(m.match.podeTocar(m.away));
});
