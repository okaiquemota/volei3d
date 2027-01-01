import * as THREE from 'three';
import { ATAQUE, PLAYER, VIAGEM } from '../config';
import type { Input } from '../core/Input';
import { oposto } from '../world/Court';
import { Athlete } from './Athlete';
import { leituraDe, type Acao } from './Hitter';
import { direcaoDoTeclado, miraDoPonteiro } from './controle';
import { lerCarga, type LeituraDaCarga } from './carga';

/** O que o `Human` le' das teclas. Ver `Human.input`. */
export type TeclasDoHumano = Pick<Input, 'isDown' | 'wasPressed' | 'isMouseDown' | 'wasMousePressed'>;

const _direcao = new THREE.Vector3();
const _paraABola = new THREE.Vector3();
const _pontoDoChao = new THREE.Vector3();
const _alvoDoToque = new THREE.Vector3();

/**
 * O jogador humano.
 *
 * Controles:
 *   WASD / setas ......... correr, relativo a' camera
 *   Espaco ............... pular
 *   Mouse ................ mirar (um ponto no CHAO, nao uma direcao)
 *   Clique esq. / E ...... tocar na bola
 *   Clique dir. / R ...... levantar no proprio campo; no ar, perto da rede, LARGAR
 *   C .................... mergulhar: joga o corpo pra alcancar o que os pes nao alcancam
 *   F .................... forcar o ataque por cima da rede
 *   (sem tecla) .......... pular na rede na hora do ataque dele BLOQUEIA; soltar o
 *                          saque no alto do pulo e' VIAGEM; e com o medidor cheio
 *                          a cortada solta na zona sai SUPER
 *   Shift ................ camera lenta (quem le' e' o Game: e' do mundo, nao do atleta)
 */
export class Human extends Athlete {
  /** Ultimo ponto mirado, ja' limitado ao campo adversario. */
  readonly pontoDeMira = new THREE.Vector3();

  private bufferDeToque = 0;

  /** Carga do ataque, de 0 a 1. Sobe enquanto o botao esta' segurado. */
  private carga = 0;
  private carregando = false;
  /** O botao ja' estava apertado antes da bola ser minha: so' vale depois de solto. */
  private soltaPrimeiro = false;
  /** Soltou o botao e ainda nao bateu: a intencao vale enquanto o buffer durar. */
  private ataquePendente = false;
  /** Pediu levantamento no botao direito e ainda nao bateu. */
  private levantarPendente = false;

  override get ehHumano(): boolean { return true; }

  camera: THREE.PerspectiveCamera | null = null;
  /**
   * De onde vem as teclas. O `Input` deste navegador, ou — no atleta remoto do
   * jogo online — a entrada que chega pela rede. O `Human` so' usa estes
   * quatro metodos, e e' isso que deixa as duas caberem aqui.
   */
  input: TeclasDoHumano | null = null;

  /**
   * O atleta e' de alguem em OUTRO navegador (jogo online, no anfitriao).
   *
   * Entao nao ha' camera nem cursor aqui: a direcao de corrida e o ponto mirado
   * chegam prontos, ja' resolvidos pela camera de quem joga la' (ver
   * `online/EntradaRemota.ts`). As teclas chegam pelo `input`, que nesse caso e'
   * a entrada remota — o resto do `Human` nao sabe a diferenca.
   */
  remoto: {
    direcao(out: THREE.Vector3): THREE.Vector3;
    /** O ponto mirado, em mundo; false = alvo padrao. */
    mira(out: THREE.Vector3): boolean;
    /**
     * A barra de forca na tela de quem joga la'. Com ela a barra daqui e' a
     * de la': o tempo que o botao ficou apertado chega esticado pela rede, e a
     * zona so' tem 0,18 s.
     */
    carga(): number;
  } | null = null;

  /**
   * Segundos a mais no buffer de toque. Zero pra quem joga aqui; o atleta
   * remoto ganha a folga da rede (`ONLINE.folgaDoToqueRemoto`).
   */
  folgaDoBuffer = 0;

