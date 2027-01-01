import './apoio/dom-de-mentira';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { ATHLETE, BALL, BLOQUEIO, COURT, LARGADA, SUPER, VIAGEM } from '../src/config';
import {
  DESTAQUES, RALLY_LONGO, destaqueDoPonto, energiaDoToque, golpeQueMatou, lerBloqueio, reacoesAoPonto, voltaDoBloqueio,
} from '../src/match/jogadas';
import { Hitter, type Acao } from '../src/players/Hitter';
import { Motor } from '../src/players/Motor';
import { Ball, type Tocador } from '../src/ball/Ball';
import { Court } from '../src/world/Court';
import { Arena } from '../src/world/Arena';

/**
 * As JOGADAS. Cada uma responde a outra, e e' isso que estes testes seguram:
 * a pancada fura a defesa, o bloqueio devolve a pancada, a largada passa por
 * cima do bloqueio. Se um numero do config quebrar um desses elos, o jogo
 * continua rodando — so' que com um botao que sempre vale mais que os outros.
 */

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const casa: Tocador = { side: 'home' };
/** O home joga em z negativo; o away defende em z positivo. */
const DO_AWAY = 1;
const NO_ALTO = v(0, ATHLETE.jumpHeight, 0.55);
const QUADRO = 1 / 60;

/** Uma quadra longe da origem e girada: o que so' funciona no espaco local aparece aqui. */
function campo(): { court: Court; ball: Ball; hitter: Hitter } {
  const court = new Court(v(26, 0, -4), Math.PI / 7);
  const ball = new Ball(court, { rede: [], postes: [] });
  ball.soltar();
  return { court, ball, hitter: new Hitter() };
}

/** Poe a bola num ponto local, bate, e devolve o voo dela em espaco local. */
function bater(acao: Acao, de: THREE.Vector3, alvo: THREE.Vector3, forca = 1): {
  velocidade: number; caiuEm: THREE.Vector3; voo: number; naRede: number;
} {
  const { court, ball, hitter } = campo();
  ball.teleportar(court.paraMundo(de, v(0, 0, 0)));
  const pes = court.paraMundo(v(de.x, Math.max(0, de.y - 2.35), de.z - 0.3), v(0, 0, 0));
  const sorteio = Math.random;
  Math.random = () => 0.5;
  try {
    const ok = acao === 'viagem' || acao === 'saque'
      ? hitter.sacar(ball, court, casa, court.paraMundo(alvo, v(0, 0, 0)), forca, 0, null, acao === 'viagem')
      : hitter.bater(ball, court, casa, acao, court.paraMundo(alvo, v(0, 0, 0)), pes, forca);
    assert.ok(ok, `${acao} saiu`);
  } finally {
    Math.random = sorteio;
  }
  assert.equal(hitter.ultimaAcao, acao);
  const velocidade = ball.velocidade.length();

  let naRede = -1;
  let voo = 0;
  const p = v(0, 0, 0);
  let zAntes = de.z;
  while (voo < 5) {
    ball.update(1 / 100);
    voo += 1 / 100;
    court.paraLocal(ball.posicao, p);
    if (zAntes < 0 && p.z >= 0) naRede = p.y;
    zAntes = p.z;
    if (p.y <= BALL.radius + 0.02) break;
  }
  return { velocidade, caiuEm: p.clone(), voo, naRede };
}

// ------------------------------------------------------------- o bloqueio

test('cortada na frente das maos para nelas, e volta pro campo de quem bateu', () => {
  const bola = v(0.1, 2.75, -0.5);
  const cortada = v(0, -3, 18);
  const b = lerBloqueio(bola, cortada, NO_ALTO, DO_AWAY, 0.05);
  assert.ok(b, 'as maos estavam la');
  assert.ok(b.limpo, 'em cheio');
  assert.ok(b.z < 0, 'as maos passam pro lado de quem ataca');

  const volta = voltaDoBloqueio(cortada, DO_AWAY, true, () => 0.5, v(0, 0, 0));
  assert.ok(volta.z < 0 && volta.y < 0, 'pra baixo, no campo dele');
  // Ate' o chao: cai dentro da quadra de quem atacou, e nao na zona livre.
  const t = (-volta.y - Math.sqrt(volta.y ** 2 + 2 * BALL.gravity * b.y)) / -BALL.gravity;
  const zFinal = b.z + volta.z * t;
  assert.ok(zFinal < -1 && zFinal > -COURT.length / 2, `caiu a ${zFinal.toFixed(1)} m`);
});

