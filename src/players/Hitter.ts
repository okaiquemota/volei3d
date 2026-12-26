import * as THREE from 'three';
import { ATAQUE, BALL, HIT, LARGADA, MERGULHO, SUPER, TOQUE, VIAGEM } from '../config';
import { folgaSobreARede, arcoPorApice, arcoPorTempo, corrigirArrasto } from '../core/ballistics';
import { clamp, randomInCircle } from '../core/math';
import type { Ball, Tocador } from '../ball/Ball';
import { voltaDoBloqueio, type Bloqueio } from '../match/jogadas';
import { oposto, sinalDe, type Court } from '../world/Court';
import type { LeituraDaCarga } from './carga';

/**
 * As acoes possiveis sobre a bola.
 *
 * `manchete`, `levantamento` e `cortada` saem do contexto. `ataque` e' a
 * unica que o jogador PEDE: e' a batida forcada por cima da rede com os pes no
 * chao, e existe porque sem ela um ataque de pe' virava levantamento mirado
 * longe — arco alto e lento, com cara de passe.
 *
 * As quatro ultimas sao as JOGADAS (ver `LARGADA`, `BLOQUEIO`, `VIAGEM` e
 * `SUPER` no config): a largada e a super saem no lugar da cortada, a viagem no
 * lugar do saque, e o bloqueio nao se pede — e' estar com as maos la'.
 */
export type Acao = 'manchete' | 'levantamento' | 'cortada' | 'ataque' | 'saque'
  | 'largada' | 'bloqueio' | 'viagem' | 'super';

/** Os golpes de forca por cima da rede. Dividem o solver e o espalhamento. */
export function ehPancada(acao: Acao): boolean {
  return acao === 'cortada' || acao === 'ataque' || acao === 'super';
}

/** Onde a barra estava quando o dedo soltou: antes da zona, nela, ou depois. */
export type Leitura = 'cedo' | 'zona' | 'passou';

export function leituraDe(l: LeituraDaCarga): Leitura {
  return l.passou ? 'passou' : l.naZona ? 'zona' : 'cedo';
}

const _velocidade = new THREE.Vector3();
const _alvo = new THREE.Vector3();
const _ruido = new THREE.Vector2();
const _posLocal = new THREE.Vector3();
const _velLocal = new THREE.Vector3();
const _plana = new THREE.Vector3();

/** Quanto dura o voo pedido de uma largada batida desta altura. Ver `LARGADA.voo`. */
function vooDaLargada(altura: number): number {
  return LARGADA.voo * Math.sqrt((2 * Math.max(0.5, altura)) / BALL.gravity);
}

/**
 * Resolve e executa toques na bola.
 *
 * Humano e IA usam exatamente a MESMA fisica de toque. O que muda entre os
 * dois e' so' a mira e o erro (`ruidoDeMira`) — nao ha' "toque da IA" e "toque
 * do jogador", o que impede o adversario de ter fisica propria e o jogo de
 * parecer injusto.
 *
 * O Hitter nao guarda referencia a atleta nenhum: recebe tudo por parametro.
 * E' o que permite um so' Hitter por atleta sem duplicar logica.
 */
export class Hitter {
  private espera = 0;

  /** Erro aleatorio aplicado ao alvo, em metros. Zero no humano. */
  ruidoDeMira = 0;

  /**
   * Quanto desse erro vale quando a bola fica em casa, e ate' onde ela sobe la'.
   * Sozinho, quem arma arma pra si mesmo e precisa do tempo; em dupla o parceiro
   * ja' esta' embaixo (`DUPLA`).
   */
  erroAoArmar = 1;
  apices: { passe: number; levantamento: number } = { passe: HIT.bumpApex, levantamento: HIT.setApex };

  /** Ultima acao executada — o HUD e a depuracao leem daqui. */
  ultimaAcao: Acao | null = null;

  /**
   * Quao limpo foi o ultimo contato, de 0 a 1. O HUD mostra, a IA ignora.
   *
   * Nasce em 1 porque um Hitter que nunca tocou na bola nao errou nada.
   */
  ultimaQualidade = 1;

  /**
   * Como o tempo do dedo foi lido no ultimo golpe, ou null quando a barra nao
   * valeu nele: passe, levantamento, e tudo que a CPU faz.
   */
  ultimaLeitura: Leitura | null = null;

  /** A quanto a bola saiu do ultimo toque, em m/s. */
  ultimaVelocidade = 0;

