import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ATAQUE } from '../src/config';
import { DESTAQUES } from '../src/match/jogadas';

import {
  A, BufferDeFotos, TAMANHO_DO_ATLETA, comandoParado, gerarCodigo, interpolar, lerCodigo, lerMensagem,
  type Comando, type Foto,
} from '../src/online/protocolo';

/** Um comando parado com o que o caso pede por cima. */
const comando = (c: Partial<Comando> = {}): Comando => ({ ...comandoParado(), ...c });

/**
 * O que estes testes protegem: o visitante desenha o que o fio diz. Uma foto
 * aceita sem conferir trava o jogo dele (um campo que falta vira NaN e o
 * atleta some); uma interpolacao que mistura o discreto mostra o atleta
 * sacando e correndo ao mesmo tempo.
 */

const atleta = (x: number, toques = 0): number[] => {
  const v = new Array<number>(TAMANHO_DO_ATLETA).fill(0);
  v[A.px] = x; v[A.toques] = toques; v[A.chao] = 1;
  return v;
};
const foto = (t: number, x: number, extra: Partial<Foto> = {}): Foto => ({
  t, b: [x, 1, 0], bv: [0, 0, 0], bp: false, home: atleta(x), away: atleta(-x), pl: [0, 0], sq: 'home', e: 'rally',
  rs: null, ec: -1, sn: [0, 0, 0], pv: 15, tl: [0, 0], ...extra,
});

test('codigo da sala: 4 letras sem I nem O, e a leitura aceita minuscula e espaco', () => {
  for (let i = 0; i < 50; i++) {
    const c = gerarCodigo();
    assert.match(c, /^[A-HJ-NP-Z]{4}$/);
  }
  assert.equal(lerCodigo(' abcd '), 'ABCD');
  assert.equal(lerCodigo('AB1D'), null);
  assert.equal(lerCodigo('ABC'), null);
  assert.equal(lerCodigo('OIAB'), null);
});

test('mensagem estranha nao entra: JSON quebrado, tipo desconhecido, campo faltando', () => {
  assert.equal(lerMensagem('{'), null);
  assert.equal(lerMensagem('{"tipo":"hackear"}'), null);
  const f = foto(1, 0) as unknown as Record<string, unknown>;
  delete f.b;
  assert.equal(lerMensagem(JSON.stringify({ tipo: 'foto', foto: f })), null);
  assert.ok(lerMensagem(JSON.stringify({ tipo: 'foto', foto: foto(1, 0) })));
});

test('o nome do lance viaja com o ponto, e nome inventado nao entra', () => {
  const ponto = (destaque: unknown) => lerMensagem(JSON.stringify({ tipo: 'ponto', lado: 'away', motivo: 'BOLA NO CHAO', destaque }));
  for (const d of DESTAQUES) {
    const m = ponto(d);
    assert.ok(m && m.tipo === 'ponto' && m.destaque === d);
  }
  const semNome = ponto(null);
  assert.ok(semNome && semNome.tipo === 'ponto' && semNome.destaque === null);
  const inventado = ponto('<b>oi</b>');
  assert.ok(inventado === null || (inventado.tipo === 'ponto' && inventado.destaque === null));
});

test('o fim traz os numeros dos dois, e a virada do ponto chega conferida', () => {
  const n = [15, 2, 9, 1, 24.6, 60, 41, 5];
  const fim = (numeros: unknown) => lerMensagem(JSON.stringify({ tipo: 'fim', vencedor: 'home', placar: [15, 9], numeros }));
  assert.deepEqual(fim([n, n]), { tipo: 'fim', vencedor: 'home', placar: [15, 9], numeros: [n, n] });
  for (const torto of [undefined, [n], [n, n.slice(1)], [n, [...n.slice(1), 'x']]]) assert.equal(fim(torto), null);

  const ponto = (virada: unknown) => lerMensagem(JSON.stringify({ tipo: 'ponto', lado: 'home', motivo: 'BOLA FORA', destaque: null, virada }));
  const certo = ponto('EMPATOU');
  assert.ok(certo && certo.tipo === 'ponto' && certo.virada === 'EMPATOU');
  const torto = ponto('<b>oi</b>');
  assert.ok(torto && torto.tipo === 'ponto' && torto.virada === null, 'o ponto vale; o texto inventado, nao');
});