test('a varredura pega a bola que atravessaria as maos num quadro so', () => {
  // A 30 m/s sao 50 cm por quadro: de um quadro pro outro ela passa pelas maos.
  const b = lerBloqueio(v(0, 2.7, -0.55), v(0, -2, 30), NO_ALTO, DO_AWAY, QUADRO + 0.01);
  assert.ok(b);
  // E longe ainda nao e' agora: o contato so' existe no quadro em que acontece.
  assert.equal(lerBloqueio(v(0, 2.9, -3), v(0, -2, 30), NO_ALTO, DO_AWAY, QUADRO + 0.01), null);
});

test('na ponta dos dedos ela espirra pra cima, do lado de quem bloqueou', () => {
  const deLado = lerBloqueio(v(0.65, 2.7, -0.4), v(0, -2, 20), NO_ALTO, DO_AWAY, 0.05);
  assert.ok(deLado && !deLado.limpo);
  const noTopo = lerBloqueio(v(0, NO_ALTO.y + BLOQUEIO.alcance - 0.02, -0.2), v(0, 0, 20), NO_ALTO, DO_AWAY, 0.05);
  assert.ok(noTopo && !noTopo.limpo);

  const volta = voltaDoBloqueio(v(0, -2, 20), DO_AWAY, false, () => 0.5, v(0, 0, 0));
  assert.ok(volta.y > 0 && volta.z > 0, 'sobe, e fica com quem bloqueou');
});

test('o bloqueio tem furo: do lado, por cima, no chao, longe da rede e na bola lenta', () => {
  const forte = v(0, -2, 20);
  assert.equal(lerBloqueio(v(1.2, 2.7, -0.4), forte, NO_ALTO, DO_AWAY, 0.05), null, 'do lado');
  assert.equal(lerBloqueio(v(0, 3.5, -0.4), forte, NO_ALTO, DO_AWAY, 0.05), null, 'por cima');
  assert.equal(lerBloqueio(v(0, 2.7, -0.4), forte, v(0, 0, 0.55), DO_AWAY, 0.05), null, 'de pe a mao nao passa da fita com folga');
  assert.equal(lerBloqueio(v(0, 2.7, -0.4), forte, v(0, ATHLETE.jumpHeight, 1.6), DO_AWAY, 0.05), null, 'longe da rede');
  assert.equal(lerBloqueio(v(0, 2.7, -0.2), v(0, 1, 4), NO_ALTO, DO_AWAY, 0.2), null, 'largada passa');
  assert.equal(lerBloqueio(v(0, 2.7, -0.4), v(0, -2, -20), NO_ALTO, DO_AWAY, 0.05), null, 'bola indo embora');
  assert.equal(lerBloqueio(v(0, 2.7, 0.3), forte, NO_ALTO, DO_AWAY, 0.05), null, 'ja cruzou: e defesa');
});

test('no bloqueio espirrado a bola nasce acima da fita, e a contagem nao vira toque', () => {
  const arena = new Arena('teste', v(0, 0, 0), 0);
  const { match, ball, home, away } = arena;
  match.comecar();
  match.registrarToque('home', 'saque');
  assert.ok(match.rallyVivo);
  match.registrarToque('home', 'manchete');
  match.registrarToque('home', 'levantamento');
  ball.soltar();
  home.hitter.ultimaAcao = 'cortada';
  ball.ultimoTocador = home;

  away.sacando = false;
  away.bloquear({ x: 0.2, y: 2.5, z: -BLOQUEIO.plano, limpo: false });
  const p = arena.court.paraLocal(ball.posicao, v(0, 0, 0));
  assert.ok(p.y > COURT.netHeight + BALL.radius && p.z > 0, 'saiu por cima, do lado de quem bloqueou');
  assert.equal(away.hitter.ultimaAcao, 'bloqueio');
  assert.equal(match.toquesDoLado('away'), 0, 'bloqueio nao gasta toque');
  assert.equal(match.toquesDoLado('home'), 0, 'e quem atacou comeca de novo');
  assert.ok(match.rallyVivo);
});