  /** A quanto ela CHEGOU nele, em m/s. Segurar uma pancada vale energia. */
  ultimaChegada = 0;

  /**
   * Quantos toques este atleta ja' deu. So' cresce.
   *
   * Existe pra quem esta' de fora perceber que houve um toque NOVO sem ficar
   * comparando estado: a qualidade sozinha nao serve de gatilho, porque dois
   * toques seguidos podem sair identicos.
   */
  toques = 0;

  /**
   * Desconto na dificuldade da bola que chega, de 0 a 1. E' o atributo de
   * DEFESA da IA. Zero no humano: quem defende melhor aqui e' quem se posiciona
   * melhor, e nao quem tem um numero maior.
   */
  defesa = 0;

  get pronto(): boolean { return this.espera <= 0; }

  update(dt: number): void {
    if (this.espera > 0) this.espera -= dt;
  }

  zerarEspera(): void {
    this.espera = 0;
  }

  /**
   * O corpo esta' ESTENDIDO — voando num mergulho?
   *
   * Quem escreve aqui e' o atleta, a cada quadro. Fica no Hitter e nao no Motor
   * porque o que muda e' o ALCANCE e o amortecimento, que sao assunto do toque;
   * o Motor so' sabe que o corpo esta' no ar.
   */
  estendido = false;

  /** Alcance horizontal de agora. Deitado, o corpo chega mais longe. */
  private get alcance(): number {
    return HIT.reachRadius + (this.estendido ? MERGULHO.alcanceExtra : 0);
  }

  /** A bola esta' ao alcance dos bracos? */
  alcanca(ball: Ball, posicaoDoAtleta: THREE.Vector3): boolean {
    if (ball.presa) return false;

    const dx = ball.posicao.x - posicaoDoAtleta.x;
    const dz = ball.posicao.z - posicaoDoAtleta.z;
    if (Math.hypot(dx, dz) > this.alcance) return false;

    /**
     * Pra BAIXO o mergulho tambem alcanca mais, e sem isto ele erraria
     * justamente a bola que existe pra pegar: o corpo esta' a uns 20 cm do chao
     * no meio do voo, e uma bola rasteira ficaria fora da faixa pelo tanto que
     * o atleta subiu.
     */
    const abaixo = HIT.lowReach + (this.estendido ? MERGULHO.alcanceBaixoExtra : 0);
    const dy = ball.posicao.y - posicaoDoAtleta.y;
    return dy >= -abaixo && dy <= HIT.verticalReach;
  }

  /**
   * Quao limpo e' o contato, de 0 a 1, AGORA.
   *
   * Duas coisas entram, e sao as duas que um jogador de verdade sente:
   *
   *   ONDE a bola esta' em relacao ao corpo. Embaixo do peito e' limpo; na
   *   ponta do braco e' estica-e-reza. E' isto que cobra posicionamento, e e'
   *   por isso que o erro de leitura da IA finalmente custa alguma coisa.
   *
   *   QUAO RAPIDO ela vem. Um balao a 8 m/s nao cobra nada; uma cortada a 24
   *   cobra quase tudo. E' o que da' sentido a atacar forte — sem isto, bola
   *   rapida e bola lenta se defendiam com a mesma limpeza, e atacar era so'
   *   uma forma mais arriscada de passar a bola.
   */
  qualidadeDoContato(ball: Ball, posicaoDoAtleta: THREE.Vector3): number {
    const dx = ball.posicao.x - posicaoDoAtleta.x;
    const dz = ball.posicao.z - posicaoDoAtleta.z;
    const distancia = Math.hypot(dx, dz);

    /**
     * A zona limpa sai do alcance BASE, e nao do estendido.
     *
     * Se ela crescesse junto, mergulhar deixaria o contato perto do corpo mais
     * limpo do que ficar de pe' — e o gesto de ultimo recurso viraria o jeito
     * certo de tocar em tudo. O que o mergulho estica e' so' o DENOMINADOR: o
     * metro a mais existe, e ele e' todo na faixa cara.
     */
    const zonaLimpa = HIT.reachRadius * TOQUE.zonaLimpa;
    const estica = clamp(
      (distancia - zonaLimpa) / Math.max(0.01, this.alcance - zonaLimpa),
      0,
      1,
    );

    const velocidade = ball.velocidade.length();
    const dureza = clamp(
      (velocidade - TOQUE.velocidadeFacil) / (TOQUE.velocidadeDificil - TOQUE.velocidadeFacil),
      0,
      1,
    );

    /**
     * Deitado, o corpo inteiro amortece.
     *
     * Sem isto o mergulho seria inutil contra o que ele existe pra salvar: numa
     * cortada a 22 m/s o custo de velocidade sozinho ja' derruba a qualidade, e
     * somado ao estica de uma bola na ponta do alcance TODO mergulho queimaria.
     */
    const defesa = clamp(this.defesa + (this.estendido ? MERGULHO.defesaExtra : 0), 0, 1);
    const custoDaVelocidade = dureza * TOQUE.pesoDaVelocidade * (1 - defesa);
    // Acima do que qualquer cortada da': so' a SUPER chega aqui, e ela queima a
    // mao de quem defende bem e de quem defende mal.
    const quente = clamp((velocidade - SUPER.quente) / (SUPER.velocidade - SUPER.quente), 0, 1);
    return clamp(1 - estica - custoDaVelocidade - quente * SUPER.custo, 0, 1);
  }