  override update(dt: number): void {
    this.hitter.update(dt);
    // O corpo estendido alcanca mais. Escrito aqui, uma vez por quadro, porque
    // quem sabe que o corpo esta' no ar e' o Motor e quem usa o alcance e' o
    // Hitter — e nenhum dos dois devia conhecer o outro.
    this.hitter.estendido = this.motor.mergulhando;
    this.atualizarMira();
    const tarefa = this.tarefa;
    // O corpo de quem joga pela rede anda la', na maquina dele.
    if (tarefa && !this.remoto && (tarefa.semEscolha || !this.querAndar)) this.andarSozinho(tarefa);
    else {
      // Saindo por conta propria com o saque ja' valendo, ninguem mais o leva pro lugar.
      if (this.rally.emJogo) this.tarefa = null;
      this.atualizarMovimento();
    }
    this.atualizarAcoes(dt);

    this.motor.update(dt);
    this.sincronizarVisual(dt);
  }

  /** O dedo que ja' estava na barra quando a bola chegou na mao nao saca: tem que apertar de novo. */
  override prepararSaque(): void {
    super.prepararSaque();
    this.esquecerAtaque();
    this.carregando = false;
    this.bufferDeToque = 0;
    this.soltaPrimeiro = true;
  }

  override get querAndar(): boolean {
    return this.input !== null && this.direcaoPedida(this.input).lengthSq() > 1e-4;
  }

  /** O dedo que estava na barra na ultima bola do set passado nao saca a primeira deste. */
  override aoComecarAPartida(): void {
    super.aoComecarAPartida();
    this.esquecerAtaque();
    this.carregando = false;
    this.bufferDeToque = 0;
  }

  private atualizarMovimento(): void {
    const input = this.input;
    if (!input) return;

    // Movimento relativo a' CAMERA, nao ao corpo — a mesma conta de quem anda
    // pela areia, e por isso ela mora em `controle.ts` e nao aqui.
    this.motor.moverPara(this.direcaoPedida(input));

    /**
     * Encara a bola quando ela esta' do meu lado; senao, encara a rede. E' o
     * que faz o atleta "prestar atencao" na jogada sem custar input nenhum.
     *
     * Bola PRESA nao conta. Ela esta' na ancora do meu proprio corpo: encarar
     * a bola e' encarar o proprio braco, o corpo gira atras dele, a ancora gira
     * junto, e o sacador fica rodando em torno de si mesmo esperando o saque.
     */
    if (!this.ball.presa && this.bolaNoMeuLado()) {
      _paraABola.subVectors(this.ball.posicao, this.motor.posicao);
      this.motor.encarar(_paraABola);
    } else {
      this.motor.encarar(this.direcaoParaRede(_paraABola));
    }
  }

