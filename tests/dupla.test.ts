import './apoio/dom-de-mentira';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { AI_SKILL, ATHLETE, COLORS, COURT, DUPLA } from '../src/config';
import {
  alvoDoLevantamento, alvoDoPasse, chamarOAtaque, donoDaBola, lugarDaCobertura, lugarDaPassada, lugarNaDefesa, quaoVazio,
  type Candidato, type NaQuadra,
} from '../src/match/dupla';
import type { AIPlayer } from '../src/players/AI';
import { VISUAL_PADRAO, parecidas } from '../src/players/corpos';
import { Human } from '../src/players/Human';
import { Arena } from '../src/world/Arena';

const QUADRO = 1 / 60;
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const em = (x: number, rede: number): NaQuadra => ({ x, rede });
const cand = (x: number, rede: number, mais: Partial<Candidato> = {}): Candidato =>
  ({ x, rede, velocidade: ATHLETE.moveSpeed, livre: true, humano: false, ...mais });

// ---------------------------------------------------------- de quem e' a bola

test('a bola e de quem chega antes, e na duvida e de quem joga', () => {
  const a = cand(-2, 5.3);
  const b = cand(2, 5.3);
  assert.equal(donoDaBola(em(-3, 6), 1, a, b, null), 0);
  assert.equal(donoDaBola(em(3, 6), 1, a, b, null), 1);
  assert.equal(donoDaBola(em(0, 6), 1, a, { ...b, humano: true }, null), 1);
  assert.equal(donoDaBola(em(0, 6), 1, { ...a, humano: true }, b, null), 0);
  assert.equal(donoDaBola(em(-3, 6), 1, a, { ...b, humano: true }, null), 0, 'a do parceiro continua dele');
  assert.equal(donoDaBola(em(-2, 6), 1, { ...a, livre: false }, b, null), 1, 'quem esta no chao nao vai');
});

test('a bola nao fica trocando de dono: so se o outro chega bem antes', () => {
  const queda = em(0.3, 6);
  const a = cand(-2, 5.3);
  const b = cand(2, 5.3);
  assert.equal(donoDaBola(queda, 1.2, a, b, null), 1);
  assert.equal(donoDaBola(queda, 1.2, a, b, 0), 0, 'ja era dele, e a diferenca e pequena');
  assert.equal(donoDaBola(queda, 1.2, a, cand(0.4, 6), 0), 1, 'o outro esta em cima dela');
});

test('faltando pouco, ela so troca de mao pra ser salva', () => {
  const queda = em(0, 6);
  const longe = cand(-3.9, 1);
  const perto = cand(0.5, 6);
  assert.equal(donoDaBola(queda, 0.3, longe, perto, 0), 1);
  assert.equal(donoDaBola(queda, 0.3, cand(-1, 6), perto, 0), 0, 'ele chega: continua dele');
});

// --------------------------------------------------------- pra onde vai cada toque

test('o passe vai pro meio, perto da rede, e espera por quem esta la atras', () => {
  for (const x of [-3.9, 0, 3.9]) {
    const p = alvoDoPasse(em(x, 6), em(-x, 3), em(0, 0));
    assert.ok(Math.abs(p.x) <= DUPLA.passe.limite && p.rede >= DUPLA.passe.rede && p.rede < 3);
  }
  assert.ok(alvoDoPasse(em(0, 6), em(0, 7), em(0, 0)).rede > alvoDoPasse(em(0, 6), em(0, 2), em(0, 0)).rede);
});

test('o levantamento sai na faixa de quem corta, longe do corpo de quem levantou, e dentro da quadra', () => {
  for (let corta = -4; corta <= 4; corta += 0.25) {
    for (let levanta = -2; levanta <= 2; levanta += 0.25) {
      const p = alvoDoLevantamento(em(corta, 4), em(levanta, 2), em(0, 0));
      assert.ok(Math.abs(p.x) <= DUPLA.levantamento.limite && p.rede > 0.5 && p.rede < 2);
      assert.ok(Math.abs(p.x - levanta) >= DUPLA.levantamento.afasta - 1e-9, `corta ${corta}, levanta ${levanta}: ${p.x}`);
    }
  }
  assert.ok(alvoDoLevantamento(em(2.5, 4), em(0, 2), em(0, 0)).x > 2);
});

test('quem levantou canta onde esta vazio', () => {
  const out = em(0, 0);
  // A bola do nosso lado, a 1,2 m da rede.
  const chamar = (xDaBola: number, ...eles: NaQuadra[]): string => chamarOAtaque(em(xDaBola, -1.2), eles, out);

  assert.equal(chamar(2.5, em(-2, 5), em(0, 5)), 'PARALELA');
  assert.ok(out.x > 0, 'a paralela e do lado de quem corta');
  assert.equal(chamar(-2.5, em(2, 5), em(0, 5)), 'PARALELA');
  assert.ok(out.x < 0, 'dos dois lados');
  assert.equal(chamar(2.5, em(2.5, 5), em(0.5, 6.5)), 'DIAGONAL');
  assert.ok(out.x < 0);
  assert.equal(chamar(2.5, em(-2, 5.3), em(2, 5.3)), 'FUNDO');
});