  /**
   * Escolhe a acao pelo CONTEXTO: altura da bola em relacao aos pes, e se o
   * atleta esta' no ar.
   *
   * Nao ha' tecla de manchete nem de cortada. Isso e' deliberado: num jogo de
   * volei o que decide o toque e' onde a bola esta', nao uma escolha de menu —
   * e um botao so' deixa o controle no alcance de qualquer um.
   */
  escolherAcao(ball: Ball, posicaoDoAtleta: THREE.Vector3, noChao: boolean): Acao {
    const relativa = ball.posicao.y - posicaoDoAtleta.y;

    if (!noChao && relativa >= HIT.spikeMinHeight) return 'cortada';
    if (relativa <= HIT.bumpMaxHeight) return 'manchete';
    return 'levantamento';
  }

  /**
   * Executa o toque. `alvoNoChao` e' onde a bola deve cair.
   *
   * Devolve false quando nao ha' solucao — e nesse caso a bola simplesmente
   * nao e' tocada, o que e' melhor que mandar um lance sem sentido.
   */
  bater(
    ball: Ball,
    court: Court,
    por: Tocador,
    acao: Acao,
    alvoNoChao: THREE.Vector3,
    posicaoDoAtleta: THREE.Vector3,
    forcaDoAtaque?: number,
    erroDaCarga = 0,
    leitura: Leitura | null = null,
  ): boolean {
    if (!this.pronto) return false;

    const de = ball.posicao;
    this.ultimaChegada = ball.velocidade.length();
    const qualidade = this.qualidadeDoContato(ball, posicaoDoAtleta);
    this.ultimaQualidade = qualidade;

    // Pegou tao mal que nao ha' jogada: a bola sobe fraca e pra qualquer lado.
    if (qualidade < TOQUE.qualidadeMinima) return this.queimar(ball, por, acao);

    // Ataque carrega um espalhamento que nao some nunca: mirar em cima da linha
    // e' aposta, e nao tiro certo. Passe e levantamento nao — eles armam no
    // proprio campo, e tremer ali so' estragaria a jogada.
    const ehAtaque = ehPancada(acao);
    const base = ehAtaque ? ATAQUE.espalhamentoDaBatida : 0;
    const emCasa = !ehAtaque && acao !== 'largada' && !this.cruzaARede(court, de, alvoNoChao);
    this.aplicarRuido(alvoNoChao, _alvo, qualidade, erroDaCarga + base, emCasa ? this.erroAoArmar : 1);
    // A largada mira a um palmo da rede: o erro nao pode trazer o alvo pro lado
    // de quem largou, senao a bola cairia no pe' dele "de proposito".
    if (acao === 'largada') this.manterDoOutroLado(court, por.side, _alvo);

    const precisaPassar = this.cruzaARede(court, de, _alvo);

    /**
     * Ataque e cortada compartilham o solver de TEMPO; passe e levantamento, o
     * de apice. E' a diferenca entre "chegar rapido" e "subir o bastante pra
     * alguem chegar embaixo" — e e' o que faz um ataque parecer um ataque.
     */
    const ok = ehAtaque
      ? this.resolverCortada(de, _alvo, court, precisaPassar, this.velocidadeDoAtaque(acao, forcaDoAtaque, qualidade))
      : acao === 'largada'
        ? this.resolverPorTempo(de, _alvo, court, precisaPassar, vooDaLargada(de.y), LARGADA.folga)
        : this.resolverArco(de, _alvo, court, precisaPassar, this.apicePara(acao, de.y));

    if (!ok) return false;

    this.soltar(ball, por, acao, leitura);
    return true;
  }

