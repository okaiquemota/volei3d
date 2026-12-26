import * as THREE from 'three';
import { ESTADIO, COLORS, COURT, MATCH, REDE, SUPER } from '../config';
import { Ball } from '../ball/Ball';
import { lerBloqueio, reacoesAoPonto } from '../match/jogadas';
import { LigacaoDoRally, Match, type EventosDaPartida, type Ponto } from '../match/Match';
import { AIPlayer } from '../players/AI';
import type { Corpos } from '../players/montarCorpo';
import type { Athlete } from '../players/Athlete';
import { Human } from '../players/Human';
import { Court, sinalDe, type Side } from './Court';
import { PASSO } from './Physics';
import type { Motor } from '../players/Motor';
import { construirQuadra, type Colisores } from './buildCourt';
import { construirRede, type RedeConstruida } from './buildRede';
import { TecidoDaRede, molaDoCorpo } from './tecidoDaRede';
import { construirPlacas, type PaineisConstruidos } from './buildPlacas';
import { construirTorcida, type TorcidaConstruida } from './buildTorcida';
import { Markers } from './Markers';

/**
 * Uma partida, numa quadra, num lugar do mundo.
 *
 * Ate' agora isto era o Game inteiro: uma quadra, uma bola, uma partida e dois
 * atletas, tudo cravado no orquestrador. Funcionava, e era o certo enquanto
 * havia uma quadra so'.
 *
 * A Arena e' o mesmo conteudo, autocontido e POSICIONAVEL. Nada aqui e' global
 * e nada conhece o Game: ela recebe onde fica, monta o que precisa, e roda
 * sozinha no `update`. Instanciar dez e' instanciar dez.
 *
 * E' isto que o prototipo em Unity ja' prometia no WorldHub e nunca entregou —
 * a promessa era legitima, porque o Court sempre resolveu tudo em espaco
 * LOCAL. Mover a quadra nunca exigiu tocar em bola, jogador ou IA.
 */
export class Arena {
  readonly court: Court;
  readonly colisores: Colisores;
  readonly ball: Ball;
  readonly match: Match;
  readonly markers = new Markers();

  /** Tudo que e' desenhado desta arena pendura aqui. */
  readonly raiz = new THREE.Group();

  /**
   * O pano da rede e o desenho dele.
   *
   * Fora do `desenhoDaQuadra` de proposito: aquele some quando a quadra e' de
   * modelo, e a rede reage a' bola nos tres cenarios.
   */
  readonly tecido = new TecidoDaRede();
  private readonly desenhoDaRede: RedeConstruida;
  /** Onde cada corpo estava, em z local, no quadro anterior. Ver `encostarNaRede`. */
  private readonly zAnterior = new WeakMap<object, number>();

  /** Os dois lados. Qualquer um pode ser humano ou bot. */
  home: Athlete;
  away: Athlete;

  private readonly descartaveis: Array<{ dispose(): void }> = [];

  /**
   * O desenho da quadra feito por codigo, e a pele de modelo que pode tomar o
   * lugar dele.
   *
   * Sao duas PELES do mesmo campo. Os colisores, os limites de area, o
   * julgamento de dentro e fora e a mira saem todos do `Court` e do config, e
   * nenhum deles muda: trocar de cenario troca o que se ve', nunca o que vale.
   * E' por isso que a troca cabe em dois `visible` e um `add`.
   */
  private desenhoDaQuadra!: THREE.Group;
  private peleDeModelo: THREE.Object3D | null = null;
  /** O estadio em volta, quando o cenario e' ESTADIO. Nao e' pele: e' vizinhanca. */
  private estadio: THREE.Object3D | null = null;
  /** O anel de propaganda. Anda com o estadio, mas e' medido pela quadra. */
  private placas: PaineisConstruidos | null = null;
  /** A torcida, sentada na arquibancada. Nasce e morre com o estadio. */
  private torcida: TorcidaConstruida | null = null;
  /** O placar do quadro passado, so' pra saber que ele andou. Ver `contarOsPontos`. */
  private readonly pontosVistos = { home: 0, away: 0 };
  /**
   * O resto do publico desta quadra: o da praia e' do mundo, e o do ginasio e'
   * da casca. O `Game` liga uma vez e ninguem mais escreve aqui.
   */
  publicoDeFora: ((forca: number) => void) | null = null;

