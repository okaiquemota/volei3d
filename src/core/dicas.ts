/**
 * As dicas da primeira partida. Logica pura, com teste.
 *
 * O jogo tem um COMO JOGAR inteiro, e quase ninguem le antes de jogar. Estas
 * dicas aparecem no MOMENTO em que a coisa acontece — o anel da bola surgiu,
 * a bola queimou, o terceiro toque chegou — uma vez cada, e nunca mais. Ensinar
 * na hora em que a pergunta existe e' o que faz a resposta grudar.
 *
 * Tres regras, todas com teste:
 *
 * - **Uma dica por vez**, e um respiro entre elas (`INTERVALO`). Duas dicas
 *   empilhadas no mesmo lance viram ruido, e nenhuma e' lida.
 * - **Cada uma aparece uma vez so'**, e a lista das vistas e' salva: quem ja'
 *   aprendeu nao e' tratado como novato na partida seguinte.
 * - **A ordem e' a da urgencia.** Bola queimada agora explica o que acabou de
 *   acontecer; isso passa na frente do que pode esperar o proximo lance.
 */

export type IdDaDica =
  | 'bolaVindo' | 'barraToque' | 'barraForca' | 'queimou' | 'terceiroToque' | 'mergulho' | 'lento'
  | 'viagem' | 'super' | 'bloqueio' | 'largada'
  // So' em dupla.
  | 'dupla' | 'levante' | 'corra';

/** O que o jogo conta, a cada quadro, sobre o lance do jogador. */
export interface EstadoDoLance {
  /** Em quadra, num rally valendo (nao no saque, nao no intervalo). */
  rallyVivo: boolean;
  sacando: boolean;
  /** A bola vem cair deste lado, e e' minha: em dupla, pode ser do parceiro. */
  bolaMinha: boolean;
  /** Toques do meu lado neste rally. */
  meusToques: number;
  /** O anel da bola esta' na tela. */
  anelNaBola: boolean;
  /** Carregando um ataque (o arco da forca na tela). */
  carregando: boolean;
  /** O ultimo toque meu queimou, e ainda nao foi explicado. */
  acabouDeQueimar: boolean;
  /** Quantos pontos eu ja' perdi nesta partida. */
  pontosPerdidos: number;
  /** Quantos saques eu ja' dei. */
  meusSaques: number;
  /** O medidor da SUPER encheu. */
  superPronta: boolean;
  /** Ja' bloquearam um ataque meu. */
  fuiBloqueado: boolean;
  emDupla: boolean;
  /** Passei, e a bola esta' indo pro parceiro levantar. */
  parceiroLevanta: boolean;
}

/** Intervalo minimo entre duas dicas, em segundos. */
export const INTERVALO = 2;
/** Quanto uma dica fica na tela, em segundos. */
export const DURACAO = 4;

/**
 * Qual dica mostrar agora, ou null.
 *
 * `desdeAUltima` sao os segundos desde a ultima dica mostrada (Infinity se
 * nenhuma). A funcao nao marca nada como visto: quem mostra e' que marca.
 */