  /**
   * As maos pararam a bola na rede. Quem decidiu que elas estavam la' foi
   * `lerBloqueio`; aqui a bola vai pro ponto do contato e volta.
   *
   * Nao olha a espera do toque nem a qualidade: bloqueio nao e' um toque que se
   * pede, e o que ele tem de bom ou ruim ja' esta' em `limpo`.
   */
  bloquear(ball: Ball, court: Court, por: Tocador, b: Bloqueio): void {
    const lado = sinalDe(por.side);
    this.ultimaChegada = ball.velocidade.length();
    this.ultimaQualidade = b.limpo ? 1 : 0.5;

    _velLocal.copy(ball.velocidade).applyQuaternion(court.quaternionInv);
    voltaDoBloqueio(_velLocal, lado, b.limpo, Math.random, _velocidade).applyQuaternion(court.quaternion);

    // Espirrada, ela ja' sai por cima da fita e do lado de quem bloqueou: do
    // outro, cairia na rede e a jogada morreria sem dono.
    if (b.limpo) _posLocal.set(b.x, b.y, b.z);
    else _posLocal.set(b.x, Math.max(b.y, court.netTopY + 0.3), lado * 0.12);
    court.paraMundo(_posLocal, ball.posicao);

    this.soltar(ball, por, 'bloqueio');
  }

  /** Traz o alvo de volta pro campo do outro, a pelo menos 60 cm da rede. */
  private manterDoOutroLado(court: Court, meuLado: Tocador['side'], alvo: THREE.Vector3): void {
    const s = sinalDe(oposto(meuLado));
    court.paraLocal(alvo, _posLocal);
    if (_posLocal.z * s >= 0.6) return;
    _posLocal.z = s * 0.6;
    court.paraMundo(_posLocal, alvo);
  }

  /**
   * O toque queimado: a bola sobe fraca, perto, e pra qualquer lado.
   *
   * Nao e' perder o ponto — da' pra correr atras e salvar, e e' o que se faz na
   * quadra depois de pegar mal na bola. E' perder a JOGADA. Se sair pra fora,
   * saiu: uma bola queimada nao tem pra onde ser mirada, e trazer ela de volta
   * pra dentro seria a mao do jogo consertando o que o jogador estragou.
   */
  private queimar(ball: Ball, por: Tocador, acao: Acao): boolean {
    randomInCircle(TOQUE.espalhamentoDoQueimado, _ruido);
    _alvo.set(ball.posicao.x + _ruido.x, 0, ball.posicao.z + _ruido.y);

    const apice = Math.max(TOQUE.apiceDoQueimado, ball.posicao.y + 0.8);
    if (!corrigirArrasto(ball.posicao, _alvo, _velocidade, (a, b, out) => arcoPorApice(a, b, apice, out))) {
      return false;
    }

    this.soltar(ball, por, acao);
    return true;
  }

  /**
   * Velocidade horizontal alvo do ataque, a partir da carga.
   *
   * No ar e em cima da bola bate mais forte que de pe' — a diferenca entre
   * cravar e empurrar. Sem forca informada, meia carga: e' o que um toque
   * apressado merece.
   */
  private velocidadeDoAtaque(acao: Acao, forca = 0.5, qualidade = 1): number {
    const f = Math.max(0, Math.min(1, forca));
    const cheia = acao === 'super' ? SUPER.velocidade
      : acao === 'cortada' ? ATAQUE.noArMin + (ATAQUE.noArMax - ATAQUE.noArMin) * f
      : ATAQUE.dePeMin + (ATAQUE.dePeMax - ATAQUE.dePeMin) * f;

    // Bola na ponta do braco nao se crava. E' o que separa o ataque ARMADO do
    // ataque apressado, e e' a razao de armar valer a pena.
    return cheia * (TOQUE.forcaMinima + (1 - TOQUE.forcaMinima) * clamp(qualidade, 0, 1));
  }