test('com alguem na rede ele nunca manda bater no bloqueio', () => {
  const vistas = new Set<string>();
  const out = em(0, 0);
  for (let x = -3; x <= 3; x += 0.5) {
    for (let fundo = -3; fundo <= 3; fundo += 0.25) {
      vistas.add(chamarOAtaque(em(x, -1.2), [em(x * 0.8, 0.9), em(fundo, 5.5)], out));
      assert.ok(Math.sign(out.x) !== Math.sign(x || 1), 'pro lado aberto');
    }
  }
  assert.deepEqual([...vistas].sort(), ['DIAGONAL', 'LARGA']);
});

test('quem passa na frente das maos conta como tapado', () => {
  const alvo = em(3, 6);
  const longe = em(-3, 5);
  assert.ok(quaoVazio(alvo, em(2.5, -1), [em(2.6, 0.5), longe]) < quaoVazio(alvo, em(2.5, -1), [em(-0.5, 0.5), longe]));
});

test('defendendo: meia quadra pra cada um, ou um na rede e o outro no fundo', () => {
  const a = lugarNaDefesa(em(-1.5, 4), em(1.5, 4), 0, false, 1, 0, em(0, 0));
  const b = lugarNaDefesa(em(1.5, 4), em(-1.5, 4), 0, false, -1, 0, em(0, 0));
  assert.deepEqual([a.x, b.x], [-DUPLA.base.x, DUPLA.base.x], 'cada um na metade em que ja esta');
  const juntos = [1, -1].map((pista) => lugarNaDefesa(em(0, 4), em(0, 4), 0, false, pista, 0, em(0, 0)).x);
  assert.equal(juntos[0], -juntos[1]!, 'um em cima do outro: a pista desempata');
  const fundo = lugarNaDefesa(em(-2, 5), em(1, 1), 3, true, -1, 0, em(0, 0));
  assert.ok(fundo.x < 0 && fundo.rede > DUPLA.base.rede, 'na diagonal da bola, atras');
});

test('todo lugar da dupla fica dentro da quadra', () => {
  for (const x of [-4.8, -2, 0, 2, 4.8]) {
    for (const p of [
      lugarDaPassada(em(x, 6), em(0, 0)), lugarDaCobertura(em(x, 1), em(0, 0)),
      ...[-1, 0, 1].flatMap((torta) => [
        lugarNaDefesa(em(x, 6), em(-x, 6), x, false, 1, torta, em(0, 0)),
        lugarNaDefesa(em(x, 6), em(-x, 1), x, true, 1, torta, em(0, 0)),
      ]),
    ]) assert.ok(Math.abs(p.x) <= COURT.width / 2 && p.rede > 0 && p.rede < COURT.length / 2);
  }
});

// ------------------------------------------------------------------ em quadra

function comSorteio<T>(semente: number, f: () => T): T {
  const de = Math.random;
  Math.random = () => {
    semente = (semente * 1664525 + 1013904223) >>> 0;
    return semente / 0x100000000;
  };
  try { return f(); } finally { Math.random = de; }
}

function quadra(nivel: keyof typeof AI_SKILL = 'normal'): Arena {
  const arena = new Arena('teste', v(26, 0, 0), Math.PI / 2);
  arena.usarDupla(true);
  for (const a of arena.atletas) (a as AIPlayer).assumir(null, AI_SKILL[nivel]);
  return arena;
}

test('dois de cada lado: cada um sabe quem sao os outros, e o parceiro espera o saque na rede', () => {
  const arena = quadra();
  assert.equal(arena.atletas.length, 4);
  assert.ok(arena.emDupla);
  for (const a of arena.atletas) {
    assert.deepEqual(a.adversarios.map((o) => o.side), a.side === 'home' ? ['away', 'away'] : ['home', 'home']);
    assert.ok(a.parceiro && a.parceiro !== a && a.parceiro.side === a.side && a.parceiro.parceiro === a);
  }
  arena.match.comecar();
  const [saca, parceiro] = arena.doLado('home');
  assert.ok(saca!.sacando && !parceiro!.sacando);
  const naRede = Math.abs(arena.court.distanciaAteRede(parceiro!.posicao));
  assert.ok(Math.abs(naRede - DUPLA.frente.rede) < 0.01);
  for (const a of arena.doLado('away')) {
    assert.ok(Math.abs(Math.abs(arena.court.distanciaAteRede(a.posicao)) - DUPLA.base.rede) < 0.01);
  }

  arena.usarDupla(false);
  assert.equal(arena.atletas.length, 2);
  assert.ok(!arena.emDupla && arena.home.parceiro === null);
  assert.deepEqual(arena.home.adversarios, [arena.away]);
});