  private atualizarAcoes(dt: number): void {
    const input = this.input;
    if (!input) return;

    if (input.wasPressed('Space')) this.motor.pular();

    /**
     * O mergulho, e o toque que ele ja' traz junto.
     *
     * Mergulhar E' decidir tocar: quem se joga no chao nao vai decidir de novo
     * meio segundo depois se quer ou nao encostar na bola. O buffer fica armado
     * o voo inteiro (mais abaixo), entao o toque sai no primeiro quadro em que
     * o corpo alcanca — a decisao que o jogador toma e PRA ONDE e QUANDO se
     * jogar, que e' a leitura de jogo, e nao um segundo clique de tres quadros.
     *
     * A carga guardada morre junto: mergulho e' defesa. Chegar deitado com uma
     * carga cheia de um ataque que nao aconteceu mandaria a bola por cima da
     * rede a 20 m/s de um corpo caido.
     */
    if (input.wasPressed('KeyC') && !this.sacando && this.motor.livre && this.motor.noChao) {
      this.motor.mergulhar(this.direcaoPedida(input));
      this.esquecerAtaque();
      this.carregando = false;
    }

    /**
     * Dois botoes, duas intencoes — e o esquerdo faz as duas coisas que o
     * jogador mais faz.
     *
     *   ESQUERDO (ou E)  joga a bola. Toque rapido arma no proprio campo;
     *                    SEGURAR carrega e manda por cima da rede.
     *   DIREITO          levanta: sobe a bola no proprio campo, de proposito.
     *
     * A versao anterior tinha o ataque no direito e o passe no esquerdo, e
     * errava em dois pontos. O jogador precisava trocar de dedo pra decidir
     * entre passar e atacar, o que e' uma decisao de MIRA e nao de botao; e
     * levantar de proposito nao existia — dependia da altura em que a bola
     * chegava.
     *
     * Agora a carga E' a intencao: quem so' encosta passa, quem segura ataca.
     */
    const apertado = input.isMouseDown(0) || input.isDown('KeyE');
    if (!apertado) this.soltaPrimeiro = false;
    const segurandoOToque = apertado && !this.soltaPrimeiro;

    if (segurandoOToque) {
      this.carregando = true;
      this.carga = Math.min(ATAQUE.cargaMaxima, this.carga + dt / ATAQUE.tempoDeCarga);
    }
    // A carga de quem joga pela rede e' a que estava na tela dele — inclusive
    // no quadro da soltada, que e' quando ela vale.
    if (this.remoto && (segurandoOToque || this.carregando)) {
      this.carga = Math.min(ATAQUE.cargaMaxima, Math.max(0, this.remoto.carga()));
    }

    /**
     * No teto, o golpe sai SOZINHO.
     *
     * Sem isso, segurar pra sempre viraria estrategia: quem passou da zona
     * ficaria com o botao preso esperando a proxima bola, e o castigo de ter
     * passado nunca chegaria. Sair sozinho e' o castigo chegando.
     */
    const estourou = segurandoOToque && this.carga >= ATAQUE.cargaMaxima;
    const soltouOToque = this.carregando && (!segurandoOToque || estourou);
    if (soltouOToque) {
      this.carregando = false;
      /**
       * A INTENCAO de atacar sobrevive a' soltada.
       *
       * No quadro em que se solta o botao ja' subiu; se o alvo dependesse do
       * botao, o ataque viraria passe manso bem na hora de bater. A intencao
       * dura o que durar o buffer.
       */
      this.ataquePendente = this.carga >= ATAQUE.cargaMinimaParaAtacar || this.segurandoModificador;
    }

    /**
     * O levantamento nao carrega: e' um toque de armacao, sai na hora.
     *
     * Tem tecla alem do botao direito, e nao por comodidade: o Firefox trata
     * `SHIFT + botao direito` como escotilha do usuario e abre o menu de
     * contexto ignorando o `preventDefault` da pagina. Como o SHIFT aqui e' a
     * camera lenta, essa combinacao acontece sozinha no meio de um lance — e
     * nao ha' do lado da pagina como impedir. O `R` e' o caminho que nao passa
     * por ali.
     */
    const pediuLevantar = input.wasMousePressed(2) || input.wasPressed('KeyR');
    if (pediuLevantar) this.levantarPendente = true;

    /**
     * Buffer de toque.
     *
     * O clique dado um quadro antes da bola entrar no alcance nao pode se
     * perder: sem isso o jogo parece travado justamente quando o jogador
     * acertou o tempo. E' o irmao do jumpBuffer do rpk.fps.
     */
    if (soltouOToque || pediuLevantar || this.motor.mergulhando) {
      this.bufferDeToque = PLAYER.hitBuffer + this.folgaDoBuffer;
    } else if (this.bufferDeToque > 0) {
      this.bufferDeToque -= dt;
      // Buffer vencido sem tocar na bola: a carga e a intencao morrem junto,
      // senao o proximo toque herda a forca de um ataque que nao aconteceu.
      if (this.bufferDeToque <= 0) this.esquecerAtaque();
    }

    if (this.bufferDeToque <= 0) return;

    if (this.sacando) {
      // Soltou com o corpo saindo do chao: o golpe espera a altura, senao o
      // saque viagem viraria um saque comum por dois quadros de pressa.
      const pes = this.motor.alturaDoSalto;
      const voando = pes >= VIAGEM.alturaMinima;
      if (!voando && !this.motor.noChao && this.motor.velocidadeVertical > 0) return;

      const leitura = lerCarga(this.carga);
      if (this.hitter.sacar(
        this.ball, this.court, this, this.pontoDeMira, leitura.forca, leitura.erro, leituraDe(leitura), voando,
      )) {
        this.bufferDeToque = 0;
        this.esquecerAtaque();
      }
      return;
    }

    // A bola que acabei de tocar e' do parceiro: o clique espera, nao vira nada.
    if (!this.rally.rallyVivo || !this.rally.podeTocar(this)) return;
    if (!this.hitter.alcanca(this.ball, this.motor.posicao)) return;

    /**
     * O clique fica armado e o toque sai quando a bola chega na mao.
     *
     * E' o que o buffer sempre prometeu: nao perder um clique adiantado. Sem
     * isto ele disparava no primeiro quadro em que a bola entra no alcance, que
     * e' o quadro em que ela esta' MAIS LONGE — o buffer perdoava o clique e
     * entregava o pior contato possivel. Com a bola ja' no alcance ele nao vence:
     * a espera e' do jogo, e nao de quem clicou.
     */
    if (this.esperarPelaBola()) {
      this.bufferDeToque += dt;
      return;
    }

    const acao = this.escolherAcao();
    this.escolherAlvo(acao, _alvoDoToque);

    /**
     * A barra so' cobra de quem ATACA.
     *
     * Um toque rapido de armacao e' carga quase zero, e passar o erro de
     * "batida apressada" nele puniria justamente o toque que DEVE ser rapido —
     * o passe e o levantamento nao tem o que carregar. Nem a largada: ela e' um
     * toque, e o que cobra dela e' a mira.
     */
    const leitura = lerCarga(this.carga);
    const comBarra = acao !== 'largada' && this.vaiAtacar(acao);

    if (this.hitter.bater(
      this.ball, this.court, this, acao, _alvoDoToque, this.motor.posicao,
      leitura.forca, comBarra ? leitura.erro : 0, comBarra ? leituraDe(leitura) : null,
    )) {
      this.bufferDeToque = 0;
      this.esquecerAtaque();
    }
  }