test('comando de fora nao corre mais rapido que o jogo deixa', () => {
  const m = lerMensagem(JSON.stringify({ tipo: 'comando', comando: comando({ d: [3, 4], k: 9 }) }));
  assert.ok(m && m.tipo === 'comando');
  if (m && m.tipo === 'comando') {
    assert.ok(Math.abs(Math.hypot(...m.comando.d) - 1) < 1e-9);
    assert.equal(m.comando.k, ATAQUE.cargaMaxima, 'barra acima do teto vira o teto');
  }
  assert.equal(lerMensagem(JSON.stringify({ tipo: 'comando', comando: comando({ d: [NaN, 0] }) })), null);
  assert.equal(lerMensagem(JSON.stringify({ tipo: 'comando', comando: comando({ c: [1, 2, 3] }) })), null,
    'corpo do tamanho errado nao entra');
});

test('a posicao interpola, o discreto vem da foto mais perto', () => {
  const a = foto(0, 0);
  const b = foto(1, 10);
  b.home[A.toques] = 3;
  const meio = interpolar(a, b, 0.25);
  assert.equal(meio.home[A.px], 2.5);
  assert.equal(meio.b[0], 2.5);
  assert.equal(meio.home[A.toques], 0, 'antes da metade, ainda a foto de antes');
  assert.equal(interpolar(a, b, 0.75).home[A.toques], 3);
});

test('bola que vai pra mao do sacador salta, nao voa', () => {
  const a = foto(0, 0);
  const b = foto(1, 10, { bp: true });
  assert.equal(interpolar(a, b, 0.3).b[0], 0);
  assert.equal(interpolar(a, b, 0.7).b[0], 10);
});

test('o buffer amostra entre fotos, descarta a fora de ordem e nao extrapola', () => {
  const buf = new BufferDeFotos();
  buf.inserir(foto(1, 0));
  buf.inserir(foto(2, 10));
  buf.inserir(foto(1.5, 99)); // chegou atrasada: fora
  assert.equal(buf.amostrar(1.5)!.home[A.px], 5);
  assert.equal(buf.amostrar(0)!.home[A.px], 0);
  assert.equal(buf.amostrar(9)!.home[A.px], 10);
});

import * as THREE from 'three';
import { Court } from '../src/world/Court';
import { EntradaRemota } from '../src/online/EntradaRemota';

test('entrada remota: o contador que sobe vira UM aperto, e o primeiro comando so\' marca', () => {
  const e = new EntradaRemota(new Court());
  const cmd = (pulos: number, tq = false) => comando({ tq, n: [pulos, 0, 0] });
  e.receber(cmd(5));
  assert.equal(e.wasPressed('Space'), false, 'chegar com contador alto nao pula');
  e.receber(cmd(6));
  assert.equal(e.wasPressed('Space'), true);
  e.fimDoQuadro();
  assert.equal(e.wasPressed('Space'), false, 'vale um quadro so');
  e.receber(cmd(6));
  assert.equal(e.wasPressed('Space'), false, 'comando repetido nao pula de novo');
  e.receber(cmd(6, true));
  assert.equal(e.isDown('KeyE'), true, 'segurar o toque vem no estado');
});

test('entrada remota: direcao e mira em espaco local viram mundo pela quadra de quem simula', () => {
  const quadra = new Court(new THREE.Vector3(26, 0, 0), Math.PI / 2);
  const e = new EntradaRemota(quadra);
  e.receber(comando({ d: [0, 1], m: [1, 2] }));
  const d = e.direcao(new THREE.Vector3());
  assert.ok(Math.abs(d.length() - 1) < 1e-9, 'girar nao muda o tamanho da direcao');
  const m = new THREE.Vector3();
  assert.equal(e.mira(m), true);
  const volta = quadra.paraLocal(m, new THREE.Vector3());
  assert.ok(Math.abs(volta.x - 1) < 1e-6 && Math.abs(volta.z - 2) < 1e-6);
});

import { Motor } from '../src/players/Motor';
import { aplicarAtleta, fotografarAtleta } from '../src/online/sincronia';
import type { Athlete } from '../src/players/Athlete';