test('na partida inteira: ele crava, ela esta na rede no alto, e a bola volta', () => {
  const arena = new Arena('teste', v(0, 0, 0), 0);
  const { match, ball, home, away, court } = arena;
  match.comecar();
  match.registrarToque('home', 'saque');
  for (const quem of [home, away]) { quem.sacando = false; quem.update = () => {}; }

  // Ela na rede, no alto do salto, na frente da bola dele.
  away.motor.colocarEm(court.paraMundo(v(0.1, 0, 0.6), v(0, 0, 0)), v(0, 0, 0));
  away.motor.pular();
  do away.motor.update(QUADRO); while (away.motor.velocidadeVertical > 1);
  assert.ok(away.podeBloquear);

  home.motor.colocarEm(court.paraMundo(v(0, 0, -1.4), v(0, 0, 0)), v(0, 0, 0));
  home.motor.posicao.y = 0.8;
  ball.teleportar(court.paraMundo(v(0, 3.05, -1.1), v(0, 0, 0)));
  ball.soltar();
  const sorteio = Math.random;
  Math.random = () => 0.5;
  assert.ok(home.hitter.bater(ball, court, home, 'cortada', court.paraMundo(v(0, 0, 6), v(0, 0, 0)), home.motor.posicao, 0.6));
  Math.random = sorteio;

  for (let i = 0; i < 30 && away.hitter.ultimaAcao !== 'bloqueio'; i++) arena.update(QUADRO);
  assert.equal(away.hitter.ultimaAcao, 'bloqueio');
  const volta = v(0, 0, 0).copy(ball.velocidade).applyQuaternion(court.quaternionInv);
  assert.ok(volta.z < 0, 'voltou pro lado de quem cravou');
  assert.ok(away.energia > 0, 'e o bloqueio enche o medidor');
});

// -------------------------------------------------------- largada e viagem

test('a largada passa da fita e cai curta, do lado da mira', () => {
  for (const de of [v(-2, 2.95, -0.8), v(1, 3.1, -2), v(0, 2.7, -3.6)]) {
    for (const z of [LARGADA.perto, 2.2, LARGADA.longe]) {
      const r = bater('largada', de, v(1.8, 0, z));
      const onde = `de ${de.toArray()} pra ${z}: caiu em ${r.caiuEm.toArray().map((n) => n.toFixed(2))}`;
      assert.ok(r.naRede > COURT.netHeight + BALL.radius, `nao raspa na fita — ${onde}`);
      assert.ok(r.caiuEm.z > 0.6 && r.caiuEm.z < LARGADA.longe + 0.8, onde);
      assert.ok(Math.abs(r.caiuEm.x - 1.8) < 0.5, onde);
      assert.ok(r.velocidade < BLOQUEIO.velocidadeMinima + 2.5, `lenta: ${r.velocidade.toFixed(1)} m/s`);
    }
  }
});

test('por mais que o contato espalhe, a largada nao cai no campo de quem largou', () => {
  const { court, ball, hitter } = campo();
  const p = v(0, 0, 0);
  for (let i = 0; i < 60; i++) {
    ball.teleportar(court.paraMundo(v(0, 2.9, -1.2), v(0, 0, 0)));
    // O corpo longe da bola: contato na ponta do braco, espalhando ao maximo.
    const pes = court.paraMundo(v(1.05, 0.8, -1.4), v(0, 0, 0));
    if (hitter.qualidadeDoContato(ball, pes) < 0.12) continue;
    hitter.update(1);
    assert.ok(hitter.bater(ball, court, casa, 'largada', court.paraMundo(v(0, 0, LARGADA.perto), v(0, 0, 0)), pes));
    ball.preverPouso(BALL.radius, p);
    court.paraLocal(p, p);
    assert.ok(p.z > 0.3, `caiu em z ${p.z.toFixed(2)}`);
  }
});