  protected override get vaiTocar(): boolean { return this.bufferDeToque > 0; }
  protected override get armandoOSaque(): boolean { return this.carregando; }
  protected override get armandoOAtaque(): boolean {
    return this.carregando && this.carga >= ATAQUE.cargaMinimaParaAtacar;
  }

  /** Segurando a barra no ponto de atacar, ou ja' soltou ela: a bola se pega no alto. */
  protected override get querAtacar(): boolean {
    if (this.precisaCruzarARede()) return true;
    if (this.levantarPendente) return false;
    return this.ataquePendente || this.armandoOAtaque;
  }

  /** Pra onde o jogador quer correr, em mundo: do teclado daqui, ou do navegador de la'. */
  private direcaoPedida(input: TeclasDoHumano): THREE.Vector3 {
    if (this.remoto) return this.remoto.direcao(_direcao);
    // Sem remoto, a entrada e' o `Input` deste navegador (ver `input`).
    return direcaoDoTeclado(input as Input, this.camera, _direcao);
  }

  private esquecerAtaque(): void {
    this.carga = 0;
    this.ataquePendente = false;
    this.levantarPendente = false;
  }

  /**
   * A acao sai do contexto, com uma excecao: atacar de pe' vira `ataque`.
   *
   * Sem isso, forcar o ataque com os pes no chao devolvia "levantamento" — o
   * solver de apice, um arco de 6 metros mirado longe. Ia por cima da rede,
   * mas em camera lenta.
   */
  private escolherAcao(): Acao {
    /**
     * Deitado so' sai manchete.
     *
     * O contexto diria "cortada" — o corpo esta' fora do chao e a bola pode
     * estar alta em relacao a ele. Mas quem esta' no ar aqui esta' esticado
     * rente a' areia, nao pulado na frente da rede, e uma cortada saindo de um
     * peixinho e' o jogo entendendo o gesto ao contrario.
     */
    if (this.motor.mergulhando || this.motor.levantando) return 'manchete';

    /**
     * Levantar e' a unica acao que o jogador PEDE contra o contexto.
     *
     * Bola na canela ou na cabeca, tanto faz: pedindo levantamento, ela sobe.
     * E' o toque que monta a jogada, e depender da altura em que a bola chegou
     * pra poder montar deixaria a decisao nas maos do adversario.
     */
    const contextual = this.hitter.escolherAcao(this.ball, this.motor.posicao, this.motor.noChao);

    /**
     * No ar, com a bola na altura de cravar, levantar perto da rede e' LARGAR.
     *
     * E' o mesmo pedido — "toca de leve, nao bate" — no lugar em que ele quer
     * dizer outra coisa. Do fundo continua sendo levantamento.
     */
    if (contextual === 'cortada' && this.levantarPendente && this.daPraLargar()) return 'largada';

    if (this.levantarPendente && !this.precisaCruzarARede()) return 'levantamento';

    if (contextual === 'cortada') {
      return this.energia >= 1 && lerCarga(this.carga).naZona ? 'super' : 'cortada';
    }
    return this.vaiAtacar(contextual) ? 'ataque' : contextual;
  }

