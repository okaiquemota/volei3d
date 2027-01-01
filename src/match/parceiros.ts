import { COLORS } from '../config';
import { comACamisa, visualDaFonte, visualDePraia } from '../players/corpos';
import type { Carreira } from './Circuito';
import { ATRIBUTOS, personagemPorId, type Notas, type Personagem } from './personagens';
import type { Armazem } from './salvar';

/**
 * QUEM JOGA COM QUEM. Logica pura, com teste.
 *
 * Volei de praia e' de dois, e cada lado tem o seu segundo:
 *
 *   VOCE           quem voce chamou no elenco, ou a TECA, que joga com voce desde sempre
 *   UM PERSONAGEM  o ajudante dele: alguem da mesma camisa, um degrau abaixo
 *   A CPU          outra CPU, na dificuldade do menu
 *
 * O segundo de um lado veste a camisa do primeiro (`camisasDosTimes`). E' o que se
 * faz na areia, e e' o que diz, de longe, quem esta' com quem.
 */

/**
 * O seu parceiro de sempre, ate' voce chamar outro.
 *
 * Um pouco abaixo da CPU normal (4,4): leva o municipal com voce, ajuda no
 * estadual, e no mundial e' o ponto fraco da dupla. E' o motivo de voltar ao
 * elenco com alguem ja' vencido na mira.
 */
export const PARCEIRA_DE_SEMPRE: Personagem = {
  id: 'teca-marisco', nome: 'TECA MARISCO', etapa: 'municipal',
  frase: 'Joga com voce desde a escolinha. Nunca faltou a um treino.',
  notas: { forca: 4, saque: 4, velocidade: 5, pulo: 4, reflexo: 5, defesa: 5, precisao: 4, leitura: 4 },
  cor: COLORS.home,
  visual: {
    ...visualDaFonte('feminino', 'casual'), acessorio: null, pele: 0xa66a43, cabelo: 0x2a1c14,
    camisa: COLORS.home, calca: 0xeeeeea,
  },
};

/** Quanto o ajudante fica abaixo de quem ele acompanha, em cada nota. */
const DEGRAU = 1;

/**
 * Quem joga com um personagem: sempre a mesma pessoa, com a camisa dele.
 *
 * O corpo sai do id: reencontrar a BIA REDE com outro ao lado faria parecer outra
 * dupla. O nome e' o dela, porque quem o placar anuncia e' a dupla.
 */
export function ajudanteDe(p: Personagem): Personagem {
  const notas = Object.fromEntries(ATRIBUTOS.map((a) => [a, Math.max(1, p.notas[a] - DEGRAU)])) as Notas;
  // A camisa entra aqui so' pro retrato: em quadra quem veste o time e' a arena.
  const visual = comACamisa(visualDePraia(sorteDoNome(p.id)), p.visual.camisa ?? p.cor);
  return { ...p, id: `${p.id}+1`, notas, visual };
}

/** O escolhido, ou quem joga com voce quando nao ha' escolhido nenhum. */
export function parceiroPorId(id: string | null): Personagem {
  return (id !== null && personagemPorId(id)) || PARCEIRA_DE_SEMPRE;
}

/**
 * No CIRCUITO, so' joga com voce quem voce ja' venceu la'. No amistoso, qualquer um.
 *
 * E' o que a carreira da' alem da taca: cada adversario batido vira alguem que se
 * pode chamar. Sem isso, o campeao mundial estrearia no municipal do seu lado.
 */
export function podeChamarNoCircuito(c: Carreira, id: string): boolean {
  return (c.confrontos[id]?.v ?? 0) > 0;
}

/** Quem se inscreve com voce num torneio novo. Null: a parceira de sempre. */
export function parceiroDoTorneio(c: Carreira, escolhido: string | null): string | null {
  return escolhido !== null && personagemPorId(escolhido) && podeChamarNoCircuito(c, escolhido) ? escolhido : null;
}

/** Um gerador de 0 a 1 que sai sempre igual pro mesmo texto. */
function sorteDoNome(texto: string): () => number {
  let e = 2166136261;
  for (let i = 0; i < texto.length; i++) e = Math.imul(e ^ texto.charCodeAt(i), 16777619);
  return () => {
    e = (Math.imul(e, 1664525) + 1013904223) >>> 0;
    return e / 4294967296;
  };
}

// ------------------------------------------------------------- o seu, salvo

const CHAVE_DO_PARCEIRO = 'volei3d.parceiro';

export function carregarParceiro(armazem: Armazem | null): string | null {
  try {
    const id = armazem?.getItem(CHAVE_DO_PARCEIRO) ?? null;
    return id !== null && personagemPorId(id) ? id : null;
  } catch {
    return null;
  }
}

export function guardarParceiro(armazem: Armazem | null, id: string | null): boolean {
  if (!armazem) return false;
  try {
    armazem.setItem(CHAVE_DO_PARCEIRO, id ?? '');
    return true;
  } catch {
    return false;
  }
}