test('o viagem chega antes do saque de pe, e os dois passam da rede', () => {
  const alvo = v(1, 0, 6);
  const dePe = bater('saque', v(0.4, COURT.serveBallHeight, -8.6), alvo);
  const voando = bater('viagem', v(0.2, ATHLETE.jumpHeight + VIAGEM.acima, -8.5), alvo);
  for (const [nome, r] of [['de pe', dePe], ['viagem', voando]] as const) {
    assert.ok(r.naRede > COURT.netHeight + BALL.radius, `${nome}: ${r.naRede.toFixed(2)} na rede`);
    assert.ok(r.caiuEm.distanceTo(v(1, BALL.radius, 6)) < 0.6, `${nome}: caiu em ${r.caiuEm.toArray()}`);
  }
  assert.ok(voando.voo < dePe.voo * 0.8, `viagem ${voando.voo.toFixed(2)} s, de pe ${dePe.voo.toFixed(2)} s`);
});

test('ate a mira curta tem saque viagem: ele alonga o voo em vez de morrer na rede', () => {
  const r = bater('viagem', v(0, ATHLETE.jumpHeight + VIAGEM.acima, -8.5), v(0, 0, 2));
  assert.ok(r.naRede > COURT.netHeight + BALL.radius);
});

test('o salto diz o quanto subiu, igual na subida e na descida, e zero no chao', () => {
  const m = new Motor((posicao, out) => out.copy(posicao));
  assert.equal(m.fracaoDoSalto, 0);
  m.pular();
  const marcas: Array<{ y: number; f: number }> = [];
  for (let i = 0; i < 60 && !m.noChao || i === 0; i++) { m.update(1 / 100); marcas.push({ y: m.alturaDoSalto, f: m.fracaoDoSalto }); }
  const alto = marcas.reduce((a, b) => (b.y > a.y ? b : a));
  assert.ok(alto.f > 0.95, `no alto e' 1: ${alto.f}`);
  assert.equal(m.fracaoDoSalto, 0, 'pousou');
  m.mergulhar(v(0, 0, 1));
  m.update(1 / 100);
  assert.equal(m.fracaoDoSalto, 0, 'mergulho nao e salto');
});

// ------------------------------------------------------------------ a SUPER

test('a SUPER e o golpe mais rapido do jogo, e nem ela atravessa a rede', () => {
  const de = v(0, 3.1, -1.2);
  const alvo = v(0, 0, 6.5);
  const comum = bater('cortada', de, alvo, 1);
  const s = bater('super', de, alvo, 1);
  assert.ok(s.velocidade > comum.velocidade + 3, `${s.velocidade.toFixed(1)} contra ${comum.velocidade.toFixed(1)}`);
  assert.ok(s.naRede > COURT.netHeight + BALL.radius);
  assert.ok(s.velocidade <= BALL.maxSpeed);
});

test('defender a SUPER custa mais que defender qualquer cortada', () => {
  const { court, ball, hitter } = campo();
  const pes = court.paraMundo(v(0, 0, 5), v(0, 0, 0));
  ball.teleportar(court.paraMundo(v(0, 0.8, 4.6), v(0, 0, 0)));
  // Quem defende bem tambem paga: o que sobra acima da cortada nao tem desconto.
  hitter.defesa = 0.4;
  const com = (ms: number): number => {
    ball.velocidade.set(0, 0, ms);
    return hitter.qualidadeDoContato(ball, pes);
  };
  assert.ok(Math.abs(com(24) - com(22)) < 1e-6, 'da cortada cheia pra baixo nada mudou');
  assert.ok(com(SUPER.velocidade) < com(24) - 0.2);
});