  /** Segundos ate' os bots comecarem a partida seguinte. */
  private descanso = MATCH.descansoEntrePartidas;

  /**
   * A ligacao que os atletas desta arena usam pra perguntar do rally.
   *
   * Publica porque quem cria o humano e' o Game (so' ele tem camera e input), e
   * um atleta com ligacao propria responderia "rally parado" a partida inteira
   * e nunca tocaria na bola.
   */
  readonly rally = new LigacaoDoRally();

  constructor(
    readonly id: string,
    posicao: THREE.Vector3,
    rotacaoY: number,
    eventos: EventosDaPartida = {},
  ) {
    this.court = new Court(posicao, rotacaoY);

    const quadra = construirQuadra(this.court);
    this.raiz.add(quadra.root);
    this.desenhoDaQuadra = quadra.root;
    this.colisores = quadra.colisores;
    this.descartaveis.push(...quadra.descartaveis);

    this.desenhoDaRede = construirRede(this.court, this.tecido);
    this.raiz.add(this.desenhoDaRede.root);
    this.descartaveis.push(this.desenhoDaRede);

    this.ball = new Ball(this.court, this.colisores);
    this.raiz.add(this.ball.mesh);
    this.descartaveis.push(this.ball);

    this.raiz.add(this.markers.group);
    this.descartaveis.push(this.markers);

    /**
     * Os dois lados nascem como BOTS.
     *
     * Uma arena tem que jogar sozinha — e' o que faz dez quadras numa praia
     * terem jogo acontecendo em vez de dez quadras vazias. Quando um humano
     * entra, ele substitui um dos dois (`ocupar`), e quando sai o bot volta.
     */
    this.home = this.criarBot('home');
    this.away = this.criarBot('away');

    this.match = new Match(this.court, this.ball, this.home, this.away, eventos);
    this.rally.match = this.match;

    this.ball.aoTocar = (por) => {
      const quem = por.side === 'home' ? this.home : this.away;
      quem.contarOToque();
      this.match.registrarToque(por.side, quem.hitter.ultimaAcao, quem.hitter.ultimaQualidade);
    };
    this.apresentar();
  }

  /** Cada um sabe quem esta' do outro lado: a CPU le' o pulo e o lugar dele. */
  private apresentar(): void {
    this.home.adversario = this.away;
    this.away.adversario = this.home;
  }

  /**
   * Troca a pele da quadra. `null` volta pro desenho por codigo.
   *
   * O modelo chega como MOLDE e e' clonado aqui — `Object3D.clone` compartilha
   * geometria e material, entao tres quadras na praia custam tres arvores de
   * nos e uma copia da malha. Por isso o `dispose` do modelo e' do molde, e nao
   * das arenas: descartar a geometria de uma esvaziaria as outras duas.
   */
  usarModelo(molde: THREE.Object3D | null): void {
    if (this.peleDeModelo) {
      this.raiz.remove(this.peleDeModelo);
      this.peleDeModelo = null;
    }

    if (molde) {
      this.peleDeModelo = molde.clone();
      this.peleDeModelo.applyMatrix4(this.court.matrix);

      this.raiz.add(this.peleDeModelo);
    }

    this.desenhoDaQuadra.visible = molde === null;
  }