  /**
   * Saque: o mesmo solver do passe alto, com o apice saindo da CARGA.
   *
   * Carga zero e' balao — sobe alto e da' tempo de sobra pro outro lado. Carga
   * cheia e' o arco mais raso que a rede deixa passar, e corta quase metade do
   * tempo de reacao de quem recebe.
   *
   * `voando` e' o saque VIAGEM: batido no alto do salto, de cima pra baixo, com
   * o mesmo solver da cortada — so' que de tras da linha de fundo.
   */
  sacar(
    ball: Ball,
    court: Court,
    por: Tocador,
    alvoNoChao: THREE.Vector3,
    forca = 0,
    erroDaCarga = 0,
    leitura: Leitura | null = null,
    voando = false,
  ): boolean {
    // O saque tambem espalha: a linha e' aposta ali igual.
    const erro = voando ? erroDaCarga * VIAGEM.erro + VIAGEM.espalhamento : erroDaCarga;
    this.aplicarRuido(alvoNoChao, _alvo, 1, erro + ATAQUE.espalhamentoDaBatida);

    const f = Math.max(0, Math.min(1, forca));
    if (voando) {
      const v = this.velocidadeDoAtaque('cortada', f);
      if (!this.resolverCortada(ball.posicao, _alvo, court, true, v, VIAGEM.passos)) return false;
      this.ultimaQualidade = 1;
      this.ultimaChegada = 0;
      this.soltar(ball, por, 'viagem', leitura);
      return true;
    }

    const pedido = HIT.serveApexFraco + (HIT.serveApexForte - HIT.serveApexFraco) * f;
    // O apice tem que estar acima do ponto de contato, senao nao ha' parabola.
    const apice = Math.max(pedido, ball.posicao.y + 1);
    if (!this.resolverArco(ball.posicao, _alvo, court, true, apice)) return false;

    // A bola sai da mao, parada e no eixo do corpo: nao ha' contato pra medir.
    this.ultimaQualidade = 1;
    this.ultimaChegada = 0;
    this.soltar(ball, por, 'saque', leitura);
    return true;
  }

  /**
   * A bola sai com `_velocidade`. O que o toque foi e' anotado ANTES de bater
   * nela: bater avisa a partida e o som na hora, e os dois perguntam que golpe
   * foi esse.
   */
  private soltar(ball: Ball, por: Tocador, acao: Acao, leitura: Leitura | null = null): void {
    this.espera = HIT.cooldown;
    this.ultimaAcao = acao;
    this.ultimaLeitura = leitura;
    this.ultimaVelocidade = _velocidade.length();
    this.toques++;
    ball.bater(_velocidade, por);
  }

  private apicePara(acao: Acao, alturaDeContato: number): number {
    const base = acao === 'manchete' ? this.apices.passe : this.apices.levantamento;

    // O apice tem que estar acima do ponto de contato, senao nao ha' parabola.
    return Math.max(base, alturaDeContato + 0.6);
  }

  /**
   * Passe, levantamento e saque: arco definido pelo APICE.
   *
   * Se precisar passar a rede e nao passar, o apice sobe e tenta de novo. Este
   * laco e' o que impede o jogador de enterrar a bola na propria rede toda
   * jogada — sem ele, qualquer toque perto da fita vira ponto do adversario e
   * o jogo fica impossivel de aprender.
   */
  private resolverArco(
    de: THREE.Vector3,
    alvo: THREE.Vector3,
    court: Court,
    precisaPassar: boolean,
    apiceInicial: number,
  ): boolean {
    let apice = apiceInicial;

    for (let tentativa = 0; tentativa < HIT.netAttempts; tentativa++) {
      const ok = corrigirArrasto(de, alvo, _velocidade, (a, b, out) => arcoPorApice(a, b, apice, out));
      if (!ok) return false;

      if (!precisaPassar || this.passaPorCima(court, de, _velocidade)) return true;
      apice += HIT.apexStep;
    }

    // Esgotou: manda a ultima mesmo assim. Bater na rede e' um erro legivel;
    // nao tocar na bola que estava ao alcance nao e'.
    return true;
  }

  /**
   * Cortada: arco definido pelo TEMPO de voo.
   *
   * Aqui o que importa e' a bola chegar rapido — a altura e' consequencia. Se
   * bate na rede, alonga-se o tempo (arco mais alto) ate' passar.
   */
  private resolverCortada(
    de: THREE.Vector3,
    alvo: THREE.Vector3,
    court: Court,
    precisaPassar: boolean,
    velocidade: number,
    passos: number = HIT.netAttempts,
  ): boolean {
    _plana.subVectors(alvo, de);
    _plana.y = 0;

    const distancia = Math.max(0.5, _plana.length());
    const pedido = Math.max(0.18, distancia / Math.max(4, velocidade));
    return this.resolverPorTempo(de, alvo, court, precisaPassar, pedido, ATAQUE.folgaDaRede, passos);
  }

