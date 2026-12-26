import { test } from 'node:test';
import assert from 'node:assert/strict';

import { TOQUE } from '../src/config';
import {
  Estatisticas, TAMANHO_DOS_NUMEROS, lerVirada, linhasDoFim, numerosDoFio, numerosParaFio, textosDoPonto, type Virada,
} from '../src/match/estatisticas';
import type { Ponto } from '../src/match/Match';
import type { Side } from '../src/world/Court';

/** Joga uma lista de pontos (h = casa, a = fora) e devolve o que cada um fez com o jogo. */
const jogar = (e: Estatisticas, pontos: string): (Virada | null)[] =>
  [...pontos].map((p) => e.ponto((p === 'h' ? 'home' : 'away') as Side, null));

test('virar e empatar so e noticia com o jogo andado', () => {
  const e = new Estatisticas();
  // 0x1, 1x1, 2x1: e' verdade que virou, e nao quer dizer nada.
  assert.deepEqual(jogar(e, 'ahh'), [null, null, null]);
  // 2x2, 2x3, 3x3, 4x3 (voltou a' frente de quem tinha passado), 4x4, 4x5.
  assert.deepEqual(jogar(e, 'aahhaa'), [null, null, null, 'VIROU O JOGO', 'EMPATOU', 'VIROU O JOGO']);
});

test('voltar a frente depois de um empate nao e virada', () => {
  const e = new Estatisticas();
  jogar(e, 'hahahahh'); // 5x3
  assert.deepEqual(jogar(e, 'aah'), [null, 'EMPATOU', null], 'a casa nunca ficou atras');
});

test('tres seguidos viram noticia, e a sequencia quebra no ponto do outro', () => {
  const e = new Estatisticas();
  assert.deepEqual(jogar(e, 'hhhha'), [null, null, '3 SEGUIDOS', '4 SEGUIDOS', null]);
  jogar(e, 'hh');
  assert.equal(e.home.sequencia, 4, 'fica a maior, e nao a ultima');
  assert.equal(e.away.sequencia, 1);
});

test('o ultimo ponto e o fim, o que quer que ele tenha feito com o placar', () => {
  const e = new Estatisticas();
  jogar(e, 'hhhh');
  assert.equal(e.ponto('home', 'cortada', true), 'FIM DE JOGO');
});

test('cada golpe conta na linha dele, e erro do outro em nenhuma', () => {
  const e = new Estatisticas();
  for (const g of ['saque', 'viagem', 'cortada', 'super', 'largada', 'bloqueio', null] as const) e.ponto('home', g);
  assert.deepEqual([e.home.pontos, e.home.aces, e.home.ataques, e.home.bloqueios], [7, 2, 3, 1]);
});

test('o bloqueio nao e golpe nem toque de quem bloqueou', () => {
  const e = new Estatisticas();
  e.toque('home', 'cortada', TOQUE.perfeito, 22);
  e.toque('home', 'manchete', 0.2, 9);
  e.toque('away', 'bloqueio', 1, 30);
  assert.deepEqual([e.home.toques, e.home.limpos, e.home.maisForte], [2, 1, 22]);
  assert.deepEqual([e.away.toques, e.away.maisForte], [0, 0]);
});

test('zerar devolve tudo, inclusive quem estava na frente', () => {
  const e = new Estatisticas();
  jogar(e, 'hhhhhaaaa');
  e.zerar();
  assert.deepEqual(numerosParaFio(e.home), Array(TAMANHO_DOS_NUMEROS).fill(0));
  assert.deepEqual(jogar(e, 'hh'), [null, null], 'a sequencia da partida passada nao conta');
});

test('a faixa: motivo de erro nunca sai da tela, e a virada so toma o lugar do que se viu', () => {
  const p = (x: Partial<Ponto>): Ponto => ({ lado: 'home', motivo: 'BOLA NO CHAO', destaque: null, virada: null, ...x });
  assert.deepEqual(textosDoPonto(p({}), 'PONTO SEU!'), ['PONTO SEU!', 'BOLA NO CHAO']);
  assert.deepEqual(textosDoPonto(p({ virada: 'EMPATOU' }), 'PONTO SEU!'), ['PONTO SEU!', 'EMPATOU']);
  assert.deepEqual(textosDoPonto(p({ motivo: 'BOLA FORA', virada: 'EMPATOU' }), 'PONTO SEU!'), ['PONTO SEU!', 'BOLA FORA']);
  assert.deepEqual(textosDoPonto(p({ destaque: 'ACE!' }), 'PONTO SEU!'), ['ACE!', 'PONTO SEU!']);
  assert.deepEqual(textosDoPonto(p({ destaque: 'ACE!', virada: 'VIROU O JOGO' }), 'PONTO SEU!'), ['ACE!', 'VIROU O JOGO']);
  assert.deepEqual(textosDoPonto(p({ virada: 'FIM DE JOGO', motivo: 'BOLA FORA' }), 'PONTO SEU!'), ['FIM DE JOGO', 'BOLA FORA']);
  assert.deepEqual(textosDoPonto(p({ destaque: 'BLOQUEIO!', virada: 'FIM DE JOGO' }), 'PONTO SEU!'), ['BLOQUEIO!', 'FIM DE JOGO']);
});

test('so uma virada de verdade passa pelo fio', () => {
  for (const v of ['FIM DE JOGO', 'VIROU O JOGO', 'EMPATOU', '3 SEGUIDOS', '12 SEGUIDOS']) assert.equal(lerVirada(v), v);
  for (const v of ['<b>oi</b>', '3 SEGUIDOS!', '999 SEGUIDOS', '', null, 4, undefined]) assert.equal(lerVirada(v), null);
});

test('a tabela do fim: do meu lado, sem linha vazia, e a barra soma um', () => {
  const e = new Estatisticas();
  e.toque('home', 'cortada', 1, 25);
  e.toque('away', 'manchete', 0, 10);
  e.ponto('home', 'cortada');
  const linhas = linhasDoFim(e.home, e.away);
  assert.deepEqual(linhas.map((l) => l.rotulo), ['PONTOS DE ATAQUE', 'GOLPE MAIS FORTE', 'TOQUES LIMPOS', 'PONTOS SEGUIDOS'], 'ace e bloqueio 0 x 0 nao entram');
  assert.deepEqual([linhas[1]!.meu, linhas[1]!.dele, linhas[1]!.melhor], ['90 KM/H', '36 KM/H', 'meu']);
  const espelho = linhasDoFim(e.away, e.home);
  linhas.forEach((l, i) => {
    assert.equal(espelho[i]!.meu, l.dele);
    assert.ok(Math.abs(espelho[i]!.parte + l.parte - 1) < 1e-9);
  });
});

test('os numeros vao e voltam do fio, e numero negativo nao entra', () => {
  const e = new Estatisticas();
  e.toque('home', 'super', 1, 31.5);
  e.ponto('home', 'super');
  assert.deepEqual(numerosDoFio(JSON.parse(JSON.stringify(numerosParaFio(e.home)))), e.home);
  assert.equal(numerosDoFio([-5]).pontos, 0);
});