test('a dupla joga junto: recebe um, levanta o outro, corta o primeiro, e ninguem toca duas vezes', () => comSorteio(7, () => {
  const arena = quadra();
  const vistos = new Map(arena.atletas.map((a) => [a, 0]));
  const acoes = new Set<string>();
  let anterior: unknown = null;
  let posse: string[] = [];
  let lado = '';
  let armadas = 0;
  let pontos = 0;
  let voo = 0;
  arena.match.eventos.pontoFeito = () => { pontos++; anterior = null; lado = ''; };
  arena.match.comecar();
  for (let i = 0; i < 60 * 60 * 5; i++) {
    arena.update(QUADRO);
    for (const a of arena.atletas) {
      if (a.hitter.toques === vistos.get(a)) continue;
      vistos.set(a, a.hitter.toques);
      const acao = a.hitter.ultimaAcao!;
      acoes.add(acao);
      if (acao === 'cortada') voo = Math.max(voo, a.posicao.y);
      if (acao !== 'bloqueio') assert.notEqual(anterior, a, `dois toques seguidos: ${acao}`);
      anterior = acao === 'bloqueio' ? null : a;
      if (a.side !== lado) posse = [];
      lado = a.side;
      posse.push(acao);
      if (posse.length === 3 && /cortada|super|largada/.test(acao)) armadas++;
    }
  }
  assert.ok(pontos >= 15, `${pontos} pontos em cinco minutos`);
  assert.ok(armadas >= 20, `${armadas} jogadas de tres toques`);
  assert.ok(voo > 0.6, 'cortada e no alto do pulo');
  for (const acao of ['saque', 'manchete', 'levantamento', 'cortada', 'largada', 'bloqueio']) assert.ok(acoes.has(acao), `nunca saiu ${acao}`);
}));

test('os quatro sacam', () => comSorteio(3, () => {
  const arena = quadra('facil');
  const sacou = new Set<unknown>();
  arena.match.comecar();
  for (let i = 0; i < 60 * 60 * 5 && sacou.size < 4; i++) {
    arena.update(QUADRO);
    for (const a of arena.atletas) if (a.sacando) sacou.add(a);
  }
  assert.equal(sacou.size, 4);
}));

test('os parceiros nao ocupam o mesmo lugar', () => comSorteio(5, () => {
  const arena = quadra('dificil');
  arena.match.comecar();
  let juntos = 0;
  let quadros = 0;
  for (let i = 0; i < 60 * 60 * 4; i++) {
    arena.update(QUADRO);
    if (!arena.match.rallyVivo) continue;
    quadros++;
    for (const lado of ['home', 'away'] as const) {
      const [a, b] = arena.doLado(lado);
      if (Math.hypot(a!.posicao.x - b!.posicao.x, a!.posicao.z - b!.posicao.z) < 0.45) juntos++;
    }
  }
  assert.ok(juntos / quadros < 0.01, `${(100 * juntos / quadros).toFixed(1)}% do rally um dentro do outro`);
}));

test('entrar e sair da quadra no meio do ponto deixa a dupla de pe', () => {
  const arena = quadra();
  arena.match.comecar();
  const parceiro = arena.doLado('home')[1]!;
  // O saque e' do primeiro da casa: quem entra no lugar dele herda a bola.
  const eu = new Human('EU', 'home', 0, arena.court, arena.ball, arena.rally);
  arena.ocupar('home', eu);
  assert.equal(arena.humano, eu);
  assert.ok(eu.sacando && arena.ball.presa);
  assert.equal(eu.parceiro, parceiro);
  assert.equal(arena.match.atletaDoSaque, eu);
  assert.ok(arena.doLado('away').every((a) => a.adversarios.includes(eu)));
  arena.liberar('home');
  assert.equal(arena.humano, null);
  assert.ok(arena.home.sacando && arena.home.parceiro === parceiro && arena.atletas.length === 4);
});

test('um time, uma camisa: o segundo veste a do primeiro, e quem troca e o outro lado', () => {
  const arena = quadra();
  const camisa = (a: { visualAtual: { camisa: number | null } }): number => a.visualAtual.camisa!;
  const azul = { ...VISUAL_PADRAO, camisa: COLORS.home };

  arena.home.vestir(azul);
  arena.away.vestir({ ...azul, tronco: 'suit' });
  arena.uniformizar();
  assert.equal(camisa(arena.home), COLORS.home);
  assert.equal(camisa(arena.segundo('home')!), COLORS.home);
  assert.ok(!parecidas(camisa(arena.away), COLORS.home), 'dois times de azul');
  assert.equal(camisa(arena.segundo('away')!), camisa(arena.away));

  // Quem joga aqui e' que e' de casa, esteja do lado que estiver.
  const eu = new Human('EU', 'away', 0, arena.court, arena.ball, arena.rally);
  eu.vestir(azul);
  arena.ocupar('away', eu);
  assert.equal(camisa(eu), COLORS.home);
  assert.equal(camisa(arena.segundo('away')!), COLORS.home);
  assert.ok(!parecidas(camisa(arena.home), COLORS.home));
  assert.equal(camisa(arena.segundo('home')!), camisa(arena.home));

  arena.liberar('away');
  assert.equal(camisa(arena.home), COLORS.home, 'sem ninguem jogando, casa volta a ser casa');
});