  /**
   * Poe (ou tira) o estadio em volta desta quadra. `null` tira.
   *
   * Separado de `usarModelo` de proposito, porque sao coisas diferentes: a pele
   * SUBSTITUI o desenho da quadra, o estadio nao substitui nada — ele e' o que
   * fica em VOLTA, e a quadra desenhada por codigo continua igual embaixo dele.
   * Juntar os dois num metodo so' obrigaria um `if` pra decidir se o desenho da
   * quadra some, e seria exatamente o tipo de conta escondida que a troca de
   * cenario nao pode ter.
   */
  usarEstadio(molde: THREE.Object3D | null): void {
    if (this.estadio) {
      this.raiz.remove(this.estadio);
      this.estadio = null;
    }
    if (this.placas) {
      this.raiz.remove(this.placas.malha);
      this.placas.dispose();
      this.placas = null;
    }
    if (this.torcida) {
      this.raiz.remove(this.torcida.root);
      this.torcida.dispose();
      this.torcida = null;
    }

    if (molde) {
      /**
       * As placas nascem com o estadio e medem a partir da QUADRA.
       *
       * Por isso nao entram no clone do modelo: elas nao encolhem junto com a
       * arquibancada. E' o que permite o estadio chegar mais perto sem a
       * propaganda invadir a zona livre.
       */
      this.placas = construirPlacas();
      this.placas.malha.applyMatrix4(this.court.matrix);
      this.raiz.add(this.placas.malha);

      this.estadio = molde.clone();
      // Encolhe ANTES de ir pro lugar da quadra: `applyMatrix4` multiplica por
      // cima do que ja' esta' na matriz, entao a ordem e' escala e depois posto.
      this.estadio.scale.setScalar(ESTADIO.escala);

      /**
       * A torcida e' medida AQUI, entre encolher e posicionar.
       *
       * Ela descobre os lugares por raycast contra os degraus, entao o estadio
       * tem que estar na escala final — medido antes de encolher, a torcida
       * ficaria boiando onde a arquibancada estava. E tem que ser antes do
       * `court.matrix`, porque assim os dois recebem a mesma matriz depois e
       * chegam juntos no lugar da quadra.
       */
      this.estadio.updateMatrixWorld(true);
      this.torcida = construirTorcida(this.estadio);

      this.estadio.applyMatrix4(this.court.matrix);
      this.torcida.root.applyMatrix4(this.court.matrix);
      this.raiz.add(this.estadio);
      this.raiz.add(this.torcida.root);
    }
  }

  /**
   * A pele dos dois atletas desta arena.
   *
   * Guardada, porque `ocupar` e `liberar` DESCARTAM o atleta e criam outro: sem
   * lembrar qual e' a pele, entrar numa quadra devolveria uma capsula no meio
   * de dois bonecos.
   */
  private modeloDoAtleta: Corpos | null | undefined = undefined;

  /** `null` e' "nao ha' modelo" (a carga falhou): os atletas viram capsula. */
  usarModeloDeAtleta(modelo: Corpos | null): void {
    this.modeloDoAtleta = modelo;
    this.home.usarModelo(modelo);
    this.away.usarModelo(modelo);
  }

  private criarBot(lado: Side): AIPlayer {
    const bot = new AIPlayer(
      'CPU',
      lado,
      lado === 'home' ? COLORS.home : COLORS.away,
      this.court,
      this.ball,
      this.rally,
    );
    this.raiz.add(bot.objeto);
    // Ainda carregando: o bot fica sem corpo ate' `usarModeloDeAtleta`.
    if (this.modeloDoAtleta !== undefined) bot.usarModelo(this.modeloDoAtleta);
    return bot;
  }

  /**
   * Poe um humano num dos lados, no lugar do bot.
   *
   * O atleta que sai e' DESCARTADO e o que entra e' novo. Trocar o "cerebro"
   * de um atleta existente seria menos alocacao, mas obrigaria Human e AI a
   * compartilharem estado mutavel — e a primeira coisa a quebrar seria o buffer
   * de toque do humano herdando o cooldown do bot.
   */
  ocupar(lado: Side, quem: Athlete): void {
    this.trocar(lado, quem);
  }