test('atleta vai e volta pelo fio entre DUAS quadras diferentes, e chega no mesmo lugar dela', () => {
  // O anfitriao joga numa quadra girada e deslocada; o visitante desenha noutra.
  const deLa = new Court(new THREE.Vector3(26, 0, -4), Math.PI / 3);
  const daqui = new Court(new THREE.Vector3(-10, 0, 7), -Math.PI / 5);
  const livre = (p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 => out.copy(p);
  const fingir = (m: Motor) => ({
    motor: m, sacando: true,
    hitter: { toques: 7, ultimaAcao: 'cortada', ultimaQualidade: 0.8, ultimaLeitura: 'zona', ultimaVelocidade: 21.5 },
  }) as unknown as Athlete;

  const original = new Motor(livre);
  original.colocarEm(deLa.paraMundo(new THREE.Vector3(1.5, 0, -3)), new THREE.Vector3(1, 0, 0).applyQuaternion(deLa.quaternion));
  original.moverPara(new THREE.Vector3(0, 0, 1).applyQuaternion(deLa.quaternion));
  for (let i = 0; i < 30; i++) original.update(1 / 60);

  const fio = JSON.parse(JSON.stringify(fotografarAtleta(fingir(original), deLa))) as number[];
  const copia = { motor: new Motor(livre), sacando: false, hitter: {} } as unknown as Athlete;
  aplicarAtleta(fio, copia, daqui);

  const localOriginal = deLa.paraLocal(original.posicao, new THREE.Vector3());
  const localCopia = daqui.paraLocal(copia.motor.posicao, new THREE.Vector3());
  assert.ok(localOriginal.distanceTo(localCopia) < 1e-6, 'mesmo ponto da quadra');
  assert.ok(Math.abs(original.velocidadeHorizontal.length() - copia.motor.velocidadeHorizontal.length()) < 1e-6,
    'a velocidade gira e nao encolhe');
  assert.equal(copia.sacando, true);
  assert.equal(copia.hitter.toques, 7);
  assert.equal(copia.hitter.ultimaAcao, 'cortada');
  // Como saiu o golpe vai junto: e' o que o visitante escreve em cima do atleta dele.
  assert.equal(copia.hitter.ultimaQualidade, 0.8);
  assert.equal(copia.hitter.ultimaLeitura, 'zona');
  assert.equal(copia.hitter.ultimaVelocidade, 21.5);
});

import { aplicarCorpo } from '../src/online/sincronia';

test('entrada remota: com o corpo junto, pulo e mergulho NAO viram tecla (ja aconteceram la)', () => {
  const e = new EntradaRemota(new Court());
  const corpo = atleta(0);
  e.receber(comando({ c: corpo, n: [1, 1, 1] }));
  e.receber(comando({ c: corpo, n: [2, 2, 2], k: 0.8 }));
  assert.equal(e.wasPressed('Space'), false, 'pular de novo aqui seria pular duas vezes');
  assert.equal(e.wasPressed('KeyC'), false);
  assert.equal(e.wasPressed('KeyR'), true, 'levantar e decisao de toque: continua tecla');
  assert.equal(e.carga(), 0.8, 'a barra que vale e a da tela de la');
});

test('o corpo que vem do visitante mexe no motor, e so nele: saque e toques sao da partida', () => {
  const livre = (p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 => out.copy(p);
  const quadra = new Court();
  const a = { motor: new Motor(livre), sacando: true, hitter: { toques: 3, ultimaAcao: 'saque' } } as unknown as Athlete;
  const v = atleta(2.5, 99);
  v[A.sacando] = 0;
  aplicarCorpo(v, a, quadra);
  assert.ok(Math.abs(quadra.paraLocal(a.motor.posicao, new THREE.Vector3()).x - 2.5) < 1e-9);
  assert.equal(a.sacando, true);
  assert.equal(a.hitter.toques, 3);
});

test('colocar o atleta conta, e a conta vai no fio: e assim que o visitante sabe que foi posto no saque', () => {
  const livre = (p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 => out.copy(p);
  const m = new Motor(livre);
  const a = { motor: m, sacando: false, hitter: { toques: 0, ultimaAcao: null } } as unknown as Athlete;
  const antes = fotografarAtleta(a, new Court())[A.colocado];
  m.colocarEm(new THREE.Vector3(1, 0, 1), new THREE.Vector3(0, 0, 1));
  assert.equal(fotografarAtleta(a, new Court())[A.colocado], antes! + 1);
  m.moverPara(new THREE.Vector3(1, 0, 0));
  m.update(1 / 60);
  assert.equal(fotografarAtleta(a, new Court())[A.colocado], antes! + 1, 'andar nao e ser colocado');
});

import { ONLINE } from '../src/config';
import { RelogioDoAnfitriao } from '../src/online/relogio';

test('relogio: rede estavel desenha perto do piso, rede que sacode empurra pra tras, e o teto segura', () => {
  const r = new RelogioDoAnfitriao();
  assert.equal(r.pronto, false);
  const desvio = 100; // o relogio de la' esta' 100 s na frente
  const viagem = 0.04;
  for (let i = 0; i < 90; i++) {
    const t = i / 30;
    r.aoReceberFoto(t + desvio, t + viagem);
  }
  assert.equal(r.pronto, true);
  const estavel = r.atraso;
  assert.ok(estavel <= 1 / 30 + 0.02, `rede estavel: ${estavel}`);
  // O desenho cai `atraso` atras da foto mais nova que chegaria agora.
  const agora = 3 + viagem;
  assert.ok(Math.abs(r.instanteDoDesenho(agora) - (3 + desvio - estavel)) < 0.01);

  for (let i = 90; i < 180; i++) {
    const t = i / 30;
    r.aoReceberFoto(t + desvio, t + viagem + (i % 3 === 0 ? 0.08 : 0));
  }
  assert.ok(r.atraso > estavel + 0.05, 'fotos atrasando 80 ms puxam o desenho pra tras');
  for (let i = 180; i < 200; i++) r.aoReceberFoto(i / 30 + desvio, i / 30 + viagem + (i % 2 ? 2 : 0) * 0.4);
  assert.ok(r.atraso <= ONLINE.atrasoMaximo);
});

test('relogio: a ida e volta pega a volta mais rapida, e a chegada soma ela ao relogio de la', () => {
  const r = new RelogioDoAnfitriao();
  for (let i = 0; i < 30; i++) r.aoReceberFoto(i / 30 + 50, i / 30 + 0.03);
  // Ecos com 60 ms de rede mais ate' 33 ms esperando a proxima foto.
  for (let i = 0; i < 60; i++) r.aoReceberEco(i, i + 0.06 + (i % 4) * 0.011);
  assert.ok(Math.abs(r.rtt - 0.06) < 0.01, `ida e volta ${r.rtt}`);
  const agora = 10;
  // O relogio de la' e' o daqui + 50. Um comando mandado agora viaja 0,03 s
  // (metade da ida e volta) e chega la' as agora + 50,03.
  assert.ok(Math.abs(r.instanteDaChegada(agora) - (agora + 50 + 0.03)) < 0.015);
});

import { BALL, COURT, REDE } from '../src/config';
import { AABB } from '../src/core/math';
import { preverBola } from '../src/online/previsao';
import type { Colisores } from '../src/world/buildCourt';

test('bola prevista: adiantar a foto velha e a foto nova dao no mesmo ponto, e ela quica no chao', () => {
  const quadra = new Court(new THREE.Vector3(12, 0, -3), 0.7);
  const saia = COURT.netHeight - COURT.netDepth;
  const colisores: Colisores = {
    rede: [AABB.fromCenterSize(0, saia / 2, 0, REDE.meiaLargura * 2, saia, COURT.netThickness)],
    postes: [],
  };
  // Uma bola no campo de la', subindo; a foto "nova" e' ela 0,1 s depois.
  const p0: [number, number, number] = [1, 2, 4];
  const v0: [number, number, number] = [0.5, 4, 2];
  const pNova = new THREE.Vector3();
  const vNova = new THREE.Vector3();
  preverBola(quadra, colisores, p0, v0, 0.1, pNova, vNova);
  const pl = quadra.paraLocal(pNova, new THREE.Vector3());
  const vl = vNova.clone().applyQuaternion(quadra.quaternionInv);

  const deVelha = new THREE.Vector3();
  const deNova = new THREE.Vector3();
  const lixo = new THREE.Vector3();
  preverBola(quadra, colisores, p0, v0, 0.3, deVelha, lixo);
  preverBola(quadra, colisores, [pl.x, pl.y, pl.z], [vl.x, vl.y, vl.z], 0.2, deNova, lixo);
  assert.ok(deVelha.distanceTo(deNova) < 1e-6, `as duas previsoes divergem ${deVelha.distanceTo(deNova)}`);

  // Dois segundos depois ela ja' caiu: nunca abaixo do chao.
  const caiu = new THREE.Vector3();
  preverBola(quadra, colisores, p0, v0, 2, caiu, lixo);
  assert.ok(quadra.paraLocal(caiu, new THREE.Vector3()).y >= BALL.radius - 1e-6);
});