test('a energia: passe limpo, soltar no ponto e defesa enchem; a SUPER nao se paga', () => {
  const base = { qualidade: 0.9, leitura: null, chegada: 6 } as const;
  const passe = energiaDoToque({ ...base, acao: 'manchete' });
  assert.ok(passe > 0);
  assert.equal(energiaDoToque({ ...base, acao: 'manchete', qualidade: 0.5 }), 0, 'passe meia-boca nao enche');
  assert.ok(energiaDoToque({ ...base, acao: 'manchete', chegada: 20, qualidade: 0.3 }) > passe, 'segurar uma pancada vale mais');
  assert.equal(energiaDoToque({ ...base, acao: 'manchete', chegada: 20, qualidade: 0.05 }), 0, 'queimou, nao segurou');
  assert.ok(energiaDoToque({ ...base, acao: 'cortada', leitura: 'zona' }) > 0);
  assert.equal(energiaDoToque({ ...base, acao: 'cortada', leitura: 'cedo' }), 0);
  assert.ok(energiaDoToque({ ...base, acao: 'cortada' }) > 0, 'a CPU nao tem barra');
  assert.equal(energiaDoToque({ ...base, acao: 'super', leitura: 'zona' }), 0);
});

test('a SUPER gasta o medidor inteiro, e partida nova comeca do zero', () => {
  const arena = new Arena('teste', v(0, 0, 0), 0);
  arena.home.ganharEnergia(2);
  assert.equal(arena.home.energia, 1);
  arena.home.hitter.ultimaAcao = 'super';
  arena.home.contarOToque();
  assert.equal(arena.home.energia, 0);
  arena.home.ganharEnergia(0.4);
  arena.match.comecar();
  assert.equal(arena.home.energia, 0);
});

// ---------------------------------------------------------- o nome do ponto

test('o ponto leva o nome do golpe que matou, e so se ele matou', () => {
  const p = (acao: Acao | null, respostas = 0, travessias = 2): string | null => destaqueDoPonto({ acao, respostas, travessias });
  assert.equal(p('saque', 0, 1), 'ACE!');
  assert.equal(p('viagem', 1, 1), 'ACE!', 'encostou e nao segurou: ainda e ace');
  assert.equal(p('saque', 2), null, 'passou e errou depois: o erro e dele');
  assert.equal(p('bloqueio'), 'BLOQUEIO!');
  assert.equal(p('super'), 'SUPER CORTADA!');
  assert.equal(p('largada', 1), 'LARGADA!');
  assert.equal(p('cortada'), 'CORTADA!');
  assert.equal(p('cortada', 3), null);
  assert.equal(p('manchete'), null, 'passe que cai nao tem nome');
  assert.equal(p(null, 1), null, 'ponto dado');
  assert.equal(p('cortada', 0, RALLY_LONGO), 'QUE RALLY!');
  assert.equal(p('bloqueio', 0, RALLY_LONGO), 'BLOQUEIO!', 'o golpe raro ganha do rally');
  for (const nome of ['ACE!', 'BLOQUEIO!', 'SUPER CORTADA!', 'LARGADA!', 'QUE RALLY!', 'CORTADA!'] as const) assert.ok(DESTAQUES.includes(nome));
});

test('quem reage a que: mao na cabeca so com motivo, bracos abertos so no ponto grande', () => {
  const r = (destaque: string | null, erro = false, acabou = false) =>
    reacoesAoPonto({ destaque: destaque as never, erro, acabou });
  assert.deepEqual(r(null), { fez: 'vibra', levou: null });
  assert.deepEqual(r('CORTADA!'), { fez: 'vibra', levou: null });
  assert.deepEqual(r(null, true), { fez: 'vibra', levou: 'lamenta' }, 'errou sozinho');
  assert.deepEqual(r('ACE!'), { fez: 'comemora', levou: 'lamenta' });
  assert.deepEqual(r(null, false, true), { fez: 'comemora', levou: 'lamenta' }, 'o ultimo ponto e sempre grande');
  assert.equal(golpeQueMatou({ acao: 'cortada', respostas: 1 }), 'cortada');
  assert.equal(golpeQueMatou({ acao: 'cortada', respostas: 2 }), null);
});