export function escolherDica(
  e: EstadoDoLance,
  vistas: ReadonlySet<IdDaDica>,
  desdeAUltima: number,
): IdDaDica | null {
  if (desdeAUltima < INTERVALO) return null;
  const nova = (id: IdDaDica): boolean => !vistas.has(id);

  // O que acabou de acontecer vem primeiro: a pergunta "por que?" esta' viva.
  if (e.acabouDeQueimar && nova('queimou')) return 'queimou';

  if (e.rallyVivo && !e.sacando) {
    if (e.carregando && nova('barraForca')) return 'barraForca';
    if (e.anelNaBola && nova('barraToque')) return 'barraToque';
    if (e.bolaMinha && e.meusToques === 2 && nova('terceiroToque')) return 'terceiroToque';
    if (e.bolaMinha && e.meusToques === 1 && e.emDupla && nova('levante')) return 'levante';
    if (e.bolaMinha && e.meusToques === 0 && nova('bolaVindo')) return 'bolaVindo';
    if (e.parceiroLevanta && nova('corra')) return 'corra';
  }

  // O primeiro saque e' pra aprender a sacar. Do segundo em diante cabe o outro.
  if (e.sacando && e.meusSaques >= 1 && nova('viagem')) return 'viagem';

  // Os poderes so' fazem sentido depois de sentir falta deles: o mergulho no
  // primeiro ponto perdido, a camera lenta no segundo. A SUPER passa na frente:
  // ela esta' pronta agora, e a proxima cortada pode gastar o momento.
  if (!e.rallyVivo && !e.sacando) {
    if (e.emDupla && nova('dupla')) return 'dupla';
    if (e.superPronta && nova('super')) return 'super';
    if (e.fuiBloqueado && nova('largada')) return 'largada';
    if (e.pontosPerdidos >= 1 && nova('mergulho')) return 'mergulho';
    if (e.pontosPerdidos >= 2 && nova('lento')) return 'lento';
    if (e.pontosPerdidos >= 3 && nova('bloqueio')) return 'bloqueio';
    if (e.pontosPerdidos >= 5 && nova('largada')) return 'largada';
  }
  return null;
}

/** Como o jogador joga: decide de que tecla ou botao a dica fala. */
export type Dispositivo = 'teclado' | 'toque' | 'controle';

/**
 * O texto de cada dica. `tecla(acao)` devolve o nome do que aperta aquela acao
 * no dispositivo atual (a tecla escolhida em TECLAS, o botao da tela, o botao
 * do controle) — a dica nunca diz uma tecla que o jogador trocou.
 */
export function textoDaDica(id: IdDaDica, d: Dispositivo, tecla: (acao: string) => string): string {
  const tocar = d === 'toque' ? 'TOQUE NA QUADRA' : d === 'controle' ? tecla('tocar') : `CLIQUE OU ${tecla('tocar')}`;
  const levantar = d === 'teclado' ? `BOTAO DIREITO OU ${tecla('levantar')}` : tecla('levantar');
  switch (id) {
    case 'bolaVindo': return `${tocar}: RAPIDO PASSA, SEGURAR E SOLTAR ATACA`;
    case 'barraToque': return 'O ANEL FECHOU NA BOLA E FICOU DOURADO: E\' A HORA DE BATER';
    case 'barraForca': return 'SOLTE QUANDO O ARCO FICAR DOURADO: A BATIDA SAI MAIS FORTE';
    case 'queimou': return 'QUEIMOU: ESPERE A BOLA CHEGAR MAIS PERTO DO CORPO';
    case 'terceiroToque': return `O TERCEIRO TOQUE TEM QUE PASSAR: SEGURE, PULE (${tecla('pular')}) E SOLTE NO ALTO`;
    case 'mergulho': return `BOLA LONGE? ${tecla('mergulho')} JOGA O CORPO NA DIRECAO QUE VOCE ANDA`;
    case 'lento': return `SEGURE ${tecla('lento')} PRA CAMERA LENTA NUM LANCE DIFICIL`;
    case 'viagem': return `SAQUE VIAGEM: PULE (${tecla('pular')}) E SOLTE O SAQUE NO ALTO`;
    case 'super': return 'SUPER PRONTA: CORTE PULANDO E SOLTE NA ZONA ROSA DO ARCO';
    case 'bloqueio': return `PULE (${tecla('pular')}) COLADO NA REDE QUANDO ELE CORTAR: AS MAOS BLOQUEIAM`;
    case 'largada': return `LARGADA: NO AR, ${levantar} SOLTA A BOLA ATRAS DO BLOQUEIO`;
    case 'dupla': return 'VOCE PASSA, SUA DUPLA LEVANTA, VOCE CORTA: NINGUEM TOCA DUAS VEZES SEGUIDAS';
    case 'levante': return `SUA VEZ DE LEVANTAR: ${tocar}, SEM SEGURAR. SUA DUPLA CORTA`;
    case 'corra': return 'PASSOU? CORRA PRA PERTO DA REDE: A BOLA VOLTA PRA VOCE CORTAR';
  }
}