  /**
   * Tira o humano e devolve o bot.
   *
   * A partida NAO recomeca: placar, saque e contagem de toques continuam de pe'
   * e o bot assume no proximo toque. Sair no meio de um rally significa que a
   * bola que estava vindo pra voce vai pro bot, que e' o mesmo que aconteceria
   * numa quadra de verdade se voce saisse andando.
   */
  liberar(lado: Side): void {
    this.trocar(lado, this.criarBot(lado));
  }

  private trocar(lado: Side, quem: Athlete): void {
    const antigo = lado === 'home' ? this.home : this.away;
    this.raiz.remove(antigo.objeto);
    antigo.dispose();

    // O atleta que entra herda a pele da arena. O bot recem-criado ja' vem
    // vestido pelo `criarBot`; o humano chega de fora e nao sabe de nada.
    if (this.modeloDoAtleta !== undefined) quem.usarModelo(this.modeloDoAtleta);

    if (lado === 'home') this.home = quem;
    else this.away = quem;

    if (quem.objeto.parent !== this.raiz) this.raiz.add(quem.objeto);
    this.match.trocarAtleta(lado, quem);
    this.apresentar();

    /**
     * Se a bola estava na mao de quem saiu, ela vai pra mao de quem entrou.
     *
     * A bola presa segue uma ANCORA — um Object3D dentro do corpo do sacador.
     * Trocar de atleta no meio da espera do saque deixa essa ancora fora da
     * cena, e a bola congela no ar onde o corpo antigo estava, esperando um
     * saque que nao vem mais.
     */
    if (this.match.estadoAtual === 'esperandoSaque' && this.match.quemSaca === lado) {
      quem.prepararSaque();
      this.ball.prender(quem.ancoraDeSaque);
    }
  }

  /**
   * Qual lado desta quadra esta' mais perto deste ponto, e a que distancia.
   *
   * A distancia e' ate' a AREA DE JOGO daquele lado (meia quadra + zona livre),
   * nao ate' o centro: quem chega pela lateral esta' tao perto de entrar quanto
   * quem chega pelo fundo, e medir do centro diria que nao.
   */
  ladoMaisPerto(mundo: THREE.Vector3): { lado: Side; distancia: number } {
    this.court.paraLocal(mundo, _local);
    const lado: Side = _local.z < 0 ? 'home' : 'away';

    const foraX = Math.max(0, Math.abs(_local.x) - this.court.halfWidthFree);
    // Em Z a area do lado vai da rede (0) ate' a linha de fundo mais a zona livre.
    const z = Math.abs(_local.z);
    const foraZ = Math.max(0, z - this.court.halfLengthFree);

    return { lado, distancia: Math.hypot(foraX, foraZ) };
  }

  /** Onde quem sai desta quadra reaparece: do lado de fora, atras do fundo. */
  saidaDe(lado: Side, out: THREE.Vector3): THREE.Vector3 {
    return this.court.paraMundo(
      _local.set(0, 0, sinalDe(lado) * (this.court.halfLengthFree + SAIDA)),
      out,
    );
  }

  /** O humano desta arena, se houver. O espectador nao tem. */
  get humano(): Human | null {
    if (this.home instanceof Human) return this.home;
    if (this.away instanceof Human) return this.away;
    return null;
  }

  update(dt: number): void {
    this.recomecarSeAcabou(dt);
    this.match.update(dt);
    this.home.update(dt);
    this.away.update(dt);
    this.tentarBloqueio(dt);
    this.ball.update(dt);
    this.sentirARede(dt);
    this.atualizarMarcadores();
    this.contarOsPontos(dt);
  }