/** Leva a partida ate' `placar` e poe a bola pra morrer no campo do away. */
function ultimaBola(arena: Arena, home: number, away: number): void {
  arena.match.comecar();
  Object.assign(arena.match, { homeScore: home, awayScore: away });
  arena.match.registrarToque('home', 'saque');
  arena.home.aoComecarORally();
  arena.away.aoComecarORally();
  arena.ball.soltar();
  // Longe da CPU, e rapida: ela nao pode chegar.
  arena.away.motor.posicao.copy(arena.court.paraMundo(v(3.5, 0, 7), v(0, 0, 0)));
  arena.ball.teleportar(arena.court.paraMundo(v(-3, 0.6, 2), v(0, 0, 0)));
  arena.ball.velocidade.set(0, -9, 0);
  for (let i = 0; i < 12; i++) arena.update(QUADRO);
}
const humorDe = (a: Arena['home']): unknown => (a as unknown as { humor: unknown }).humor;

test('no ultimo ponto um comemora e o outro lamenta, parados; na partida seguinte ninguem lembra', () => {
  const arena = new Arena('teste', v(26, 0, 0), Math.PI / 2);
  ultimaBola(arena, 14, 9);
  assert.equal(arena.match.estadoAtual, 'acabou');
  assert.deepEqual([humorDe(arena.home), humorDe(arena.away)], ['comemora', 'lamenta']);
  assert.equal(arena.match.ultimoPonto?.virada, 'FIM DE JOGO');

  const parou = arena.away.motor.posicao.clone();
  let pulou = false;
  for (let i = 0; i < 90; i++) {
    arena.update(QUADRO);
    pulou ||= !arena.home.motor.noChao;
  }
  assert.ok(pulou, 'quem ganha o set pula');
  assert.ok(arena.away.motor.posicao.distanceTo(parou) < 1.5, 'quem perde nao sai correndo atras da bola morta');

  arena.match.comecar();
  assert.deepEqual([humorDe(arena.home), humorDe(arena.away)], [null, null]);
});

test('desistir encerra: o outro vence, ninguem fica com a bola na mao, e nenhum evento toca', () => {
  const arena = new Arena('teste', v(0, 0, 0), 0);
  let eventos = 0;
  arena.match.eventos.partidaAcabou = () => { eventos++; };
  arena.match.comecar();
  assert.ok(arena.home.sacando && arena.ball.presa);
  arena.match.encerrar('away');
  assert.deepEqual([arena.match.estadoAtual, arena.match.vencedor, eventos], ['acabou', 'away', 0]);
  assert.ok(!arena.home.sacando && !arena.away.sacando && !arena.ball.presa);
});

test('recompor devolve cada um ao lugar dele, no chao e sem humor', () => {
  const arena = new Arena('teste', v(26, 0, 0), Math.PI / 2);
  ultimaBola(arena, 14, 9);
  while (arena.home.motor.noChao) arena.update(QUADRO);
  arena.recompor();
  for (const a of [arena.home, arena.away]) {
    assert.ok(a.motor.noChao && a.objeto.position.y < 0.01, `${a.side} pendurado a ${a.objeto.position.y.toFixed(2)} m`);
    assert.equal(humorDe(a), null);
  }
});

test('duas CPUs jogam uma partida inteira com as jogadas todas, e ninguem trava', () => {
  let semente = 7;
  const sorteio = Math.random;
  Math.random = () => {
    semente = (semente * 1664525 + 1013904223) >>> 0;
    return semente / 0x100000000;
  };
  try {
    const arena = new Arena('teste', v(26, 0, 0), Math.PI / 2);
    const vistas = new Set<string>();
    let pontos = 0;
    arena.match.eventos.pontoFeito = () => { pontos++; };
    arena.match.comecar();
    // Dez minutos: em cinco, dois ralis compridos ja' faziam a mesma partida passar ou nao.
    for (let i = 0; i < 60 * 60 * 10; i++) {
      arena.update(QUADRO);
      for (const quem of [arena.home, arena.away]) if (quem.hitter.ultimaAcao) vistas.add(quem.hitter.ultimaAcao);
    }
    assert.ok(pontos >= 24, `${pontos} pontos em dez minutos`);
    for (const acao of ['saque', 'manchete', 'cortada', 'largada', 'bloqueio', 'super']) assert.ok(vistas.has(acao), `nunca saiu ${acao}: ${[...vistas]}`);
  } finally {
    Math.random = sorteio;
  }
});
