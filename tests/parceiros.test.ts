import { test } from 'node:test';
import assert from 'node:assert/strict';

import { COLORS } from '../src/config';
import { ETAPAS, adversarioAtual, novaCarreira, novoTorneio, registrarPartida } from '../src/match/Circuito';
import {
  PARCEIRA_DE_SEMPRE, ajudanteDe, carregarParceiro, guardarParceiro, parceiroDoTorneio, parceiroPorId, podeChamarNoCircuito,
} from '../src/match/parceiros';
import { ATRIBUTOS, ELENCO, geral } from '../src/match/personagens';
import type { Armazem } from '../src/match/salvar';
import { chaveDoVisual, encaixa, parecidas } from '../src/players/corpos';

/**
 * O que estes testes protegem:
 *
 * Um parceiro errado nao da' erro nenhum. O ajudante que muda de rosto a cada
 * partida, o parceiro que tambem esta' do outro lado da rede, o campeao mundial
 * estreando no municipal do seu lado: tudo isso joga, e so' parece estranho.
 */

test('o ajudante e sempre a mesma pessoa, um degrau abaixo, com a camisa e o nome da dupla', () => {
  for (const p of ELENCO) {
    const a = ajudanteDe(p);
    assert.deepEqual(a, ajudanteDe(p), `${p.id}: mudou de uma vez pra outra`);
    assert.equal(a.nome, p.nome);
    assert.notEqual(a.id, p.id);
    for (const nota of ATRIBUTOS) assert.equal(a.notas[nota], Math.max(1, p.notas[nota] - 1), `${p.id}: ${nota}`);
    assert.ok(encaixa(a.visual), `${p.id}: o corpo do ajudante nao fecha`);
    assert.equal(a.visual.camisa, p.visual.camisa ?? p.cor);
    assert.notEqual(chaveDoVisual(a.visual), chaveDoVisual(p.visual), `${p.id}: joga com um clone`);
  }
  const corpos = new Set(ELENCO.map((p) => { const v = ajudanteDe(p).visual; return chaveDoVisual({ ...v, camisa: null, calca: null }); }));
  assert.ok(corpos.size > ELENCO.length * 0.8, `os ajudantes se repetem: ${corpos.size} corpos`);
});

test('a parceira de sempre fecha, nao esta no elenco e fica no nivel de quem comeca', () => {
  const t = PARCEIRA_DE_SEMPRE;
  assert.ok(encaixa(t.visual));
  assert.ok(!ELENCO.some((p) => p.id === t.id || p.nome === t.nome), 'ela apareceria do outro lado da rede');
  assert.ok(geral(t) >= 4 && geral(t) < 5, `geral ${geral(t)}`);
  assert.ok(parecidas(t.visual.camisa!, COLORS.home));
});

test('quem nao existe mais no elenco vira a parceira de sempre', () => {
  assert.equal(parceiroPorId(null), PARCEIRA_DE_SEMPRE);
  assert.equal(parceiroPorId('ninguem'), PARCEIRA_DE_SEMPRE);
  assert.equal(parceiroPorId(ELENCO[0]!.id), ELENCO[0]);
});

test('no circuito, so joga com voce quem voce ja venceu la', () => {
  let torneio = novoTorneio('municipal', 11);
  let carreira = novaCarreira();
  const { id } = adversarioAtual(torneio)!;
  assert.ok(!podeChamarNoCircuito(carreira, id));
  assert.equal(parceiroDoTorneio(carreira, id), null);

  ({ torneio, carreira } = registrarPartida(torneio, carreira, false, { voce: 8, ele: 15 }));
  assert.equal(parceiroDoTorneio(carreira, id), null, 'perdeu dele: ainda nao');
  ({ carreira } = registrarPartida(novoTorneio('municipal', 11), carreira, true, { voce: 15, ele: 8 }));
  assert.equal(parceiroDoTorneio(carreira, id), id);
  assert.equal(parceiroDoTorneio(carreira, null), null);
  assert.equal(parceiroDoTorneio(carreira, 'ninguem'), null);
});

test('quem joga com voce nao aparece na chave, em etapa nenhuma', () => {
  for (const etapa of ETAPAS) {
    for (const p of ELENCO.filter((q) => q.etapa === etapa)) {
      for (let semente = 0; semente < 6; semente++) {
        const t = novoTorneio(etapa, semente, p.id);
        const ids = t.rodadas[0]!.flatMap((c) => [c.a.id, c.b.id]);
        assert.equal(t.parceiro, p.id);
        assert.ok(!ids.includes(p.id), `${p.id} esta dos dois lados da rede`);
        assert.equal(new Set(ids).size, 8, 'a chave continua de oito');
      }
    }
  }
  assert.equal(novoTorneio('municipal', 1).parceiro, null);
});

test('o parceiro escolhido e salvo, e um save estragado vira a de sempre', () => {
  const dados: Record<string, string> = {};
  const armazem: Armazem = { getItem: (k) => dados[k] ?? null, setItem: (k, v) => { dados[k] = v; } };
  const { id } = ELENCO[3]!;
  assert.equal(carregarParceiro(armazem), null);
  assert.ok(guardarParceiro(armazem, id));
  assert.equal(carregarParceiro(armazem), id);
  assert.ok(guardarParceiro(armazem, null));
  assert.equal(carregarParceiro(armazem), null);
  assert.ok(guardarParceiro(armazem, 'cpu-municipal-3'));
  assert.equal(carregarParceiro(armazem), null);

  const explode: Armazem = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('Quota'); } };
  assert.equal(carregarParceiro(explode), null);
  assert.equal(guardarParceiro(explode, id), false);
  assert.equal(carregarParceiro(null), null);
  assert.equal(guardarParceiro(null, id), false);
});