  /**
   * A bola vai encontrar as maos de alguem na rede neste quadro?
   *
   * Pergunta ANTES da bola andar, olhando o caminho dela ate' o quadro que vem
   * (mais um passo, que e' o que o acumulador pode guardar): depois, a 24 m/s,
   * ela ja' estaria do outro lado.
   *
   * Saque nao se bloqueia, e bloqueio nao se bloqueia de volta.
   */
  private tentarBloqueio(dt: number): void {
    if (!this.match.rallyVivo || this.ball.presa || !this.ball.ultimoTocador) return;
    const deQuem = this.ball.ultimoTocador.side;
    const [ataca, defende] = deQuem === 'home' ? [this.home, this.away] : [this.away, this.home];
    if (!defende.podeBloquear) return;
    const acao = ataca.hitter.ultimaAcao;
    if (acao === 'saque' || acao === 'viagem' || acao === 'bloqueio') return;

    const b = lerBloqueio(
      this.court.paraLocal(this.ball.posicao, _bola),
      _vel.copy(this.ball.velocidade).applyQuaternion(this.court.quaternionInv),
      this.court.paraLocal(defende.posicao, _local),
      sinalDe(defende.side),
      dt + PASSO,
    );
    if (b) defende.bloquear(b);
  }

  /** O mundo congelou num golpe: so' o gesto de quem bateu continua. Ver `Athlete.terminarGesto`. */
  terminarGestos(dt: number): void {
    this.home.terminarGesto(dt);
    this.away.terminarGesto(dt);
  }

  /**
   * O que encostou na rede neste quadro, passado pro pano.
   *
   * A bola manda a FORMA (o pano segue o afundamento que a fisica calculou) e
   * a batida na fita manda um TRANCO. Os corpos empurram e passam a
   * velocidade deles. Depois o pano anda sozinho — e dorme quando assenta, que
   * e' quase sempre: a rede parada nao custa nada.
   */
  private sentirARede(dt: number): void {
    const contato = this.ball.naRede;
    if (contato.batidaNaFita !== 0) {
      this.tecido.cutucar(contato.xDaFita, COURT.netHeight, 0.9, contato.batidaNaFita * 0.5);
      contato.batidaNaFita = 0;
    }

    for (const atleta of [this.home, this.away]) {
      this.encostarNaRede(atleta, atleta.posicao, !atleta.motor.noChao, dt, atleta.motor);
    }

    this.tecido.update(dt);

    // A forma da bola vem DEPOIS do passo do pano, e antes do desenho: se
    // viesse antes, o pano relaxava a barriga no mesmo quadro e a bola
    // aparecia 10 cm pra dentro da malha. No quadro seguinte o pano parte
    // dessa forma, e quando a bola solta ele volta balancando.
    if (contato.lado !== 0) this.tecido.afundar(contato.x, contato.y, contato.afundamento, -contato.lado);
    this.desenhoDaRede.atualizar();
  }

  /**
   * Um corpo perto da rede: tronco e cabeca, e as maos quando esta' no ar.
   *
   * Publico porque o banhista tambem encosta — e ele nao e' atleta de arena
   * nenhuma; quem sabe dele e' o `Game`. `pes` e' a posicao do corpo em
   * mundo, com y na altura dos pes (a do pulo). `quem` e' so' a chave pra
   * lembrar onde aquele corpo estava no quadro anterior.
   *
   * A velocidade sai do DESLOCAMENTO entre dois quadros, e nao do motor. O
   * motor zera a velocidade no eixo em que o corpo bate no limite — e o limite
   * de quem joga e' justamente o vao da rede. Lida do motor, a velocidade de
   * quem chega correndo seria zero exatamente no quadro do encontrao.
   */
  encostarNaRede(quem: object, pes: THREE.Vector3, noAr: boolean, dt: number, motor?: Motor): void {
    const local = this.court.paraLocal(pes, _local);
    const antes = this.zAnterior.get(quem);
    this.zAnterior.set(quem, local.z);
    if (Math.abs(local.z) > REDE.corpo.alcance || Math.abs(local.x) > REDE.meiaLargura + 0.5) return;

    const lado = local.z < 0 ? -1 : 1;
    // Um salto de posicao (entrou na quadra, voltou pro saque) nao e' encontrao.
    const salto = antes === undefined || dt <= 0 || Math.abs(local.z - antes) / dt > 12;
    const bruta = salto ? 0 : (local.z - antes!) / dt;
    const vz = REDE.corpo.repasse * bruta;
    const { tronco, ombros, cabeca, maos } = REDE.corpo;

    // A rede empurra de volta quem entrou nela (`molaDoCorpo`). So' onde ha'
    // malha pra ceder: perto dos postes o limite de area ja' e' duro.
    if (motor && Math.abs(local.x) < REDE.meiaLargura) {
      const a = molaDoCorpo(local.z, bruta);
      if (a !== 0) {
        _empurrao.set(0, 0, a).applyQuaternion(this.court.quaternion);
        motor.empurrar(_empurrao.x, _empurrao.z);
      }
    }

    this.tecido.encostar(local.x, local.y + tronco.altura, local.z, tronco.raio, vz);
    this.tecido.encostar(local.x, local.y + ombros.altura, local.z, ombros.raio, vz);
    this.tecido.encostar(local.x, local.y + cabeca.altura, local.z, cabeca.raio, vz);
    if (noAr) this.tecido.encostar(local.x, local.y + maos.altura, local.z - lado * maos.frente, maos.raio, vz);
  }

