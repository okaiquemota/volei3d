import { TOQUE } from '../config';
import type { Acao, Leitura } from '../players/Hitter';

/** O tom de um aviso de golpe. Cada um e' uma cor no `hud.css`. */
export type Tom = 'ouro' | 'bom' | 'fraco' | 'ruim' | 'especial' | 'super';

export interface Aviso {
  texto: string;
  tom: Tom;
  detalhe: string;
}

/** O que o `Hitter` anotou do toque que acabou de sair. */
export interface ToqueVisto {
  acao: Acao | null;
  qualidade: number;
  leitura: Leitura | null;
  /** A quanto a bola saiu, em m/s. */
  velocidade: number;
}

const aviso = (texto: string, tom: Tom, detalhe = ''): Aviso => ({ texto, tom, detalhe });

/**
 * O que se escreve do lado do atleta depois de um toque. Logica pura, com teste.
 *
 * Cabe UMA coisa, e quem manda sai nesta ordem:
 *
 * 1. queimou: a bola nem saiu como golpe, e o resto nao importa;
 * 2. a jogada, que o nome ja' explica;
 * 3. a BARRA, num ataque ou saque. O tempo do dedo e' o que o jogador acabou de
 *    decidir, e dizer NA PONTA pra quem passou da zona mandaria consertar a
 *    coisa errada. Os km/h sao os de verdade: provam que soltar na zona valeu;
 * 4. o contato, no passe e no levantamento.
 */
export function avisoDoToque({ acao, qualidade, leitura, velocidade }: ToqueVisto): Aviso {
  const kmh = `${Math.round(velocidade * 3.6)} KM/H`;
  if (qualidade < TOQUE.qualidadeMinima) return aviso('QUEIMOU', 'ruim');

  if (acao === 'super') return aviso('SUPER!', 'super', kmh);
  if (acao === 'bloqueio') return qualidade >= 1 ? aviso('PAREDAO!', 'especial') : aviso('NOS DEDOS', 'bom');
  if (acao === 'largada') return aviso('LARGOU', 'especial');

  if (leitura === 'zona') return acao === 'viagem' ? aviso('VIAGEM!', 'especial', kmh) : aviso('NO PONTO!', 'ouro', kmh);
  if (leitura === 'passou') return aviso('PASSOU DO PONTO', 'fraco', kmh);
  if (leitura === 'cedo') return aviso('CEDO', 'bom', kmh);

  if (qualidade < TOQUE.naPonta) return aviso('NA PONTA', 'fraco');
  return qualidade < TOQUE.perfeito ? aviso('BOM', 'bom') : aviso('PERFEITO', 'ouro');
}