  /** O menor tempo de voo a partir de `pedido` que passa da fita com `folga`. */
  private resolverPorTempo(
    de: THREE.Vector3,
    alvo: THREE.Vector3,
    court: Court,
    precisaPassar: boolean,
    pedido: number,
    folga: number,
    passos: number = HIT.netAttempts,
  ): boolean {
    const tentar = (t: number): boolean | null => {
      if (!corrigirArrasto(de, alvo, _velocidade, (a, b, out) => arcoPorTempo(a, b, t, out))) return null;
      return !precisaPassar || this.passaPorCima(court, de, _velocidade, folga);
    };

    const noPedido = tentar(pedido);
    if (noPedido === null) return false;
    if (noPedido) return true;

    // Sobe o tempo em passos ate' achar UM que passa: e' o teto da busca.
    let bate = pedido;
    let passa = 0;
    for (let i = 1; i <= passos; i++) {
      const t = pedido + i * HIT.timeStep;
      const r = tentar(t);
      if (r === null) return false;
      if (r) { passa = t; break; }
      bate = t;
    }

    // Esgotou: manda a ultima mesmo assim. Bater na rede e' um erro legivel;
    // nao tocar na bola que estava ao alcance nao e'.
    if (passa === 0) return true;

    /**
     * Agora o MENOR tempo que ainda passa, por bisseccao.
     *
     * O laco de passo fixo parava no primeiro multiplo de 0,07 s que passava da
     * fita, e esse multiplo pode cair bem acima do minimo. Medido: com a carga
     * cheia a cortada saia a 18,8 m/s e com 0,7 saia a 19,9 — carga MAIOR
     * chegando mais devagar. Numa barra que promete "aqui e' o ponto mais
     * forte", isso e' a promessa quebrada por granularidade de busca.
     */
    for (let i = 0; i < 6; i++) {
      const meio = (bate + passa) / 2;
      const r = tentar(meio);
      if (r === null) break;
      if (r) passa = meio;
      else bate = meio;
    }

    // A ultima tentativa pode ter sido a que BATE: resolve de novo no tempo bom,
    // senao `_velocidade` sai com a trajetoria que nao passa.
    return tentar(passa) !== null;
  }

  /** O alvo esta' do outro lado da rede? */
  private cruzaARede(court: Court, de: THREE.Vector3, alvo: THREE.Vector3): boolean {
    return (court.distanciaAteRede(de) < 0) !== (court.distanciaAteRede(alvo) < 0);
  }

  /** A trajetoria passa acima da fita com folga? */
  private passaPorCima(
    court: Court,
    de: THREE.Vector3,
    velocidade: THREE.Vector3,
    folga: number = HIT.netClearance,
  ): boolean {
    court.paraLocal(de, _posLocal);
    _velLocal.copy(velocidade).applyQuaternion(court.quaternionInv);

    const passou = folgaSobreARede(_posLocal, _velLocal, court.netTopY);
    // NaN = nao vai pra rede; nao ha' nada pra passar por cima.
    if (Number.isNaN(passou)) return true;

    // Bola batida colada na fita ja' nasce mais perto que a folga: o que se pede
    // dela e' nao chegar mais perto ainda.
    return passou >= Math.min(folga, Math.hypot(_posLocal.z, _posLocal.y - court.netTopY));
  }

  /**
   * Espalha o alvo: o erro da dificuldade da IA mais o erro do contato.
   *
   * Os tres somam de proposito, porque sao tres erros diferentes: o da IA e'
   * quem ela e'; o do contato e' ONDE ela pegou na bola; o da carga e' QUANDO o
   * jogador soltou o botao. O humano nao tem o primeiro — ele nao tem
   * dificuldade, tem posicionamento e tempo.
   */
  private aplicarRuido(
    alvo: THREE.Vector3,
    out: THREE.Vector3,
    qualidade = 1,
    erroDaCarga = 0,
    fatorDaMira = 1,
  ): void {
    out.copy(alvo);

    const espalhamento = this.ruidoDeMira * fatorDaMira
      + (1 - clamp(qualidade, 0, 1)) * TOQUE.erroMaximo
      + Math.max(0, erroDaCarga);
    if (espalhamento <= 0.001) return;

    randomInCircle(espalhamento, _ruido);
    out.x += _ruido.x;
    out.z += _ruido.y;
  }
}