  /**
   * A torcida comemora (e o medidor da SUPER anda) quando o PLACAR MUDA — lido
   * aqui, e nao por evento.
   *
   * Pendurar num `pontoFeito` foi a primeira tentativa e nao para de pe': os
   * campos de `match.eventos` sao do `Game`, que os SOBRESCREVE ao focar uma
   * quadra (`arena.match.eventos.pontoFeito = ...`). O gancho existia no
   * construtor e era destruido no primeiro foco — a torcida ficava muda e nada
   * acusava, porque um evento que ninguem chama nao da' erro.
   *
   * Comparar dois inteiros por quadro custa nada e nao tem dono. E a regra fica
   * dita do jeito que ela e': quem comemora, comemora porque o placar andou.
   */
  private contarOsPontos(dt: number): void {
    const { home, away } = this.match.placar;
    const vistos = this.pontosVistos;
    // So' pra CIMA: fim de partida zera o placar, e ninguem comemora isso.
    if (home + away > vistos.home + vistos.away) {
      const g = SUPER.ganho;
      this.home.ganharEnergia(home > vistos.home ? g.ponto : g.pontoPerdido);
      this.away.ganharEnergia(away > vistos.away ? g.ponto : g.pontoPerdido);
      const ponto = this.match.ultimoPonto;
      if (ponto) this.reagirAoPonto(ponto, this.match.estadoAtual === 'acabou');
    }
    vistos.home = home;
    vistos.away = away;
    if (!this.torcida) return;

    // O `dt` e' o do JOGO: em camera lenta a arquibancada arrasta junto com o
    // resto do mundo, senao ela denuncia que o tempo la' fora continua normal.
    this.torcida.update(dt);
  }

  /**
   * O ponto visto da quadra: os dois corpos reagem, e o publico dela se levanta.
   *
   * O visitante do online chama daqui tambem, quando a noticia chega: la' o
   * `update` nao roda, e ninguem conta os pontos.
   */
  reagirAoPonto({ lado, motivo, destaque }: Ponto, acabou: boolean): void {
    const [quemFez, quemLevou] = lado === 'home' ? [this.home, this.away] : [this.away, this.home];
    const { fez, levou } = reacoesAoPonto({ destaque, erro: motivo !== 'BOLA NO CHAO', acabou });
    quemFez.reagir(fez, acabou);
    quemLevou.reagir(levou);
    this.animarOPublico(1);
  }

  /** O publico inteiro desta quadra: 1 e' a festa do ponto, menos que isso e' uma palma. */
  animarOPublico(forca: number): void {
    this.torcida?.comemorar(undefined, forca);
    this.publicoDeFora?.(forca);
  }