  /** O toque vai cruzar a rede? */
  private vaiAtacar(acao: Acao): boolean {
    if (acao === 'largada' || acao === 'super') return true;
    // Levantar pedido explicitamente NUNCA cruza — a nao ser no ultimo toque
    // permitido, onde ficar com a bola e' ponto do adversario.
    if (this.levantarPendente) return this.precisaCruzarARede();
    return acao === 'cortada' || this.forcandoAtaque || this.precisaCruzarARede();
  }

  /**
   * Pra onde mandar a bola.
   *
   * Cortada, terceiro toque ou botao de ataque segurado => campo adversario,
   * na mira do mouse. Qualquer outra coisa => armacao no proprio campo.
   *
   * Isso e' o que faz os dois primeiros toques montarem a jogada sozinhos: o
   * jogador nao precisa decidir "passar ou atacar" a cada toque, so' quando
   * quiser quebrar o padrao.
   */
  private escolherAlvo(acao: Acao, out: THREE.Vector3): THREE.Vector3 {
    if (acao === 'largada') return this.alvoDaLargada(this.pontoDeMira, out);
    if (this.vaiAtacar(acao)) return out.copy(this.pontoDeMira);

    const profundidade = acao === 'manchete' ? PLAYER.bumpSetupDepth : PLAYER.setSetupDepth;
    return this.alvoDeArmacao(profundidade, out);
  }

  private get forcandoAtaque(): boolean {
    return this.ataquePendente;
  }

  /**
   * F forca o ataque, mesmo com carga baixa.
   *
   * E' a valvula pra quando a bola chega em cima e nao ha' tempo de segurar:
   * o toque sai fraco, mas sai por cima da rede em vez de armar no proprio
   * campo, que naquele momento seria perder o ponto.
   *
   * Morava no Shift, e o Shift virou a camera lenta. A troca e' de graca aqui e
   * nao era la': este modificador e' de INSTANTE — segura junto com o clique, no
   * momento do contato, ja' posicionado. A camera lenta e' de PERCURSO, e se
   * segura enquanto se corre atras da bola; tirar o indicador do D pra chegar no
   * F custava o passo, que e' justamente o que o poder existe pra dar.
   */
  private get segurandoModificador(): boolean {
    return !!this.input && this.input.isDown('KeyF');
  }

  /** O lance visto por quem joga. As dicas da primeira partida leem daqui. */
  get bolaDoMeuLado(): boolean { return this.bolaNoMeuLado(); }
  get meusToques(): number { return this.rally.toquesDoLado(this.side); }

  /**
   * Onde a barra esta', de 0 a 1 da VARREDURA inteira — nao da zona.
   *
   * O HUD desenha a barra toda, zona e excesso incluidos, entao ele precisa da
   * fracao do percurso e nao da forca resultante. A forca sai de `lerCarga`, e
   * nos dois tercos finais da barra ela NAO acompanha o preenchimento: e' o
   * ponto do QTE.
   */
  get forcaDoAtaque(): number { return this.carregando ? this.carga / ATAQUE.cargaMaxima : 0; }
  get carregandoAtaque(): boolean { return this.carregando; }

  /** Como a barra seria lida se o golpe saisse agora. O HUD pinta a zona daqui. */
  get leituraDaCarga(): LeituraDaCarga { return lerCarga(this.carga); }

  /**
   * A mira e' um ponto no CHAO, resolvido pela posicao do cursor.
   *
   * Por isso este jogo nao usa pointer lock: com o cursor preso so' existe
   * movimento relativo, e "onde eu quero que a bola caia" vira um acumulador
   * que o jogador tem que administrar. Com o cursor solto, o ponto e' onde ele
   * esta' olhando.
   */
  private atualizarMira(): void {
    if (this.remoto) {
      if (this.remoto.mira(_pontoDoChao)) {
        this.court.limitarMiraDoJogador(_pontoDoChao, oposto(this.side), this.pontoDeMira);
      } else {
        this.alvoPadrao(this.pontoDeMira);
      }
      return;
    }
    const input = this.input as Input | null;
    if (this.camera && input && miraDoPonteiro(input, this.camera, this.court.floorY, _pontoDoChao)) {
      this.court.limitarMiraDoJogador(_pontoDoChao, oposto(this.side), this.pontoDeMira);
    } else {
      this.alvoPadrao(this.pontoDeMira);
    }
  }
}