  /** Cada um no seu lugar, de pe' e com a pose assentada: e' como a quadra fica atras do menu. */
  recompor(): void {
    for (const a of [this.home, this.away]) {
      a.aoTerminarOPonto();
      // De uma vez: atras do menu o mundo nao anda, e a mistura entre os clipes
      // ficaria parada no meio.
      a.sincronizarVisual(1);
    }
    this.esconderMarcadores();
  }

  /**
   * Uma quadra de bots nunca fica parada.
   *
   * Sem isto, a quadra que o jogador so' assiste joga uma partida, alguem
   * chega a 15 e a quadra morre ali — dois bonecos de pe' olhando pra uma bola
   * na mao, pro resto da sessao. Numa praia com varias quadras, a segunda vez
   * que o jogador passa por ali ja' encontra cenario em vez de jogo.
   *
   * Onde ha' humano isto NAO vale: quem perdeu tem direito a ver o placar
   * final e decidir se joga de novo.
   */
  private recomecarSeAcabou(dt: number): void {
    if (this.match.estadoAtual !== 'acabou' || this.humano !== null) return;

    this.descanso -= dt;
    if (this.descanso > 0) return;

    this.descanso = MATCH.descansoEntrePartidas;
    this.match.comecar();
  }

  /**
   * Os aneis no chao desta arena.
   *
   * A mira so' aparece se houver humano aqui — numa quadra de bots ela seria
   * ruido, e com dez quadras na tela ruido vira sujeira.
   */
  private atualizarMarcadores(): void {
    // Acabou o set: a bola que ainda quica nao e' de ninguem.
    const acabou = this.match.vencedor !== null;
    this.marcarQueda(acabou || this.ball.presa || this.ball.parada);

    const humano = this.humano;
    const vale = !acabou && humano !== null
      && (humano.sacando || this.court.ladoDe(this.ball.posicao) === humano.side);

    if (vale && humano) this.markers.mostrarMira(humano.pontoDeMira, humano.forcaDoAtaque);
    else this.markers.esconderMira();
  }

  /** O anel da queda prevista — a mesma previsao da IA (ver CLAUDE.md, "Marcadores"). */
  private marcarQueda(semVoo: boolean): void {
    if (semVoo) {
      this.markers.esconderQueda();
      return;
    }
    const tempo = this.ball.preverPouso(this.court.floorY + this.ball.raio, _queda);
    _queda.y = this.court.floorY;
    if (tempo > 0.08) this.markers.mostrarQueda(_queda, tempo);
    else this.markers.esconderQueda();
  }

  /**
   * Os marcadores no navegador do VISITANTE do jogo online.
   *
   * La' a arena nao roda (`update` nao e' chamado: quem simula e' o
   * anfitriao), mas a bola recebe posicao E velocidade da foto — e com as duas
   * a previsao da queda sai igual a' de quem simula. A mira e' a do proprio
   * visitante, resolvida no navegador dele.
   */
  marcadoresDeFora(bolaPresa: boolean, mira: THREE.Vector3 | null, forca: number): void {
    this.marcarQueda(bolaPresa);
    if (mira) this.markers.mostrarMira(mira, forca);
    else this.markers.esconderMira();
  }

  /** Deixa os marcadores visiveis pro aquecimento de shaders. */
  prepararAquecimento(): void {
    this.markers.prepararAquecimento();
  }

  esconderMarcadores(): void {
    this.markers.esconderQueda();
    this.markers.esconderMira();
    this.markers.esconderAnel();
  }

  dispose(): void {
    this.home.dispose();
    this.away.dispose();
    for (const d of this.descartaveis) d.dispose();
  }
}

const _queda = new THREE.Vector3();
const _bola = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _local = new THREE.Vector3();
const _empurrao = new THREE.Vector3();

/** Quantos metros pra fora da area de jogo quem sai da quadra reaparece. */
const SAIDA = 2;
