/**
 * Todos os numeros que valem a pena mexer ficam aqui.
 *
 * Os valores vieram do prototipo em Unity (hoje em RIP.volei3d-unity) e foram
 * mantidos como estavam: o port e' de COMPORTAMENTO, entao mudar tuning aqui
 * so' depois que o jogo estiver jogando igual ao original.
 *
 * Convencao de eixos, no espaco LOCAL da quadra:
 *   X = largura (lateral)
 *   Z = comprimento; a rede fica no plano Z = 0
 *   Y = altura; o chao da quadra fica em Y = 0
 *
 * O lado HOME (voce) vive em Z negativo, o AWAY (CPU) em Z positivo.
 */

/** Gravidade do mundo. A bola e o atleta multiplicam esta base. */
export const GRAVITY = 9.81;

export const COURT = {
  /** Comprimento no eixo Z. Oficial de volei de praia: 16 m. */
  length: 16,
  /** Largura no eixo X. Oficial: 8 m. */
  width: 8,
  /** Largura da fita das linhas. O maximo oficial: com 5 cm, a linha do outro lado some na tela. */
  lineWidth: 0.08,
  /**
   * Faixa de areia em volta da quadra.
   *
   * Nao e' so' visual: e' TAMBEM o limite de corrida dos atletas. Diminuir isso
   * aperta o jogo, porque uma bola profunda deixa de ser alcancavel.
   */
  freeZone: 4,

  /** Altura da borda superior da rede. */
  netHeight: 2.24,
  /** Altura da malha, medida do topo pra baixo. */
  netDepth: 1.0,
  /** Espessura do colisor da rede. */
  netThickness: 0.08,
  postHeight: 2.55,
  /** Distancia do poste pra fora da linha lateral. */
  postOffset: 0.7,
  postRadius: 0.06,

  /** Distancia da rede em que o atleta nasce, como fracao do meio-campo. */
  spawnDepthRatio: 0.6,
  /** Distancia atras da linha de fundo em que o sacador se posiciona. */
  serveBackOffset: 0.8,
  /** Altura em que a bola fica parada, na mao do sacador, antes do saque. */
  serveBallHeight: 1.35,
} as const;

export const BALL = {
  radius: 0.105,
  /**
   * Gravidade efetiva da bola: 9.81 x 1.35.
   *
   * O multiplicador existe pra deixar as trocas mais rapidas sem quebrar a
   * leitura da trajetoria — bola de volei real "flutua" demais pra um jogo em
   * terceira pessoa. E' o `g` de TODOS os calculos de trajetoria.
   */
  gravity: 9.81 * 1.35,
  /** Arrasto do ar. Baixo de proposito: trajetoria previsivel. */
  damping: 0.12,
  /** Teto de velocidade. Evita a bola sumir num toque mal resolvido. */
  maxSpeed: 34,
  /**
   * Abaixo desta velocidade, em contato com o chao, a bola dorme.
   * Sem isso ela treme na areia pra sempre.
   */
  sleepSpeed: 0.2,
  /** Spin visual (rad/s). Nao afeta a trajetoria: nao ha' efeito Magnus. */
  visualSpin: 8,
} as const;

/**
 * Restituicao e atrito por superficie.
 *
 * No Unity isso saia da combinacao dos materiais de fisica dos dois colisores,
 * com uma regra de precedencia que nao e' obvia (vence o modo de maior enum).
 * Aqui os valores JA' ESTAO combinados — sao o resultado final, nao os
 * ingredientes.
 */
export const SURFACE = {
  /** Areia: quique curto, a bola morre rapido. */
  sand: { restitution: 0.415, tangential: 0.65 },
  /**
   * A SAIA invisivel abaixo da rede: praticamente mata a bola.
   *
   * A malha e a fita nao usam mais isto — elas cedem, e moram em `REDE`.
   */
  net: { restitution: 0.05, tangential: 0.6 },
  /** Poste: duro, devolve. */
  post: { restitution: 0.55, tangential: 0.8 },
  /** Fora do campo: so' precisa resolver o ponto. */
  out: { restitution: 0.35, tangential: 0.5 },
} as const;

/**
 * A rede como corpo que CEDE, e nao como parede.
 *
 * Era uma caixa de 8 cm de espessura com restituicao 0,05: a bola batia e caia
 * morta, de uma vez, contra um plano que nao se mexia. Rede de verdade e' pano:
 * a bola afunda, a malha estufa, segura, e devolve a bola cansada pro lado de
 * onde ela veio. E a fita de cima e' um cabo esticado — bola que raspa nela
 * quica e pode cair de qualquer lado.
 *
 * DUAS coisas separadas moram aqui, e a separacao e' o que protege a IA:
 *
 * - a BOLA contra a rede e' uma conta fechada (mola + amortecedor contra o
 *   plano da rede, e um cilindro na fita), que so' depende do estado da bola.
 *   A previsao da IA (`preverQueda`) so' simula o voo livre, entao nada aqui
 *   pode desencontrar dela;
 * - o TECIDO que se ve' e' uma simulacao a parte, empurrada pela bola e pelos
 *   corpos. Ele desenha, e nao devolve nada pra bola.
 */
export const REDE = {
  /**
   * De poste a poste, e nao so' a largura da quadra.
   *
   * A caixa antiga tinha os 8 m da quadra, e sobravam 70 cm de vao ate' cada
   * poste — um buraco na altura da rede por onde a bola passava. Rede de
   * verdade e o modelo do ginasio vao ate' o poste; o poste esta' a 4,7 m do
   * centro, com 6 cm de raio.
   */
  meiaLargura: COURT.width / 2 + COURT.postOffset - COURT.postRadius - 0.04,

  /**
   * A malha contra a bola: aceleracao por metro de afundamento, e freio.
   *
   * MEDIDOS, e nao tirados da formula do oscilador. A conta continua (fator de
   * amortecimento 0,7 com rigidez 1000 e freio 45) prometia 29 cm de barriga
   * pra uma cortada de 20 m/s, e o passo de 1/100 s entregou 17: com o freio
   * aplicado em pedacos de um centesimo, cada passo corta mais velocidade do
   * que a exponencial cortaria. Varridos no passo de verdade, 600 e 30 dao:
   *
   *   24 m/s: afunda 37 cm, fica 0,16 s na malha, volta com 5% da velocidade
   *   34 m/s: afunda 52 cm (o fundo e' 60)
   *    8 m/s: afunda 13 cm
   *
   * Os 5% sao o mesmo "rede mata a bola" da caixa antiga, so' que agora com o
   * caminho do meio — afundar, segurar e soltar.
   */
  rigidez: 600,
  amortecimento: 30,
  /** O quanto a malha segura o deslize da bola por ela, por segundo. */
  atrito: 6,
  /** Dali pra frente a malha nao cede mais: vira parede. */
  afundamentoMaximo: 0.6,

  /**
   * A fita do topo, um cabo esticado: quica mais que a malha, e desvia.
   *
   * A bola que raspa na fita perde pouco do deslize (0,85) e ganha um quique
   * pra cima — e' o "bola na fita" que cai do outro lado ou volta.
   */
  fita: { raio: 0.035, restituicao: 0.3, tangencial: 0.85 },

  /** O pano que se ve'. So' desenho: nao toca na bola. */
  tecido: {
    /**
     * Pontos da malha: 47 x 9 da' um a cada 20 cm por 12,5 cm.
     *
     * Com 37 x 6 (25 x 20 cm) um corpo entrando na rede deformava dois ou tres
     * pontos, e a barriga saia como uma dobra em vez de curva. Sao 423 pontos,
     * e o pano dormindo nao custa nada.
     */
    colunas: 47,
    linhas: 9,
    /**
     * Velocidade da onda no pano, em m/s, nos dois sentidos.
     *
     * A FITA e a CORDA de baixo sao cabos esticados entre os postes, e cabo
     * esticado segura pela TENSAO ao longo dele — nao por uma ancora no
     * plano. A primeira versao ancorava a fita com forca, e o tranco numa ponta
     * morria antes de andar dois metros (0,9 mm a 6 m de distancia): a rede
     * parecia um monte de retalhos. Com os cabos mais tensos que a malha, a
     * onda corre pela fita de um poste ao outro em ~0,7 s.
     */
    onda: 5.5,
    ondaDaFita: 11,
    ondaDaBase: 8,
    /** O que puxa cada ponto de volta pro plano. Fraco: quem segura e' a tensao. */
    ancora: 12,
    ancoraDaFita: 30,
    ancoraDaBase: 25,
    /** Freio do pano, por segundo. Baixo o bastante pra balancar duas ou tres vezes. */
    amortecimento: 3,
    /** Raio em que a bola deforma o pano em volta do ponto de contato. */
    raioDaBola: 0.45,
  },

  /**
   * Os corpos contra a rede.
   *
   * A primeira versao barrava o corpo a 35 cm do plano (`Court.NET_GAP`), uma
   * parede invisivel ANTES da rede: o tronco so' rocava a malha (5 cm, medido)
   * e o veredito foi "batendo de frente, a rede nem se mexe". Agora a partir
   * dali a rede e' MOLA: o corpo entra ate' `folgaMinima` do plano, a malha
   * cede em volta dele, e empurra de volta com `rigidez` por metro de entrada.
   *
   * Segurando o passo contra a rede, o motor acelera a 45 m/s^2 e a mola
   * equilibra em 45 / 180 = 25 cm de entrada. Chegando correndo, o corpo vai
   * ate' o fundo e volta — `freio` so' age em quem esta' ENTRANDO, pra rede
   * nao virar trampolim.
   */
  corpo: {
    /**
     * Esferas do corpo, a partir dos pes: altura do centro e raio. O raio do
     * tronco e' o `NET_GAP`: a malha comeca a ceder exatamente onde a mola
     * comeca a empurrar.
     */
    tronco: { altura: 1.2, raio: 0.35 },
    ombros: { altura: 1.5, raio: 0.32 },
    cabeca: { altura: 1.75, raio: 0.22 },
    /** As maos so' contam no ar, um palmo a' frente do corpo, na direcao da rede. */
    maos: { altura: 2.25, raio: 0.22, frente: 0.25 },
    /** Mais longe que isto do plano, o corpo nao tem nada com a rede. */
    alcance: 0.9,
    /** Quanto da velocidade de quem entra na rede o pano leva junto. */
    repasse: 0.8,
    /** O mais perto do plano que o CENTRO do corpo chega: o fundo da rede pra um corpo. */
    folgaMinima: 0.08,
    rigidez: 180,
    freio: 8,
  },
} as const;

export const ATHLETE = {
  /** Altura e raio da capsula de colisao. */
  height: 1.86,
  radius: 0.32,

  moveSpeed: 6.5,
  acceleration: 45,
  deceleration: 60,

  jumpHeight: 0.85,
  /**
   * Gravidade do corpo: 2x a do mundo.
   *
   * Pulo com a gravidade do mundo fica lento e "lunar". Dobrando, o salto sai
   * seco — sobe rapido, para no alto, desce rapido — que e' como um atleta pula.
   */
  gravity: GRAVITY * 2,
  /** Janela em que o pulo ainda e' aceito depois de sair do chao. */
  coyoteTime: 0.08,
  /** Velocidade da virada (usada com damp). */
  turnSpeed: 14,
} as const;

/**
 * O mergulho: jogar o corpo no chao pra alcancar o que os pes nao alcancam.
 *
 * E' uma TROCA, e o desenho inteiro sai disso: alcance extra agora, em troca de
 * nao poder corrigir no meio do voo e de ficar caido depois. Sem o custo seria
 * so' uma corrida mais rapida, e todo mundo mergulharia o tempo todo.
 *
 * Ele nasceu pra andar junto com a camera lenta, e por isso o VOO e' a janela
 * que importa: e' durante ele que o corpo esta' estendido, e e' ele que a
 * camera lenta estica de 0,42 s pra mais de um segundo vivido. Sem o poder o
 * mergulho e' uma leitura; com ele, uma decisao.
 */
/**
 * O ESTADIO, em cima da quadra.
 *
 * `escala` tem um piso MEDIDO, e quem o define mudou de dono. Era o anel de
 * placas do proprio modelo, a 13,37 m do centro — e por isso o estadio nao
 * descia de 0,60. Com o anel refeito em codigo (`buildPlacas`), medido a partir
 * da quadra e nao do estadio, quem passou a chegar primeiro na area de jogo e'
 * a ARQUIBANCADA, cuja borda interna esta' a 16,25 m. Logo
 *
 *   16,25 * escala > 8   ou seja   escala > 0,49
 *
 * e o teste de vertices confirma: 0,55 passa, 0,50 reprova. Em 0,55 a borda da
 * arquibancada fica a 8,94 m, noventa centimetros depois de onde o atleta pode
 * chegar correndo.
 *
 * O que se paga por essa proximidade: a arena fica APERTADA. Entre a linha da
 * zona livre e a arquibancada cabem menos de dois metros, e por isso sair da
 * quadra ali serve pra andar a volta e olhar, nao pra passear. Querendo espaco
 * de sobra, o caminho e' subir este numero de volta.
 */
export const ESTADIO = {
  /** Quanto o estadio encolhe em volta da quadra. 1 e' o tamanho do modelo. */
  escala: 0.55,
  /**
   * Ate' onde da' pra andar depois de sair da quadra, dentro do estadio.
   *
   * Fica logo DENTRO do anel de placas (8,5 x 12,5): a propaganda e' a parede
   * de verdade, e atravessar ela e' o unico jeito errado de sair da quadra.
   */
  passeio: { x: 8.3, z: 12.3 },
  /** Ate' onde vai a sombra em volta da quadra (m): a arquibancada baixa, que e' a que se ve'. */
  meiaDaSombra: 32,

  /**
   * A torcida.
   *
   * `passo` e' a malha de lugares, em metros do estadio JA' ENCOLHIDO — e' o
   * espacamento entre duas pessoas sentadas lado a lado.
   *
   * `densidade` e' quanto desses lugares fica ocupado. Cheio demais (1) vira um
   * tapete de cabecas com cara de textura; vazio demais denuncia a grade. Em
   * 0,72 sobram buracos irregulares, que e' como arquibancada cheia se parece.
   *
   * `altura` e' de uma pessoa SENTADA, do banco ao alto da cabeca, e ela nao e'
   * de gente em escala real — e' proporcional ao DEGRAU. Com o estadio em 0,55
   * o degrau sobe uns 30 cm, e um corpo de 1,05 m cobria a fileira inteira de
   * tras: as fileiras se fundiam numa parede de pilulas. Em 0,78 cada fila
   * ainda tapa parte da seguinte, que e' o que arquibancada faz, sem virar
   * massa.
   */
  torcida: {
    passo: 0.58,
    densidade: 0.74,
    altura: 0.78,

    /**
     * O balanco de quem esta' so' assistindo, em metros.
     *
     * Dezoito milimetros num corpo de 78 cm e' quase nada, e e' de proposito:
     * o que mata uma torcida parada nao e' falta de movimento, e' ser IGUAL em
     * todo quadro. Cada pessoa tem fase propria, entao o que se ve' de longe e'
     * um formigamento — nao mil pessoas fazendo a mesma ginastica.
     */
    balanco: 0.018,

    /** Quanto sobe do banco ao comemorar. Aqui o movimento tem que aparecer. */
    pulo: 0.17,

    /** Quanto dura a festa de um ponto, em segundos. */
    festa: 2.4,
  },
} as const;

export const MERGULHO = {
  /** Velocidade do arranco, em m/s. */
  impulso: 7.5,
  /** Quanto o corpo sobe ao sair. */
  impulsoVertical: 1.85,

  /**
   * Gravidade do mergulho: menos da metade da do pulo.
   *
   * Com a gravidade do pulo, um voo de 0,42 s pediria subir 40 cm, e o
   * "peixinho" sairia parecendo um pulinho. Baixando a gravidade, o mesmo tempo
   * de voo cabe em 19 cm de altura — rasante e longo, que e' o gesto. Voo de
   * 2*1,85/8,8 = 0,42 s, e uns 3 m de chao.
   */
  gravidade: GRAVITY * 2 * 0.45,

  /** Metros a mais de alcance com o corpo estendido. */
  alcanceExtra: 1.1,
  /** E quanto abaixo dos pes, pra bola rasteira que so' o mergulho pega. */
  alcanceBaixoExtra: 0.45,
  /**
   * Quanto a defesa melhora deitado.
   *
   * O corpo inteiro amortece, e sem isto o mergulho seria inutil justamente
   * contra o que ele existe pra salvar: cortada, onde o custo de velocidade
   * sozinho ja' derruba a qualidade a zero.
   */
  defesaExtra: 0.3,

  /**
   * No voo, o corpo ainda chega mais perto da bola: o toque espera ate' esta
   * qualidade, ou ate' a bola descer a `ultimaChance` metros da areia. Sem isto
   * ele saia no primeiro quadro do alcance esticado, a 2,4 m, onde todo contato
   * queima — e o peixinho salvava a bola so' pra estragar a jogada.
   */
  qualidadeParaBater: 0.55,
  ultimaChance: 0.32,

  /** Segundos caido antes de voltar a correr. E' o preco. */
  levantar: 0.85,
  /** Desaceleracao no ar: quase nenhuma, o corpo esta' voando. */
  arrastoNoAr: 2,
  /** Desaceleracao deslizando: a areia freia. */
  arrastoNoChao: 26,

  /** Quanto o corpo deita, em radianos. 1,35 e' quase no chao. */
  inclinacao: 1.35,
  /** Quao rapido ele deita e levanta (usado com damp). */
  velocidadeDaInclinacao: 16,
} as const;

export const HIT = {
  /** Distancia horizontal maxima entre atleta e bola pra tocar. */
  reachRadius: 1.3,
  /** Altura maxima alcancavel, a partir dos pes. */
  verticalReach: 2.7,
  /** Onde a mao esta' com o braco esticado pra cima: e' ate' aqui que a bola desce na cortada. */
  maoNoAlto: 2.3,
  /** Quanto abaixo dos pes ainda conta como alcance (bola rasteira). */
  lowReach: 0.35,
  /** Intervalo minimo entre dois toques do mesmo atleta. */
  cooldown: 0.3,

  /** Bola ate' esta altura (a partir dos pes) vira manchete. */
  bumpMaxHeight: 1.15,
  /** Altura minima pra cortar, com o atleta no ar. */
  spikeMinHeight: 1.75,

  /** Apice do arco, em metros de MUNDO. */
  bumpApex: 5.5,
  setApex: 6.0,

  /**
   * Apice do saque, da carga zero a' carga cheia.
   *
   * O saque ignorava a forca: apice fixo em 6,5 e pronto. Segurar o botao nao
   * mudava nada, e a unica decisao do saque era a mira.
   *
   * O que a carga PODE mudar aqui e' a ALTURA do arco, nao a velocidade
   * direto — quem manda e' a geometria. De 1,35 m de contato, cruzando a rede
   * a 8,8 m de distancia, um arco mais raso que 2,8 m de apice bate na fita: o
   * solver so' o levantaria de volta, e a carga nao existiria na pratica.
   *
   * Na faixa que cabe, a diferenca e' grande mesmo assim:
   *
   *   apice 8.0   voo de 2,10 s    7,0 m/s   balao, tempo de sobra pro outro
   *   apice 6.5   voo de 1,87 s    7,9 m/s   o saque de antes
   *   apice 3.0   voo de 1,17 s   12,6 m/s   quase metade do tempo de reacao
   *
   * A IA saca com a forca da dificuldade, e "normal" em 0,3 cai exatamente em
   * 6,5 — o saque que ela ja' tinha. O jogador ganhou a alavanca, ela nao.
   */
  serveApexFraco: 8.0,
  serveApexForte: 3.0,

  /** Folga minima acima da fita da rede ao atacar o outro lado. */
  netClearance: 0.35,
  /**
   * Quantas vezes tentar levantar o arco quando ele bate na rede.
   *
   * E' o que impede o jogador de enterrar a bola na propria rede toda jogada:
   * o solver sobe o apice (ou alonga o tempo, na cortada) ate' passar.
   */
  netAttempts: 8,
  /** Quanto o apice sobe a cada tentativa. */
  apexStep: 0.7,
  /** Quanto o tempo de voo da cortada cresce a cada tentativa. */
  timeStep: 0.07,
} as const;

/**
 * Ataque com carga.
 *
 * O problema que isto resolve: forcar o ataque so' mudava o ALVO. A acao
 * continuava saindo do contexto, e com o atleta no chao isso da' "levantamento"
 * — o solver de APICE, um arco de 6 metros. Mirado no campo adversario e' um
 * balao lento, nao um ataque; parecia toque normal porque era toque normal.
 *
 * Agora o ataque forcado usa o solver de TEMPO (o mesmo da cortada) e a
 * velocidade sai da carga. Segurar o botao carrega; soltar bate.
 *
 * O arco mais rasteiro se auto-limita: bola baixa e rapida bate na rede, e o
 * laco de folga alonga o tempo ate' passar. Ou seja, nao da' pra cravar uma
 * bola rasante do fundo da quadra — a fisica cobra, nao uma regra.
 */
export const ATAQUE = {
  /** Segundos segurando ate' o TOPO da barra. */
  tempoDeCarga: 0.6,

  /**
   * A barra de forca e' um QTE, e nao um acumulador.
   *
   * Como acumulador ela nao decidia nada: enchia em 0,6 s e SATURAVA. Segurar
   * mais nao mudava uma linha, e como ataque de pe' e' travado pela geometria
   * da rede (ver `folgaDaRede`), a barra parecia enfeite mesmo quando nao era.
   *
   * Agora ela varre, tem uma ZONA e passa dela:
   *
   *   antes da zona   forca proporcional, e um erro de mira que cresce quanto
   *                   mais apressada foi a batida
   *   na zona         forca cheia e mira limpa. E' o ponto.
   *   depois          passou: a forca despenca e a bola sai torta — quanto mais
   *                   passou, mais torta
   *
   * `zonaIdeal` e' onde a zona comeca, em fracao de `tempoDeCarga`; a zona vai
   * dali ate' o topo. Com 0,7 e 0,6 s isso da' uma janela de 180 ms, que e' a
   * faixa em que QTE costuma viver.
   */
  zonaIdeal: 0.7,

  /**
   * Ate' onde a barra vai antes do golpe sair SOZINHO.
   *
   * Segurar pra sempre nao pode ser estrategia: sem um teto, quem passou da
   * zona ficaria segurando o botao esperando a proxima bola. Em 1,25 sobra um
   * quinto da barra depois do topo — o bastante pra ver que passou, pouco pra
   * dar tempo de consertar.
   */
  cargaMaxima: 1.25,

  /** Quanto da forca sobra no maximo do excesso. */
  perdaAoPassar: 0.45,
  /** Metros de erro de mira no maximo do excesso. */
  erroAoPassar: 3.4,
  /** Metros de erro de mira numa batida sem carga nenhuma. */
  erroApressado: 1.3,

  /**
   * Espalhamento que TODA batida carrega, mesmo a perfeita.
   *
   * Sem ele, tempo perfeito e contato perfeito punham a bola no centimetro
   * mirado, sempre — e mirar em cima da linha virava tiro certo em vez de
   * aposta. Ninguem acerta o mesmo centimetro duas vezes.
   *
   * 35 cm e' pequeno o bastante pra nao atrapalhar quem mira no meio da quadra,
   * e grande o bastante pra que a linha seja cara-ou-coroa. E' o que transforma
   * "onde eu miro" numa decisao em vez de uma formalidade.
   *
   * Vale so' pra ATAQUE e SAQUE. Passe e levantamento miram no proprio campo,
   * e tremer ali so' estragaria a armacao — que ja' e' cobrada pela qualidade
   * do contato.
   */
  espalhamentoDaBatida: 0.35,

  /**
   * Carga minima pra o toque virar ATAQUE em vez de passe.
   *
   * E' o que separa os dois usos do mesmo botao: um toque rapido arma a jogada
   * no proprio campo, segurar manda por cima da rede. Abaixo de 0.25 um clique
   * apressado viraria ataque sem querer; acima, um ataque de verdade exigiria
   * tempo demais pra sair.
   */
  cargaMinimaParaAtacar: 0.25,

  /** Velocidade horizontal do ataque com os pes no chao, da carga zero a' cheia. */
  dePeMin: 10,
  dePeMax: 18,

  /** No ar e em cima da bola: a cortada de verdade. */
  noArMin: 14,
  noArMax: 24,

  /**
   * Folga sobre a fita exigida de um ATAQUE. Menor que a dos outros toques.
   *
   * A folga de 0,35 m do passe engolia a carga inteira: com a bola a 2,5 m e a
   * rede a 2,24, NENHUMA velocidade cruza a fita 35 cm acima dela — o laco
   * alonga o tempo ate' virar balao, e toda carga converge pro mesmo lance.
   *
   * Com 0,15 a conta muda de lugar: de pe' continua travado em ~10 m/s (que e'
   * correto — nao se crava uma bola com os pes no chao), mas PULANDO a faixa
   * inteira passa, de 14 a 24. Altura vira forca, que e' como volei funciona.
   *
   * O preco e' do jogador: bola mais rasteira erra a fita com mais facilidade,
   * e rede e' ponto do adversario. E' a aposta que a carga oferece.
   */
  folgaDaRede: 0.15,
} as const;

export const PLAYER = {
  /** Profundidade do ataque quando o mouse ainda nao resolveu um ponto valido. */
  defaultAttackDepth: 0.65,
  /**
   * Janela em que um clique adiantado ainda e' aproveitado.
   *
   * Irmao do jumpBuffer do rpk.fps, e pelo mesmo motivo: sem ele o clique dado
   * um quadro antes da bola chegar se perde, e o jogo parece que travou.
   */
  hitBuffer: 0.18,
  /** Profundidade da armacao no proprio campo (manchete e levantamento). */
  bumpSetupDepth: 0.30,
  setSetupDepth: 0.16,
} as const;

/**
 * AS JOGADAS: largada, bloqueio, saque viagem e a SUPER cortada.
 *
 * Nenhuma tem tecla propria. As quatro saem de coisas que o jogador ja' faz —
 * pular, levantar, sacar, soltar no ponto — no lugar e na hora em que um
 * jogador de volei faria. E uma responde a' outra: a pancada fura a defesa, o
 * bloqueio devolve a pancada, a largada passa por cima do bloqueio, e quem
 * espera a largada na frente abre o fundo pra pancada.
 */
export const LARGADA = {
  /** So' ate' esta distancia da rede (m). Do fundo, levantar no ar continua levantando. */
  alcance: 4.5,
  /** Onde ela cai do outro lado, em metros da rede. O lado e' o da mira. */
  perto: 1.3,
  longe: 3.2,
  /**
   * O voo pedido, em multiplos da queda livre do ponto de contato.
   *
   * Em 1 a bola sai reta e despenca; um fio acima ela ainda da' um beijo pra
   * cima, e le' como toque e nao como tapa. De 3 m de altura da' 0,71 s: no
   * meio da quadra o outro chega; no canto, a 4 m dele, so' de peixinho.
   */
  voo: 1.06,
  /** Folga sobre a fita (m): maior que a da pancada, porque a bola e' lenta. */
  folga: 0.2,
} as const;

export const BLOQUEIO = {
  /** Ate' que distancia da rede (m) o corpo ainda poe as maos do outro lado. */
  distancia: 1.05,
  /** Onde ficam as maos: do lado de quem ATACA, a estes metros do plano da rede. */
  plano: 0.16,
  /**
   * Quanto as maos alcancam acima dos pes (m): o braco esticado de quem tem
   * 1,86. Com o pulo de 0,85 chega a 3,25, e uma cortada cruza a rede entre 2,4
   * e 3: pular na hora cobre quase todas, e o que decide e' estar NA FRENTE.
   */
  alcance: 2.4,
  /** Quanto cobrem pra cada lado do corpo (m), e ate' onde o bloqueio e' LIMPO. */
  largura: 0.8,
  limpo: 0.42,
  /** Pegou a menos disto da ponta dos dedos (m): espirra, mesmo de frente. */
  dedos: 0.12,
  /** Mais devagar que isto (m/s, contra a rede) a bola passa: e' por aqui que a largada vence. */
  velocidadeMinima: 8,
  /** Limpo: a bola volta pro chao de quem atacou. Fracao da velocidade, minimo e queda (m/s). */
  volta: 0.5,
  voltaMinima: 5,
  queda: 5,
  /**
   * Espirrou: ela morre pra cima, no campo de quem bloqueou (m/s). Sobe a 4,5 m
   * e cai a 2,7 da rede em 1,2 s — da' tempo de pousar e ir buscar.
   */
  sobe: 6.2,
  entra: 2.2,
} as const;

export const VIAGEM = {
  /** Altura dos pes (m) a partir da qual o saque pulado e' viagem, e nao um saque com pulinho. */
  alturaMinima: 0.3,
  /**
   * Onde a bola esta' no alto do salto, no espaco do corpo (m). Ela sobe da
   * palma ate' aqui e volta, junto com o corpo: solta no alto, sai de 3 m.
   */
  lado: -0.2,
  acima: 2.15,
  frente: 0.3,
  /**
   * O preco: o erro da barra vale mais, e a batida espalha mais (m). O voo cai
   * de 1,17 s pra uns 0,85 — sem risco seria o unico saque do jogo.
   */
  erro: 1.5,
  espalhamento: 0.35,
  /**
   * Quantos passos de `HIT.timeStep` o solver pode alongar o voo ate' passar da
   * fita. De 8,5 m da rede, uma mira curta pede bem mais que os 8 da cortada, e
   * com 8 o saque curto morria na rede sem o jogador saber por que.
   */
  passos: 14,
} as const;

/**
 * A SUPER cortada: enche jogando bem, e sai sozinha na proxima cortada solta
 * DENTRO da zona. Cheia, ela espera; soltou fora da zona, foi so' uma cortada.
 */
export const SUPER = {
  /** Velocidade pedida (m/s). A cortada normal para em 24. */
  velocidade: 30,
  /**
   * Acima disto (m/s) a bola queima quase toda mao: custa ate' `custo` de
   * qualidade a mais na velocidade cheia. Nenhum outro golpe chega aqui.
   */
  quente: 25,
  custo: 0.3,
  /**
   * O que enche o medidor. Um rally bem jogado (passe e levantamento limpos,
   * cortada no ponto, e o ponto) da' uns 0,22: sao quatro ou cinco por SUPER,
   * tres ou quatro num set de 15. No dobro disto ela saia a cada dois pontos e
   * deixava de ser um acontecimento.
   */
  ganho: { limpo: 0.03, naZona: 0.09, defesa: 0.08, bloqueio: 0.16, ponto: 0.07, pontoPerdido: 0.04 },
  /** Bola chegando mais rapido que isto (m/s) e que voce segurou: conta como defesa. */
  defesa: 14,
} as const;

/**
 * A qualidade do toque.
 *
 * Ate' aqui, tocar na bola era binario: se ela estava dentro do volume de
 * alcance, o toque saia PERFEITO — mira exata, forca cheia — estivesse a bola
 * colada no peito ou na ponta do braco, viesse ela boiando ou a 24 m/s. Era a
 * razao de o jogo nao ter dificuldade nenhuma: nao havia o que fazer melhor
 * alem de chegar embaixo da bola.
 *
 * A ideia vem do Volleyball Unbound, cujo miolo e' exatamente isto — acertar o
 * tempo do contato, com bola alta ou rapida sendo mais dificil de acertar. Aqui
 * o tempo vira GEOMETRIA, que e' o que este jogo ja' sabe medir: o quanto o
 * contato foi centrado, e o quanto a bola vinha rapido.
 *
 * Vale pro humano e pra IA, pela mesma funcao e com os mesmos numeros.
 */
export const TOQUE = {
  /**
   * Fracao do alcance em que o contato ainda e' limpo.
   *
   * Comecou em 0,45 e foi medido: a bola fica ao alcance por 0,18 s no total, e
   * dentro de 45% do raio sobravam 0,05 s — TRES QUADROS. Isso nao e'
   * habilidade, e' sorteio, e 14% das bolas nao tinham quadro limpo nenhum.
   *
   * Com 0,7 (91 cm dos 1,3 m) a ponta do braco continua custando caro e o resto
   * do alcance e' jogavel. A dificuldade que sobra e' a que se pediu e a que se
   * treina: estar no lugar certo, e a velocidade da bola que vem.
   */
  zonaLimpa: 0.7,

  /**
   * De que velocidade em diante a bola comeca a ser dificil, e onde e' o pior.
   *
   * Um passe ou levantamento chega a 7-9 m/s: nao cobra nada. Uma cortada chega
   * a 17-24. E' o que finalmente da' sentido a atacar forte — antes, uma bola a
   * 24 m/s era defendida com a mesma limpeza de um balao.
   */
  velocidadeFacil: 9,
  velocidadeDificil: 22,
  /** Quanto de qualidade a bola mais dificil do jogo custa, no contato perfeito. */
  pesoDaVelocidade: 0.55,

  /** Erro de mira, em metros, que um toque de qualidade ZERO carrega. */
  erroMaximo: 2.6,

  /**
   * Quanto da forca do ataque sobrevive a um contato ruim.
   *
   * Contato zero sai com 55% da velocidade. Nao e' castigo arbitrario: bola na
   * ponta do braco nao se crava, e e' o que separa o ataque armado do ataque
   * apressado.
   */
  forcaMinima: 0.55,

  /** Daqui pra cima o contato e' LIMPO: o HUD diz PERFEITO, e ele enche a SUPER. */
  perfeito: 0.7,
  /** Daqui pra baixo ele foi NA PONTA do braco. So' o HUD le'. */
  naPonta: 0.4,
  /**
   * Abaixo disto o toque QUEIMA: a bola sobe fraca e pra qualquer lado.
   *
   * Nao e' perder o ponto na hora — da' pra correr atras e salvar. E' perder a
   * JOGADA, que e' o que acontece de verdade quando se pega mal na bola.
   */
  qualidadeMinima: 0.12,
  /** Altura e espalhamento da bola queimada. */
  apiceDoQueimado: 3.2,
  espalhamentoDoQueimado: 3.0,
} as const;

/**
 * DUPLAS: dois de cada lado, que e' como se joga na praia (`match/dupla.ts`).
 *
 * Tudo em metros do campo de quem joga: `x` e' de lado, `rede` e' a distancia
 * ate' a rede (0 nela, 8 na linha de fundo).
 */
export const DUPLA = {
  /** Esperando o saque ou o ataque: a quadra dividida ao meio, um de cada lado. */
  base: { x: 2, rede: 5.3 },
  /** Quem nao saca espera aqui, perto da rede: e' de onde se sobe pro bloqueio. */
  frente: { x: 1.4, rede: 2.3 },
  /** Com um na rede, o outro cuida do fundo sozinho, na diagonal da bola. */
  fundo: { diagonal: 0.4, rede: 5.8 },
  /** Mais perto da rede que isto, o corpo conta como "la' na frente". */
  naRede: 3,
  /**
   * A defesa de duas CPUs entorta pra um lado, sorteado a cada bola que sai do campo
   * delas (com esta `chance`), estes metros. Sempre no mesmo lugar, a resposta certa
   * era sempre a mesma: o meio do fundo, com os dois atras, e a diagonal, com um na
   * rede. Torta, o buraco muda de lugar, e vale olhar antes de bater (ou ouvir quem
   * levantou).
   */
  torta: { chance: 0.65, osDois: 1.6, sozinho: 1.5 },

  /**
   * De quem e' a bola: de quem chega antes. Tres vantagens, em segundos de
   * corrida (0,1 s sao uns 65 cm):
   * - `quemJoga`: na duvida ela e' sua. Quem passa e' quem corta, e o jogo e' seu;
   * - `troca`: quanto o outro tem que chegar ANTES pra tomar uma bola que ja' tem
   *   dono. Sem isso ela trocava de mao a cada passo de voces dois;
   * - `caido`: o preco de estar no chao ou no ar.
   * Faltando `decidida` segundos pra cair, ela nao muda mais de dono — so' se quem
   * ia nao chega e o outro chega.
   */
  dono: { quemJoga: 0.12, troca: 0.22, caido: 0.7, decidida: 0.5 },
  /**
   * "Minha!" leva um instante pra ser dito: segundos que a CPU soma a' reacao dela
   * na bola que vem do outro lado. `chamar` e' em toda bola; `noMeio` e' o que a
   * bola exatamente entre os dois custa a mais, e some quando um deles chega
   * `folga` segundos antes do outro. E' o que faz do meio um bom lugar pra atacar.
   */
  hesita: { chamar: 0.08, noMeio: 0.12, folga: 0.3 },

  /**
   * O passe vai pro meio, perto da rede, um pouco puxado pra quem passou e pra
   * quem vai levantar. Puxado demais pro corpo deles, passe e levantamento se
   * empilhavam na lateral, e quem cortava ficava espremido contra a antena.
   */
  passe: { rede: 2, doPassador: 0.25, doLevantador: 0.2, limite: 1.5, espera: 0.2 },
  /**
   * O levantamento: na faixa de quem vai cortar, a um passo da rede, e nunca em
   * cima de quem levantou (`afasta`): dois corpos no mesmo lugar e nenhum corta.
   */
  levantamento: { rede: 1.15, afasta: 1.5, limite: 3.1 },
  /** Onde quem vai cortar espera a bola subir: longe o bastante pra ter passada. */
  passada: { rede: 3.7, limite: 2.9 },
  /** Atras de quem corta, pro bloqueio que volta. */
  cobertura: { rede: 3.6, meio: 0.45 },

  /**
   * Apices do passe e do levantamento (m). Mais baixos que os do um contra um
   * (`HIT`): quem vai na bola ja' esta' perto dela, e a bola nao sai do quadro.
   */
  apiceDoPasse: 4.3,
  apiceDoLevantamento: 4.7,
  /** O erro de mira da CPU ao armar, em fracao do de ataque: o alvo esta' do lado. */
  erroAoArmar: 0.45,

  /**
   * Devolver de primeira, em dupla, e' jogar fora um parceiro: a chance de NAO
   * armar (`chanceDeArmar`) cai a esta fracao. O FACIL ainda devolve um quarto das
   * bolas; o DIFICIL, quase nenhuma.
   */
  devolveDePrimeira: 0.35,
  /** Chance de atacar de segunda, no lugar de levantar, com a bola colada na rede. */
  ataqueDeSegunda: 0.1,
  /**
   * O bloqueio da CPU em dupla: a chance dela vezes `vezes`, mais `mais`, ate' o
   * teto. Com alguem cuidando do fundo subir na rede custa menos que sozinho.
   */
  bloqueio: { vezes: 1.4, mais: 0.1, teto: 0.85 },
  /**
   * Com dois defendendo, mira sorteada cai quase sempre no colo de alguem. A CPU
   * sorteia ate' este tanto de alvos e fica com o mais longe dos dois: quantos,
   * depende da LEITURA dela.
   */
  olhadas: 4,
  /** Quem passa pela frente das maos do bloqueio perde isto (m) na escolha do alvo. */
  contraOBloqueio: 2.5,
  /**
   * O que quem levantou grita pra quem corta: onde cada chamada cai (`x` positivo e' o
   * lado de quem corta, `rede` em metros da rede), e quanto ela perde na conta do mais
   * vazio.
   *
   * Medido em 9.800 ataques com o alvo sorteado, contra NORMAL e DIFICIL. Com alguem na
   * rede, a paralela morre no bloqueio (80%) e o fundo nunca pontua: sobram a diagonal
   * e a largada curta, que empatam. Sem ninguem na rede e' o contrario: a largada todo
   * mundo busca, e o meio do fundo pontua ja' a 2 m do defensor (75 a 95%), onde as
   * pontas pedem 3.
   */
  chamada: {
    PARALELA: { x: 3.1, rede: 5.8, desconto: 0, comBloqueio: false },
    DIAGONAL: { x: -3.1, rede: 4.6, desconto: 0, comBloqueio: null },
    FUNDO: { x: 0, rede: 7, desconto: -0.7, comBloqueio: false },
    LARGA: { x: -3.2, rede: 1.4, desconto: 2.3, comBloqueio: true },
  },
  /**
   * Quanto antes de a bola chegar na areia ele grita, em segundos: quase um segundo
   * antes do golpe. Mais cedo a defesa ainda esta' andando; mais tarde nao da' pra
   * virar a mira.
   */
  chamarFaltando: 1.25,
  /**
   * Os dois parceiros nao se atravessam: mais perto que isto (m), quem nao vai na
   * bola e' empurrado (m/s² por metro). A 45 cm da' 52, mais que os 45 que as pernas
   * dele fazem contra.
   */
  espaco: 0.85,
  empurraoDoEspaco: 130,
} as const;

/**
 * A HORA do toque de quem esta' com os pes no chao (`horaDoToque`, em `core/contato.ts`).
 *
 * O alcance diz onde DA' pra tocar; isto diz onde e' BOM, que e' onde o corpo tem
 * mao: na testa, no alto do braco, ou na plataforma. Alturas em metros dos pes.
 */
export const CONTATO = {
  /** O levantamento: a bola logo acima da testa, com o cotovelo ainda dobrado. */
  levantar: [1.75, 2.1],
  /** Batendo de pe': no alto do braco esticado. Mais baixo que isso, a fita come o golpe. */
  atacar: [2.05, 2.4],
  /** A manchete: entre a coxa e a cintura de quem dobrou o joelho. */
  manchete: [0.7, 1],
  /**
   * O que custa, em qualidade, cada metro fora dessas faixas e cada metro longe do
   * corpo. So' escolhem o instante: a qualidade cobrada no toque continua a do `TOQUE`.
   */
  foraDaMao: 0.5,
  longe: 0.12,
  /** Quanto a bola mansa prefere a mao na testa a' manchete: sem isto quase ninguem levantava de toque. */
  mansaPorCima: 0.16,
  /** Segundos depois de a bola entrar no alcance em que o melhor contato pode estar. */
  espera: 0.35,
} as const;

/**
 * O corpo se preparando antes do toque (`Athlete.lerOPreparo`). Em segundos ate' ele.
 * So' desenho: nada aqui muda quando nem como a bola sai.
 */
export const PREPARO = {
  /** A plataforma, as maos na testa ou o braco armado. Antes disso ele ainda esta' correndo. */
  antes: 0.3,
  /** O braco do saque da CPU vai pra tras. */
  saque: 0.45,
  /** A ultima passada de quem vai pular pra cortar. */
  passada: 0.26,
  /** Mais perto da rede que isto (m), quem espera poe as maos no alto. */
  naRede: 2.8,
} as const;

/**
 * As maos indo ate' a bola no toque (`players/maosNaBola.ts`). So' desenho.
 */
export const MAOS = {
  /**
   * Segundos antes do toque em que os bracos comecam a ir, e antes deles o corpo, que pesa
   * mais. Quem bate vai de uma vez: e' uma pancada.
   */
  antes: 0.16,
  antesDeBater: 0.07,
  corpoAntes: 0.3,
  /** Depois dele: quanto a mao fica onde a bola estava, e quanto leva pra voltar ao gesto. */
  segura: 0.05,
  volta: 0.16,
  /**
   * Ate' onde o corpo vai atras dela, com os pes no lugar: o tronco tomba (rad), o quadril
   * anda e agacha (m). Mais que isto e' um passo, e quem anda e' o `Motor`.
   */
  tomba: 0.95,
  tombaNoAr: 0.2,
  vai: 0.34,
  agacha: 0.46,
  /** Pra cima: na ponta do pe'. No ar, pra cima e pra baixo. */
  naPontaDoPe: 0.08,
  noAr: 0.18,
  /** O corpo chega em ~0,1 s. Mais rapido que isso ele salta de lugar. */
  rapidez: 28,
  /**
   * O tanto a mais (m) que o salto APARECE, no alto. A bola se corta a 2,25 m dos pes
   * (`HIT.maoNoAlto`) e a mao deste modelo chega a 1,95: quem sobe mais alcanca, e
   * esticar o braco daria um boneco de borracha. O `Motor` nao sabe de nada disso.
   */
  saltoDeAtaque: 0.34,
  salto: 0.1,
} as const;

/**
 * O anel que fecha em volta da bola: a leitura do QUANDO (ver `core/contato.ts`).
 */
export const ANEL = {
  /**
   * Segundos antes do toque em que o anel surge.
   *
   * A bola fica no alcance por 0,18 s, menos que o tempo de reacao de qualquer
   * pessoa. Surgindo antes, sobra tempo de ver o anel, sentir o ritmo dele e clicar
   * na hora — e nao e' tanto que vire uma bola com anel o jogo inteiro.
   */
  antecedencia: 0.62,
  /** Segundos antes do toque em que ele ja' esta' fechado: o clique no dourado sai na hora. */
  agora: 0.05,
  /** Quao aberto ele esta' quando a bola chega na ponta do braco. */
  naBorda: 0.34,
  /** Raio do anel, em raios da bola: fechado (abraca a bola) e recem-surgido. */
  raioFechado: 1.55,
  raioAberto: 5.2,
  /** Espessura do traco, em pixels de tela: nao engorda com a bola perto. */
  traco: 3.2,
  /** Fechado, ele engrossa: e' o sinal de AGORA. */
  tracoFechado: 5,
} as const;

/**
 * O aro no chao que diz qual dos dois e' voce, em dupla. Em metros.
 *
 * Por fora dos pes, que na posicao de espera abrem 45 cm: por baixo do sapato ele
 * sumia metade do tempo. O fio branco e' o que segura o azul na quadra azul.
 */
export const MARCA_DE_VOCE = { raio: 0.5, traco: 0.1, fio: 0.035 } as const;

export const PASSEIO = {
  /**
   * A que distancia da area de jogo da' pra entrar numa quadra.
   *
   * Medido a partir da borda da zona livre, nao do centro: quem chega pela
   * lateral esta' tao perto de entrar quanto quem chega pelo fundo. Quatro
   * metros e' perto o bastante pra ser claro de qual quadra se fala, e longe o
   * bastante pra nao exigir pontaria.
   */
  alcanceDeEntrada: 4,
} as const;

/**
 * Dificuldade da IA. Tudo que separa facil de dificil sao estes numeros.
 * "normal" e' exatamente o comportamento do prototipo em Unity.
 */
export interface AiSkill {
  /** Atraso entre o adversario bater e a IA reagir. */
  reactionDelay: number;
  /**
   * Forca do ataque, de 0 a 1, na mesma escala da carga do jogador.
   *
   * A IA nao carrega — ela bate sempre com a mesma forca. "normal" em 0,3 da'
   * 17 m/s na cortada, que e' exatamente a velocidade que ela tinha antes de
   * existir carga: o jogador ganhou uma alavanca, o adversario nao mudou.
   */
  attackForce: number;
  /**
   * Forca do saque, de 0 a 1: e' a carga que a IA nao segura.
   *
   * Nos tres presets e' igual a `attackForce` — a IA sempre sacou com a forca
   * do ataque, e separar os dois nao mudou nada nela. Separado existe pro
   * atributo SAQUE dos personagens: o sacador de viagem que nao sabe cortar e o
   * atacante que saca de balao sao dois adversarios diferentes.
   */
  forcaDoSaque: number;
  /** Erro de posicionamento ao perseguir a bola, em metros. */
  positionError: number;
  /** Erro de mira ao devolver, em metros no chao. */
  aimError: number;
  /** Chance de tentar cortar quando a bola vem alta perto da rede. */
  spikeChance: number;
  /**
   * Quanto a dificuldade da bola que chega e' descontada, de 0 a 1.
   *
   * E' o atributo de DEFESA: quem defende bem sente menos a cortada.
   *
   * O teto e' baixo de proposito, e foi medido. Com 0,6 no `dificil` a cortada
   * de 24 m/s custava so' 0,22 de qualidade: dois bots assim defendiam tudo e
   * o rally medio voltou pra 58 segundos, com 283 cortadas e nove pontos em dez
   * minutos — a quadra congelada de novo, so' que por outro caminho. Em 0,4 a
   * cortada ainda machuca quem a recebe, que e' o ponto de existir cortada.
   */
  defesa: number;
  /**
   * Chance de ARMAR no primeiro toque em vez de devolver de primeira.
   *
   * E' o que separa um jogo de volei de uma partida de frescobol. Sem isto a
   * IA devolve toda bola de primeira, num balao alto que o outro lado sempre
   * alcanca — dois bots assim rebatem pra sempre e o placar nunca sai do zero.
   * Armando, o primeiro toque fica em casa, perto da rede, e o segundo e' um
   * ataque de verdade: rapido, baixo, dificil de defender. E' dai' que vem o
   * ponto.
   */
  chanceDeArmar: number;
  /** Tempo parado antes de sacar. */
  serveDelay: number;
  /**
   * Quantos metros FORA das linhas a bola precisa cair pra ela deixar passar.
   *
   * A IA salvava tudo. Corria atras de bola que ia morrer um metro depois da
   * linha de fundo, devolvia, e dava de presente um ponto que ja' era dela —
   * porque `preverPouso` diz ONDE a bola cai e ninguem perguntava se aquilo era
   * dentro.
   *
   * Julgar bola fora e' das coisas mais dificeis do volei, entao isto e' um
   * atributo e nao uma regra: o `facil` so' larga o que e' escandalosamente
   * fora, o `dificil` chama a linha de perto. Errar pro lado errado custa o
   * ponto — que e' o risco de quem deixa passar na quadra de verdade.
   */
  margemDeFora: number;
  /** Chance de largar em vez de cravar, com a bola em cima da rede. Ver `LARGADA`. */
  chanceDeLargada: number;
  /** Chance de ir pra rede bloquear. Um sorteio por posse do outro lado. */
  chanceDeBloquear: number;
  /** Chance de sacar pulando. Ver `VIAGEM`. */
  chanceDeViagem: number;
  /** Chance de se jogar na bola que correndo nao da'. Um sorteio por bola lida. */
  chanceDeMergulhar: number;
  /** Em dupla, quanto ela procura o buraco na defesa antes de bater, de 0 a 1. Ver `DUPLA.olhadas`. */
  visao: number;
}

export const AI_SKILL: Record<'facil' | 'normal' | 'dificil', AiSkill> = {
  facil: { reactionDelay: 0.34, positionError: 1.15, aimError: 2.0, spikeChance: 0.2, serveDelay: 1.1, attackForce: 0.15, forcaDoSaque: 0.15, chanceDeArmar: 0.35, defesa: 0, margemDeFora: 0.85,
    chanceDeLargada: 0.06, chanceDeBloquear: 0, chanceDeViagem: 0, chanceDeMergulhar: 0.1, visao: 0 },
  normal: { reactionDelay: 0.18, positionError: 0.55, aimError: 1.1, spikeChance: 0.45, serveDelay: 0.8, attackForce: 0.3, forcaDoSaque: 0.3, chanceDeArmar: 0.7, defesa: 0.2, margemDeFora: 0.4,
    chanceDeLargada: 0.1, chanceDeBloquear: 0.2, chanceDeViagem: 0.15, chanceDeMergulhar: 0.3, visao: 0.35 },
  dificil: { reactionDelay: 0.08, positionError: 0.22, aimError: 0.5, spikeChance: 0.7, serveDelay: 0.55, attackForce: 0.55, forcaDoSaque: 0.55, chanceDeArmar: 0.9, defesa: 0.4, margemDeFora: 0.15,
    chanceDeLargada: 0.12, chanceDeBloquear: 0.45, chanceDeViagem: 0.5, chanceDeMergulhar: 0.6, visao: 1 },
};

/**
 * Os ATRIBUTOS dos personagens: notas de 1 a 10, e o que elas mexem no corpo.
 *
 * Cada nota vira numero de jogo por tres ancoras — o valor na nota 1, na 5 e
 * na 10 — e interpolacao reta entre elas. Pra tudo que e' cabeca (reflexo,
 * mira, leitura...) as ancoras SAO os presets de cima: 1 e' o `facil`, 5 o
 * `normal`, 10 o `dificil`, campo por campo. Um personagem com 5 em tudo joga
 * exatamente como a CPU no normal, e ha' teste pra isso — e' o que impede um
 * elenco inteiro de sair desafinado sem ninguem notar.
 *
 * O CORPO nao tinha preset, porque ate' aqui todo mundo corria e pulava igual.
 * As ancoras abaixo tem o 5 no valor de sempre (o seu, e o de toda CPU), e os
 * extremos a uns 14% (corrida) e 27% (pulo) pra cada lado:
 *
 * - corrida: 7,4 m/s cobre a meia quadra (8 m) em 1,1 s; 5,6 m/s, em 1,4 s. A
 *   diferenca e' a de chegar ou nao numa largada no canto.
 * - pulo: a cortada da IA precisa da bola a 1,75 m acima dos pes, no ar. Com
 *   0,62 m de pulo o contato fica 23 cm mais baixo que o normal e a rede come
 *   parte da batida; com 1,08, ele bate de cima pra baixo.
 */
export const ATRIBUTO = {
  minimo: 1,
  maximo: 10,
  /** Corrida, em m/s, nas notas 1, 5 e 10. */
  velocidade: [5.6, ATHLETE.moveSpeed, 7.4],
  /** Altura do pulo, em metros, nas notas 1, 5 e 10. */
  pulo: [0.62, ATHLETE.jumpHeight, 1.08],
} as const;

export const AI = {
  /** Distancia ate' o alvo em que a IA para de correr. */
  arriveThreshold: 0.2,
  /**
   * Segundos a mais com a bola na mao quando o ponto pode fechar o set. E' o que
   * qualquer um faz, e e' o tempo das palmas (`SOM.palmas`) apertarem.
   */
  respiroNoPontoDeJogo: 1.6,
  /** Profundidade minima e maxima do ataque no campo adversario. */
  attackDepthMin: 0.35,
  attackDepthMax: 0.9,
  /** Intervalo entre recalculos do alvo de perseguicao. */
  decisionCooldown: 0.08,

  /** Quantos metros atras da bola a CPU se planta pra manchete: e' o braco estendido, com o tronco em cima dele. */
  umBraco: 0.45,

  /**
   * No AR, a qualidade de contato em que ja' se bate, pra IA e pro humano. Com os
   * pes no chao quem escolhe o instante e' `CONTATO`.
   */
  qualidadeParaBater: 0.7,

  /**
   * O bloqueio da CPU: vai pra rede quando a bola do outro vai descer a menos
   * de `perto` metros dela, espera a `daRede` metros, e pula quando ele sai do
   * chao — com uma fracao do tempo de reacao dela, porque o pulo do outro ela
   * esta' olhando.
   */
  bloqueio: { perto: 3.4, daRede: 0.55, reacao: 0.45 },

  /**
   * Quando a CPU larga mais: alguem esta' no ar na rede (o bloqueio nao alcanca a
   * largada), ou nao ha' ninguem mais perto dela que `fundo` metros. A dois a base
   * ja' e' atras, e `fundoDaDupla` e' ela com um passo de folga.
   */
  largada: { contraBloqueio: 3, contraFundo: 1.6, fundo: 5.4, fundoDaDupla: 4.7, teto: 0.8 },

  /**
   * A cortada da CPU: o ponto em que a bola DESCE pela altura da mao dela la' em
   * cima (o pulo mais `mao`, em metros).
   *
   * - fica `atras` dele: bate-se com a bola na frente do corpo;
   * - so' sai correndo na hora de chegar junto (com `folga` segundos): e' a passada
   *   que vira pulo. Chegando cedo ela esperava parada embaixo da bola e subia reta,
   *   como quem alcanca uma prateleira. A menos de `passada` metros nao ha' corrida
   *   pra guardar;
   * - pula com a bola a `antes` do tempo de subir, pra os dois estarem no alto juntos.
   */
  golpe: { mao: 2.2, atras: 0.35, folga: 0.14, passada: 0.9, antes: 0.95 },
  /**
   * Quem so' esta' se posicionando nao corre a toda: solta o passo nos ultimos
   * `perto` metros, ate' esta fracao, e so' sai do lugar se faltar mais que `sai`.
   * Sem o `sai`, seguir a bola de lado virava um passinho por quadro.
   */
  posicionar: { perto: 1.8, minimo: 0.45, sai: 0.5 },

  /**
   * O peixinho da CPU: so' com a bola a caminho do chao ha' menos de `cedo`
   * segundos, e so' se correndo nao da'. Mais cedo que isso o corpo cairia
   * antes da bola; mais tarde que `tarde` ele nem sai do chao.
   */
  mergulho: { cedo: 0.42, tarde: 0.1, folga: 2.1 },

  /** O salto do saque viagem: bate quando passou desta fracao do pulo (1 e' o alto). */
  alturaDaViagem: 0.8,
} as const;

export const MATCH = {
  /** Pontos pra vencer o set. */
  pointsToWin: 15,
  /** Exigir 2 pontos de vantagem. */
  winByTwo: true,
  /** Teto absoluto de pontos. Evita partida infinita no winByTwo. */
  hardCap: 25,
  /** Toques permitidos por lado antes da bola cruzar a rede. */
  maxTouches: 3,
  /**
   * Pausa entre o ponto e o proximo saque, no minimo. Cabem nela a espera da faixa, a
   * faixa inteira (as duas abaixo) e um instante com o rastro do lance sozinho.
   */
  pointBreak: 2.1,
  /** Quanto a mais ela estica por quem ainda vem vindo sacar. Passou disto, ele aparece la'. */
  esperaPeloSacador: 1.8,

  /**
   * Segundos pra sacar depois que a bola vai pra mao.
   *
   * Os mesmos 8 do volei de verdade, onde o arbitro apita e o sacador tem 8
   * segundos pra bater. Aqui nao ha' arbitro nem cerimonia antes do apito, so'
   * a bola indo pra mao — entao os 8 sao 8 inteiros de jogador, e sobra tempo
   * pra armar o saque com calma.
   *
   * A regra existe pelo mesmo motivo que existe no jogo real: sem ela, quem
   * esta' perdendo simplesmente nao saca.
   */
  tempoLimiteDeSaque: 8,
  /**
   * Quanto a faixa do ponto espera pra entrar. O ponto sai no instante em que a
   * bola toca a areia, e a faixa entrando junto tampava justo onde ela caiu.
   */
  esperaDoAviso: 0.4,
  /** Tempo que a faixa leva atravessando a tela. */
  announcement: 1.45,
  /** Pausa de uma quadra de bots entre uma partida e a proxima. */
  descansoEntrePartidas: 6,
} as const;

/**
 * Entre um ponto e o proximo saque (`players/EntrePontos.ts`), em segundos desde o ponto.
 */
export const INTERVALO = {
  /** Reagindo parados: e' o instante em que se ve' de quem foi o ponto. */
  reacao: 0.5,
  /**
   * A volta pro lugar, em fracao da corrida de cada um: de um trote de 2,9 m/s a uma
   * corrida de 5,9. O passo sai do caminho e do tempo que falta, menos esta `folga`.
   */
  passo: { calmo: 0.45, depressa: 0.9 },
  folga: 0.25,
  /**
   * A dupla bate as maos se esta' a menos de `ateOnde` metros: mais que isso, o saque
   * esperaria por eles. Quem levou o ponto faz isso uma vez em cada duas. O braco comeca
   * a subir com os dois a `braco` metros do lugar; as maos se encontram `contato` segundos
   * depois, que e' o tempo de chegar, e em `dura` cada um ja' vai pro seu lado.
   */
  maos: { ateOnde: 5, perdendo: 0.5, desiste: 1.6, passo: 4.8, braco: 0.5, contato: 0.24, dura: 0.44 },
  /**
   * A bola volta num arco: `base` mais o que a distancia pede. A mao de quem saca sobe
   * `maoNoAlto` segundos antes, e a bola termina de assentar nela em `assenta`. Se a
   * rede esta' no caminho, passa longe da fita, por baixo da malha ou por fora do poste.
   */
  arremesso: {
    base: 0.5, porMetro: 0.05, minimo: 0.7, maximo: 1.4, maoNoAlto: 0.45, assenta: 0.12,
    daRede: { fita: 0.4, malha: 0.25, lado: 0.4 },
  },
} as const;

/**
 * O poder de camera lenta.
 *
 * O mundo inteiro desacelera, inclusive a barra de FORCA — e' esse o ponto: a
 * barra e' um QTE de 180 ms, e o poder compra tempo pra acertar a zona e pra
 * ler uma bola que ja' estava em cima. Se ele nao mexesse na barra, seria
 * enfeite.
 *
 * Por isso o gasto e' em segundos de RELOGIO, nao de jogo: a barra cheia da'
 * `duracao` segundos vividos, que a `escala` transforma em
 * duracao*escala segundos de jogo — menos de um segundo. E' pra UM toque
 * decisivo, nao pra um rally inteiro, e a recarga lenta garante que seja uma
 * escolha e nao um modo de jogo.
 */
export const TEMPO = {
  /** A que velocidade o mundo anda com o poder ligado. */
  escala: 0.35,
  /** Segundos de RELOGIO que a barra cheia dura. */
  duracao: 2.5,
  /** Segundos de relogio pra encher do zero. */
  recarga: 9,
  /**
   * Carga minima pra LIGAR. Manter ligado nao pede minimo.
   *
   * Sem esse degrau a barra tremeria no fim: esvazia, desliga, recarrega um
   * fio, liga de novo por um quadro. Com ele, quem gastou tem que esperar
   * chegar a um quinto pra valer a pena de novo.
   */
  minimoParaLigar: 0.2,
} as const;

export const CAMERA = {
  /**
   * Lente. O prototipo usava 62, com a camera a 6 m — perto e aberta.
   *
   * Subir a camera pra 10,5 m (ver abaixo) afastou tudo: com 62 a quadra
   * ocupava 40% da altura do quadro e o resto era areia vazia. Fechar pra 45
   * devolve o enquadramento — a quadra inteira passa a ocupar 55%, e o atleta
   * volta a ter tamanho de leitura. Camera mais alta pede lente mais fechada;
   * as duas mudancas sao a mesma decisao.
   */
  fov: 45,
  /**
   * Daqui pra baixo (largura / altura) a lente abre, pra a quadra nao sair pelos
   * lados (`core/lente.ts`). Em 4:3 as quinas de perto da quadra encostam na borda
   * na camera de ombro: e' o mais estreito que a lente de 45 aguenta.
   */
  aspectoMinimo: 4 / 3,
  /** Numa tela em pe', a placa mais perto que isto (m) some: ver `esconderPlacasPerto`. */
  placaPerto: 4.6,
  near: 0.1,
  far: 400,
  /**
   * Altura e distancia da camera.
   *
   * O prototipo usava 6 m e 9,5 m, e isso NAO funciona aqui. A conta: a linha
   * de visao que raspa o topo da rede (2,24 m) a partir de uma camera a altura
   * h e distancia D toca o chao do outro lado a 2,24*D/(h-2,24) metros da rede.
   * Com 6 e 9,5 isso da' 8,5 m — alem da linha de fundo adversaria, que tem 8.
   * Ou seja: o campo inteiro do adversario ficava escondido atras da rede.
   *
   * Num jogo em que se MIRA com o mouse num ponto do campo adversario, isso e'
   * fatal. Com 10,5 e 13 a conta da' 4,8 m, e sobram 3,2 m de campo adversario
   * visiveis por cima da fita — o resto se ve' pela malha, que e' vazada.
   */
  /**
   * Os DOIS enquadramentos de quem joga, e a roda anda entre eles.
   *
   * `perto` e' a camera de ombro: baixa, colada atras do atleta, com o corpo
   * dele ocupando um pedaco do quadro. E' o enquadramento de jogo de volei que
   * se ve' por ai', e e' o padrao.
   *
   * `longe` e' o enquadramento tatico que este jogo sempre teve — o unico que
   * mostra o campo adversario POR CIMA da fita, e por isso ele nao sumiu: uma
   * roda de mouse traz ele de volta.
   *
   * A conta que separa os dois: a linha de visao que raspa o topo da rede
   * (2,24 m) a partir de uma camera a altura h e distancia D da rede toca o
   * chao do outro lado a 2,24*D/(h-2,24) metros dela. Em `longe`, com a camera
   * ~21 m da rede a 10,5 m de altura, isso da' 5,7 m — sobram 2,3 m de campo
   * adversario visiveis por cima da fita. Em `perto`, a 14 m e 3,2 m de altura,
   * da' 32 m: TODO o campo adversario fica atras da rede, e so' se ve' ele
   * pela malha, que e' vazada. E' o preco do enquadramento, e e' por isso que
   * ele nao e' o unico.
   *
   * `distancia` e' medida da LINHA DE FUNDO: a camera de jogo e' presa a'
   * quadra, nao ao atleta. Nao ha' mais acompanhamento lateral nem puxao pra
   * bola — os dois existiam pra perseguir, e perseguir era o defeito.
   *
   * `mira` e' a que altura do atleta a camera OLHA, e ela e' enquadramento, nao
   * direcao: subir esse ponto inclina a camera pra cima, e o que ela ve' desce
   * na tela. Era 1,2 nos dois, e com ele a quadra ficava alta — 43% da altura
   * do quadro no ombro, 40% na tatica — com um terco de areia vazia embaixo.
   *
   * Os dois valores nao podiam ser o mesmo, e nao por gosto: a conta e' `metros
   * = giro x distancia ate' o ponto mirado`, e essa distancia muda com o
   * enquadramento — o mesmo centimetro de mira vale mais na tatica, que olha de
   * mais longe.
   *
   * Com a camera presa a' quadra esta medida virou ESTAVEL: ela nao depende
   * mais de onde o atleta esta', entao o numero abaixo vale o jogo inteiro e
   * nao so' no instante do saque. O numero tambem nao muda com a largura da
   * janela, porque a lente do three e' VERTICAL.
   */
  jogoPerto: { altura: 3.8, distancia: 6.5, mira: 4.06 },
  jogoLonge: { altura: 10.5, distancia: 13, mira: 2.44 },
  /** Altura do ponto de mira de quem assiste: a cabeca de um jogador. */
  alturaDoOlhar: 1.6,


  /**
   * Onde fica a camera de quem assiste: mais alta e mais longe que a de quem joga.
   *
   * Nao e' gosto, e' o angulo. Da posicao de jogo (10,5 m de altura, 13 m atras)
   * a linha de fundo mais PERTO cai a 79 graus abaixo do horizonte e a mais
   * longe a 30 — 49 graus de campo pra uma lente de 45. O fundo da quadra fica
   * de fora, o que nao atrapalha quem joga, porque quem joga esta' justamente
   * ali no fundo. Quem assiste quer as duas metades. A 13 m de altura e 11 m da
   * linha, o mesmo calculo da' 50 e 26 graus: 24 graus de campo, e a quadra
   * inteira cabe com folga sem ficar pequena na tela.
   */
  assistirAltura: 13,
  assistirDistancia: 11,
  /** Quanto a camera de quem assiste anda de lado atras da bola. */
  assistirLateral: 0.25,

  /**
   * Onde fica a camera de quem PASSEIA pela praia.
   *
   * Mais baixa e mais perto que as outras duas, e pelo mesmo tipo de conta: a
   * 4,5 m de altura e 10 m atras, a mira desce 16 graus abaixo do horizonte, e
   * com meia lente de 22,5 sobra ceu no alto do quadro. Na altura da camera de
   * jogo a inclinacao passa de 40 graus e a praia inteira vira areia sem
   * horizonte — o enquadramento que serve pra ler uma quadra nao serve pra
   * atravessar um lugar.
   */
  passeioAltura: 4.5,
  passeioDistancia: 10,

  /**
   * A camera de quem anda GIRA, e as outras duas nao.
   *
   * Dentro da quadra ela e' presa a' quadra de proposito: a leitura do campo —
   * onde esta' a rede, onde esta' a linha de fundo — se perde se o mundo girar
   * a cada bola lateral. Fora da quadra nao ha' campo pra ler, ha' um lugar pra
   * olhar, e travar o angulo so' esconde metade dele.
   *
   * Girar aqui nao reintroduz a realimentacao que a camera presa ao corpo tinha:
   * o angulo passa a ser INPUT do jogador, nao consequencia da rotacao do
   * corpo. O corpo e' que segue a camera, e nao o contrario.
   *
   * Os valores acima viram o angulo INICIAL: 10 m atras e 4,5 m de altura sao o
   * mesmo que um raio de 10,4 m com 16 graus de elevacao.
   */
  /**
   * Radianos por pixel de mouse.
   *
   * Com 0,005 uma meia-volta saia em 630 px — meia tela — e o mundo girava mais
   * rapido do que a mao conseguia mandar parar. Com 0,0025 a volta INTEIRA pede
   * 2500 px, uns dois deslizes de mouse, que e' a faixa em que jogo de terceira
   * pessoa costuma viver.
   */
  passeioGiroPorPixel: 0.0025,
  /** Limites da elevacao: nem enterrada na areia, nem em cima da cabeca. */
  passeioElevacaoMin: 0.10,
  passeioElevacaoMax: 1.25,
  /**
   * Metros por pixel de roda, e ate' onde.
   *
   * Um entalhe de mouse manda ~100 px, entao um entalhe vale 1,4 m — e um
   * deslize de trackpad, que manda muito menos por evento, vale
   * proporcionalmente menos.
   */
  passeioZoomPorPixel: 0.014,
  passeioRaioMin: 3.5,
  passeioRaioMax: 30,
  /**
   * O quanto a camera de passeio amacia o ANDAR do personagem.
   *
   * So' o andar: o giro e' 1 pra 1 com o mouse, e a mira e' exata — quem a
   * camera segue nao sai do meio da tela. E' a diferenca entre esta camera e as
   * de jogo, que amaciam posicao e rotacao separadamente e podem deixar o alvo
   * escorregar um pouco do centro.
   *
   * O atraso que sobra e' velocidade dividida pela constante: 6,5 m/s por 20 da'
   * 33 cm, uns 2% da largura do quadro. O bastante pra tirar o tremor de quadro
   * a quadro, pouco pra se notar.
   */
  passeioSuavidade: 20,

  /**
   * A roda de quem JOGA anda entre `jogoPerto` (0) e `jogoLonge` (1).
   *
   * Antes ela multiplicava altura e distancia JUNTAS, e por isso o angulo nunca
   * mudava: era o mesmo enquadramento mais perto ou mais longe. Interpolando os
   * dois extremos o angulo muda junto, que e' o que separa uma camera de ombro
   * de uma camera tatica — a de ombro nao e' a tatica de perto, e' outra coisa.
   *
   * Comeca em 0. Sobrevive a sair e voltar pra quadra: quem escolheu de onde
   * quer ver nao quer o padrao de volta a cada ponto.
   */
  jogoEnquadramentoPadrao: 0,
  /** Quanto a roda anda por pixel. Um entalhe de mouse (~100 px) da' 0,22. */
  jogoZoomPorPixel: 0.0022,
  positionSmoothing: 7,
  rotationSmoothing: 9,
} as const;

/**
 * Cores. Vieram do VisualLibrary do Unity, que gerava tudo por codigo — mesma
 * ideia daqui, entao os valores passaram direto.
 */
/**
 * O azul da quadra, e por que ele mora FORA da tabela de cores.
 *
 * Ele e' usado em dois lugares que precisam bater exatamente: a borda da quadra
 * de modelo (o material `blue2` do .glb) e o piso do ESTADIO em volta dela. Num
 * ginasio de verdade o salao inteiro e' de uma cor so' — a borda nao acaba, ela
 * continua ate' a arquibancada — e qualquer diferenca entre os dois vira uma
 * emenda visivel bem no meio do quadro.
 *
 * O valor veio do proprio modelo. Estando aqui, o modelo passa a ser pintado
 * por ele, e nao o contrario: nenhum dos dois pode escorregar sozinho.
 */
const AZUL_DA_QUADRA = 0x3198b6;

export const COLORS = {
  sand: 0xe8bf82,
  /** A areia que voa: mais clara que o chao, senao ela some contra ele. */
  areiaNoAr: 0xffe2b0,
  /** Tudo que e' da SUPER: a labareda no corpo, o clarao e a cauda aqui; o aro e o arco no `hud.css` (`--rosa`). */
  super: 0xff2e88,
  /**
   * O chao em volta da quadra coberta (estadio e ginasio): a tinta da borda da
   * propria quadra. Cinza de concreto lia como buraco ao lado de cor saturada, e
   * num ginasio de verdade nao ha' piso "em volta" — e' a mesma superficie.
   */
  pisoDaArena: AZUL_DA_QUADRA,

  /**
   * As cores do ESTADIO, e por que ele precisava de paleta propria.
   *
   * O modelo vem com arquibancada azul-marinho, casca cinza e — o problema de
   * verdade — metalness 1,0 em quase tudo que e' refletor. Metal sem mapa de
   * ambiente o three pinta de PRETO: eram 40 mil triangulos de torre saindo
   * como silhueta morta, ao lado de personagens e quadra de cor viva.
   *
   * Os tons abaixo sao os mesmos do resto do jogo, nao tons "de estadio": a
   * arquibancada puxa pro azul do time da casa e pro laranja do visitante.
   */
  arquibancadaAzul: 0x2f6fd0,
  arquibancadaLaranja: 0xe08a3c,
  /** O que era preto puro: degrau, viga, estrutura de refletor. */
  estruturaDoEstadio: 0x566079,
  /** Mastro e carcaca de refletor, antes metal preto. */
  metalDoEstadio: 0x8892a6,
  /** A casca externa do bowl. */
  cascaDoEstadio: 0x6e7789,
  /** As escadas de trelica, que eram branco puro e gritavam na tela. */
  escadaDoEstadio: 0x7f8798,

  /**
   * A paleta das placas de propaganda — e o piso da quadra sai daqui junto.
   *
   * Mora no mesmo lugar de proposito: o piso e a placa `MANCHETE` tem que ser
   * o MESMO laranja, e "o mesmo" escrito duas vezes em dois arquivos vira dois
   * tons diferentes na primeira vez que alguem mexe num deles.
   */
  placas: {
    azul: 0x1b62c8,
    branco: 0xf2f2ef,
    verde: 0x18a89b,
    laranja: 0xe2542f,
    amarelo: 0xf7c23a,
    marinho: 0x123a7a,
    rosa: 0xe64c86,
  },
  /** O ginasio: tudo escuro e azulado, pra quadra ser a unica coisa clara. */
  ginasio: {
    degrau: 0x33436b,
    assentoA: 0x2f74d6,
    assentoB: 0xe8623a,
    escada: 0x6d7fa8,
    parede: 0x24315a,
    paredeAlta: 0x18213f,
    costela: 0x3c4d80,
    teto: 0x0f1530,
    viga: 0x44557f,
    piso: [0x8a5a34, 0x6e4526],
  },
  /** A arquibancada da praia: madeira pintada de branco, tabuas azul e coral. */
  arquibancadaDaPraia: {
    corpo: 0xe8edf0,
    assentoA: 0x2a7fd0,
    assentoB: 0xff7a4d,
    escada: 0xf7f2e6,
    ferro: 0xc3ccd4,
  },
  /**
   * A linha da praia e' AZUL, como a fita de verdade. Era branca, e branco em
   * cima de areia no sol nao tem contraste nenhum: a linha do fundo do
   * adversario — a que se mira — sumia.
   */
  line: 0x1f4fc4,
  /** A espuma em volta do poste, e a cinta clara nela. */
  post: 0xff6b3d,
  cintaDoPoste: 0xfff3df,
  /** A fita de cima da rede: escura, pra recortar tanto na areia quanto no mar. */
  fitaDaRede: 0x14306e,
  home: 0x2970d1,
  away: 0xd94d38,
} as const;

/**
 * A ORLA: o que faz a areia ser praia, e nao deserto.
 *
 * Ate' aqui a praia era areia lisa ate' o horizonte, sumindo numa nevoa
 * branca — e o veredito de quem jogou foi "ta tudo feio". Faltava o que diz
 * "praia" de longe: o mar, coqueiros, guarda-sois, morro no fundo, nuvem.
 *
 * Tudo isso e' SO' desenho, como o estadio: nao tem colisor, e o `Court` nao
 * sabe que existe. Por isso mora sempre FORA de `LIMITE_DA_PRAIA` — quem
 * passeia nunca atravessa um coqueiro — e o teste da orla confere isso.
 *
 * Vale so' no cenario AREIA.
 */
export const ORLA = {
  /**
   * Quanto o tom da areia varia em escala de metros (fracao da cor).
   * Acima de ~0,1 a mancha vira sujeira; abaixo de 0,04 ninguem ve'.
   */
  manchasDaAreia: 0.07,
  /**
   * Onde a agua encontra a areia, em z do MUNDO, na media.
   *
   * O mar fica do lado +Z, atras do adversario, que e' pra onde a camera de
   * jogo olha: e' ali que ele aparece na tela, no alto do quadro, por cima da
   * outra quadra. O limite de passeio acaba em z = 22; sobram 14 m de areia
   * pra faixa dos guarda-sois e pra areia molhada.
   */
  linhaDaAgua: 36,
  /** Quanto a linha da praia serpenteia (m). Reta, ela le' como borda de piscina. */
  sinuosidade: 2.4,
  /** Quanto a onda sobe e desce na areia (m), e em quanto tempo (s). */
  vaiEVem: 1.8,
  periodoDaOnda: 7.5,
  /** A faixa de areia molhada antes da agua (m): onde a onda chega e volta. */
  faixaMolhada: 4,
  /** A cor da espuma. As da agua mudam com a hora: moram em `AMBIENTES`. */
  espuma: 0xf4fbff,
  /** A areia molhada: a mesma areia, mais escura e mais saturada. */
  areiaMolhada: 0xc2a679,
  /** Quantos de cada coisa. A semente fixa deixa a praia igual a cada carga. */
  semente: 7341,
  coqueiros: 46,
  guardaSois: 14,
  barracas: 5,
} as const;

/**
 * O CAMPEONATO montado na areia: placas, arquibancada com gente, varal de
 * luzes, torres de refletor e bandeiras em volta das quadras.
 *
 * Tudo e' medido a partir da ZONA LIVRE (os 4 m em volta da quadra) e nada
 * entra nela: nenhuma destas coisas tem colisor pro atleta, e um banco ali
 * seria atravessado no meio de um peixinho. Quem PASSEIA pela areia e'
 * empurrado pra fora delas (`world/evento.ts`).
 *
 * O que manda no tamanho e' a camera de jogo. Ela ve' so' 2,5 graus acima do
 * horizonte: a 28 m, nada acima de 5 m aparece. Por isso o varal tem 4,6 m — no
 * alto do quadro, atras do adversario — e so' o mastro das torres entra na tela.
 */
export const EVENTO = {
  /** Metros da zona livre ate' as placas, e o tamanho de cada uma. */
  folgaDasPlacas: 0.7,
  placa: { largura: 3.2, altura: 0.8, porLado: 4 },
  arquibancada: {
    fileiras: 3,
    /** Fundura e altura de cada degrau (m). Gente sentada tem 40 cm de coxa e 40 de canela. */
    fundo: 0.75,
    degrau: 0.42,
    /** Meia largura do espinhaco, entre os dois lados. */
    espinhaco: 0.3,
    meioComprimento: 6.5,
    /** Das placas ate' o primeiro degrau: por aqui se passa andando. */
    passagem: 1.75,
    /** Entre uma pessoa e outra (m), e quanto dos lugares fica ocupado. */
    assento: 0.62,
    lotacao: 0.8,
    /** O corredor da escada, no meio: meia largura. */
    escada: 0.45,
  },
  /** Do banco ao alto da cabeca de quem esta' sentado (m). */
  alturaDoPublico: 0.92,
  /**
   * `z` e' onde o cabo cruza atras da linha de fundo: ATRAS da camera de ombro
   * (14,5 m) e fora do quadro da tatica. Entre a camera e a quadra, cada lampada
   * apagada era um losango branco do tamanho do atleta.
   */
  varal: { altura: 4.6, alturaNoPublico: 5, barriga: 0.75, entreLampadas: 0.95, z: 17.2 },
  torre: { altura: 9.5, z: 9.6 },
  bandeira: { altura: 3.3, x: 7.9, z: 13.2 },
} as const;

/**
 * O GINASIO: o salao fechado em volta da quadra coberta.
 *
 * Quem manda no tamanho sao as cameras: a tatica fica a 21 m da rede e a 10,5
 * de altura, e as duas (a sua, e a de quem entra na sala online, do outro lado)
 * tem que caber do lado de DENTRO da parede.
 */
export const GINASIO = {
  meiaX: 19,
  meiaZ: 25,
  altura: 13,
  arquibancada: {
    fileiras: 6,
    fundo: 0.82,
    degrau: 0.44,
    assento: 0.62,
    lotacao: 0.86,
    /** Meia largura de cada escada, e quantos blocos de cadeira cada lado tem. */
    escada: 0.5,
    /** Onde comeca o primeiro degrau, da rede ou do eixo da quadra (m), e ate' onde vai. */
    lado: { comeco: 10.7, meioComprimento: 13.2, blocos: 3 },
    fundoDaQuadra: { comeco: 16.4, meioComprimento: 9.2, blocos: 2 },
  },
  /** Do banco ao alto da cabeca (m). */
  alturaDoPublico: 0.92,
  /** A fita de propaganda na parede, acima da ultima fileira. */
  fita: { y: 4.25, altura: 0.85, largura: 3.4 },
  /** O placar de verdade, na parede de cada fundo. */
  placar: { largura: 7.2, altura: 1.8, y: 4 },
  /** Os fachos de luz: raio em cima e embaixo, e o quanto aparecem no ar. */
  facho: { raioEmCima: 0.3, raioEmbaixo: 2.7, forca: 0.05 },
} as const;

/**
 * A HORA DO DIA: a luz, o ceu, o mar e o acabamento da imagem, tudo junto.
 *
 * Uma receita por hora, e nao numeros soltos em cada modulo: a nevoa tem que
 * ser da cor do ceu, a luz tem que vir de onde o sol esta', o mar reflete o
 * horizonte. Mexer num sem os outros e' como a praia fica feia. Quem mistura
 * uma hora na outra e' `world/ambiente.ts`.
 *
 * Os angulos sao da camera de jogo: AZIMUTE 0 e' pra onde ela olha (o mar),
 * positivo pra direita da tela; ALTURA e' em graus acima do horizonte.
 *
 * O ASTRO (o que se ve' no ceu) e a LUZ (o que faz sombra) tem angulos
 * separados de proposito. Sol encostado no mar e' lindo no ceu e pessimo como
 * luz: a 3 graus a sombra tem 35 m e tudo que olha pra camera fica no escuro.
 */
export const AMBIENTES = {
  dia: {
    cores: {
      horizonte: 0xbfe3f7, meio: 0x5fb2ea, zenite: 0x1b5fb8, astro: 0xfff1cf, nuvem: 0xffffff,
      luz: 0xffecc8, doCeu: 0x79b0e6, doChao: 0xcfa877,
      aguaRasa: 0x35c7c2, aguaFunda: 0x0f6db8, reflexo: 0x9fd0ee, cintilacao: 0xffffff, contorno: 0x9dbbe6,
      sombras: 0x20407a, luzes: 0xfff2d6,
    },
    valores: {
      astroAzimute: 150, astroAltura: 52, halo: 0.5, disco: 5, estrelas: 0,
      luzAzimute: 145, luzAltura: 50, forcaDaLuz: 3.3, preenchimento: 1.05, sombra: 0.74,
      nevoaPerto: 30, nevoaLonge: 230, escuro: 0, refletores: 0, cintila: 0.35, pisoDeLuz: 0.2,
      exposicao: 1.14, saturacao: 1.1, contraste: 1.08, brilho: 0.28, vinheta: 0.14,
    },
  },
  /**
   * A hora dourada. O sol do ceu fica em cima do mar, na frente da camera; a
   * LUZ vem do lado, um pouco de tras. Vindo de onde o sol esta', tudo que olha
   * pra camera — inclusive o adversario inteiro — ficava na sombra.
   */
  tarde: {
    cores: {
      horizonte: 0xffd08c, meio: 0xf79a70, zenite: 0x4470c4, astro: 0xffd98a, nuvem: 0xffe0c2,
      luz: 0xffcf9a, doCeu: 0x9fb2ee, doChao: 0xd6a583,
      aguaRasa: 0x3fb3ad, aguaFunda: 0x1b5f9e, reflexo: 0x8fb6cc, cintilacao: 0xffd58c, contorno: 0xffc78a,
      sombras: 0x33307c, luzes: 0xffe6b8,
    },
    valores: {
      astroAzimute: 20, astroAltura: 9, halo: 0.7, disco: 9, estrelas: 0,
      luzAzimute: 108, luzAltura: 30, forcaDaLuz: 3.5, preenchimento: 1.45, sombra: 0.74,
      nevoaPerto: 34, nevoaLonge: 260, escuro: 0, refletores: 0.15, cintila: 1, pisoDeLuz: 0.24,
      exposicao: 1.08, saturacao: 1.06, contraste: 1.08, brilho: 0.42, vinheta: 0.26,
    },
  },
  /** O sol encostado no mar. Dura pouco de proposito: e' a passagem pra noite. */
  crepusculo: {
    cores: {
      horizonte: 0xff9d70, meio: 0xc06292, zenite: 0x30307a, astro: 0xffb060, nuvem: 0xf0929a,
      luz: 0xffb894, doCeu: 0x8f8ce6, doChao: 0xc09a98,
      aguaRasa: 0x5c86ae, aguaFunda: 0x2f3f86, reflexo: 0xc9718c, cintilacao: 0xffa45e, contorno: 0xffa07a,
      sombras: 0x3d2a86, luzes: 0xffd0a8,
    },
    valores: {
      astroAzimute: 20, astroAltura: 2.4, halo: 1.3, disco: 10, estrelas: 0.2,
      luzAzimute: 108, luzAltura: 22, forcaDaLuz: 2.6, preenchimento: 1.6, sombra: 0.62,
      nevoaPerto: 34, nevoaLonge: 250, escuro: 0.3, refletores: 0.6, cintila: 1.3, pisoDeLuz: 0.26,
      exposicao: 1.18, saturacao: 1.04, contraste: 1.06, brilho: 0.5, vinheta: 0.32,
    },
  },
  /** Refletor aceso: a quadra e' a ilha de luz, e o resto da praia vira fundo. */
  noite: {
    cores: {
      horizonte: 0x3a5478, meio: 0x1b2c4e, zenite: 0x0a1122, astro: 0xe9f0ff, nuvem: 0x34435f,
      luz: 0xfff0d9, doCeu: 0x6680b8, doChao: 0x5f5548,
      aguaRasa: 0x2a5c72, aguaFunda: 0x12283f, reflexo: 0x33496b, cintilacao: 0xd4e4ff, contorno: 0x9cbcff,
      sombras: 0x1c2f5c, luzes: 0xfff0cf,
    },
    valores: {
      astroAzimute: -17, astroAltura: 6.5, halo: 0.22, disco: 2.2, estrelas: 1,
      luzAzimute: -125, luzAltura: 56, forcaDaLuz: 3.1, preenchimento: 0.8, sombra: 0.82,
      nevoaPerto: 34, nevoaLonge: 220, escuro: 1, refletores: 1, cintila: 0.7, pisoDeLuz: 0.16,
      exposicao: 1.12, saturacao: 1.04, contraste: 1.1, brilho: 0.6, vinheta: 0.4,
    },
  },
  /** Dentro do ginasio nao ha' hora: luz de teto, branca, igual sempre. */
  ginasio: {
    cores: {
      horizonte: 0x2a3550, meio: 0x2a3550, zenite: 0x2a3550, astro: 0xffffff, nuvem: 0xffffff,
      luz: 0xfff4e2, doCeu: 0xa9c0dd, doChao: 0xb58a66,
      aguaRasa: 0x35c7c2, aguaFunda: 0x1477c4, reflexo: 0xffffff, cintilacao: 0xffffff, contorno: 0xbcd0f0,
      sombras: 0x20407a, luzes: 0xfff2d6,
    },
    valores: {
      astroAzimute: 150, astroAltura: 52, halo: 0, disco: 0, estrelas: 0,
      luzAzimute: 150, luzAltura: 66, forcaDaLuz: 2.9, preenchimento: 1.2, sombra: 0.6,
      nevoaPerto: 60, nevoaLonge: 400, escuro: 0, refletores: 1, cintila: 0, pisoDeLuz: 0.2,
      exposicao: 1.1, saturacao: 1.08, contraste: 1.06, brilho: 0.34, vinheta: 0.25,
    },
  },
} as const;

export const HORA = {
  /**
   * Quantas "horas" (de uma receita pra outra) o ceu anda por segundo, no
   * maximo. Quando a hora passa com o placar, cada ponto empurra o ALVO e o ceu
   * vai atras devagar: a luz mudar num estalo no meio do rally tira o olho da
   * bola.
   */
  passo: 0.03,
  /**
   * Em que fracao do set a noite chega. Antes do fim: os ultimos pontos, que
   * sao os que decidem, sao jogados de refletor aceso.
   */
  noiteEm: 0.72,
  /**
   * A luz e' longe assim (m). Perto demais, com o sol baixo, um coqueiro ficava
   * ATRAS da luz e nao fazia sombra.
   */
  distanciaDaLuz: 62,
  /**
   * O alcance de cada refletor na areia (m): o retangulo claro em volta da
   * quadra, a partir de quantos metros PRA DENTRO dele a luz comeca a cair, e
   * em quantos metros pra fora ela acaba. Caindo ja' de dentro, o meio da
   * quadra e' o ponto mais claro da tela — que e' onde esta' o jogo.
   */
  poca: { meiaLargura: 7, meioComprimento: 11, deDentro: 9, morre: 15 },
} as const;

/**
 * O acabamento da imagem (`core/Imagem.ts`): brilho em volta do que e' muito
 * claro, curva de cor e vinheta. So' no grafico ALTO.
 */
export const IMAGEM = {
  /**
   * A partir de quanto uma cor transborda em brilho. Acima de 1 de proposito:
   * a areia no sol chega perto de 1, e com limiar menor a praia inteira
   * embaca — brilho em tudo e' o mesmo que brilho em nada.
   */
  limiar: 1.15,
  joelho: 0.5,
  /** Quantas vezes a imagem e' reduzida a' metade. Cinco: 1080p vira 34 px, um halo de tela inteira. */
  niveis: 5,
  /** Suavizacao do alvo de cor (MSAA). */
  amostras: 4,
} as const;

export const STORAGE_KEY = 'volei3d.save.v1';

/**
 * Controle de TOQUE (celular e tablet).
 *
 * O joystick e' o polegar esquerdo; o direito toca na quadra pra mirar e
 * segura pra carregar, exatamente como o mouse faz. Os numeros sao em PIXELS
 * CSS, nao em metros: o que importa aqui e' o tamanho do polegar.
 */
export const CONTROLE_DE_TOQUE = {
  /**
   * Quanto o polegar anda do centro ate' a corrida cheia.
   *
   * 56 px e' pouco mais que a largura de um polegar adulto (~45 px CSS num
   * celular comum). Menor que isso o atleta vai de parado a toda num tremor; maior,
   * o polegar sai de cima do circulo antes de chegar no maximo.
   */
  raioDoJoystick: 56,
  /**
   * Fracao do raio que nao conta. Sem ela, o polegar so' APOIADO no circulo
   * ja' faz o atleta escorregar — ninguem consegue tocar num vidro sem mexer
   * meio milimetro.
   */
  zonaMorta: 0.18,
  /**
   * O que o arraste do dedo vale em pixels de mouse, pra girar a camera fora
   * da quadra. O dedo cobre menos tela que o mouse por gesto, e girar meia
   * volta pedindo tres arrastes cansa.
   */
  ganhoDoArraste: 1.6,
  /**
   * Quanto o botao de camera empurra a "roda", em pixels. Passa da faixa
   * inteira (`CAMERA.jogoZoomPorPixel` leva ~455 px de um enquadramento ao
   * outro), entao um toque leva direto de ombro pra tatica e vice-versa.
   */
  rodaDoBotaoDeCamera: 600,
  /**
   * Quanto a mira fica acima do dedo, em pixels CSS. Um pouco mais que meio
   * polegar (~45 px de largura): o anel aparece logo acima da unha, perto o
   * bastante pra continuar sendo "onde eu toquei".
   */
  miraAcimaDoDedo: 48,
} as const;

/**
 * O que muda num CELULAR (ponteiro grosso), e so' no grafico.
 *
 * Nao foi medido numa placa de verdade — aqui tudo e' SwiftShader (ver
 * CLAUDE.md, "O que NAO foi verificado"). Sao tetos conservadores, escolhidos
 * pela conta de pixels, e a resolucao AUTO continua descendo dali se pesar.
 */
export const CELULAR = {
  /**
   * Teto da densidade de pixels. Um celular comum tem 2,6 a 3 pixels por
   * pixel CSS; no teto de 2 do computador um 2400x1080 vira 2,6 milhoes de
   * pixels por quadro — mais que um monitor 1080p, numa GPU de celular. Em
   * 1,5 sao 1,5 milhao, e numa tela de 6 polegadas a diferenca nao se ve'.
   */
  densidadeMaxima: 1.5,
  /**
   * Mapa de sombra. 2048 sao 4 milhoes de texels desenhados de novo a cada
   * quadro; 1024 e' um quarto disso, e o PCF com raio 4 borra a diferenca.
   */
  mapaDeSombra: 1024,
} as const;

/**
 * O SOM. Tudo sintetizado na hora pelo Web Audio — nenhum arquivo de audio,
 * pela mesma regra de "nenhum asset externo" do resto do jogo.
 *
 * Os numeros sao de MIXAGEM, e o criterio e' um so': o toque na bola e' o som
 * que o jogador precisa ouvir, e tudo o mais fica abaixo dele. O quique na
 * areia informa (a bola caiu), o apito fecha o ponto, a torcida e' ambiente.
 */
export const SOM = {
  /** Volume geral de cada nivel do ajuste SOM. */
  niveis: { desligado: 0, baixo: 0.35, medio: 0.65, alto: 1 },
  /**
   * A faixa de velocidade que o toque traduz em forca de som, em m/s.
   *
   * 4 e' um passe manso; 24 e' a cortada de carga cheia (ver "Ataque" no
   * CLAUDE.md). Abaixo do piso o toque ainda soa, baixo: bola tocada sempre
   * se ouve.
   */
  toqueMinimo: 4,
  toqueMaximo: 24,
  /**
   * Velocidade vertical de chegada na areia, em m/s. Abaixo do piso e' bola
   * rolando ou quicando no fim: soar ali seria um tamborilar sem informacao.
   */
  quiqueMinimo: 1.5,
  quiqueMaximo: 14,
  /**
   * Intervalo minimo entre dois sons do MESMO tipo, em segundos.
   *
   * A bola dentro da malha da rede encosta por varios passos seguidos (a
   * malha e' mola, ver Physics), e cada passo avisaria. Sem o limite, uma
   * bola na rede vira metralhadora.
   */
  intervaloMinimo: { toque: 0.05, quique: 0.12, rede: 0.35, ui: 0.04, areia: 0.1, grito: 0.25, maos: 0.05 } as Record<string, number>,
  /** De que forca de toque (0 a 1) em diante o golpe ganha o estalo e o grave por baixo. */
  pancada: 0.55,
  /**
   * O fundo de cada lugar: ondas na praia, gente no ginasio e no estadio. Baixo:
   * e' o que faz o silencio entre dois toques nao ser silencio de app.
   */
  fundo: { praia: 0.075, publico: 0.05, publicoCheio: 0.16 },
  /** Ultimos segundos do relogio de saque em que um bip avisa. */
  bipDoSaque: 3,
  /**
   * As palmas do PONTO DE JOGO, enquanto alguem segura a bola: o compasso comeca
   * em `devagar` e aperta ate' `depressa` ao longo de `aperta` segundos. Os 8 s do
   * relogio de saque passam disso; a CPU saca antes, e pega o meio do aperto.
   *
   * `corpo` e' quanto da festa de um ponto cada palma vale: da' pra ver a
   * arquibancada pulsar junta sem ninguem se levantar de vez.
   */
  palmas: { primeira: 0.35, devagar: 0.6, depressa: 0.3, aperta: 4.5, corpo: 0.22 },
} as const;

/**
 * Vibracao no celular, em milissegundos. Curta de proposito: e' o "senti a
 * bola", e nao um aviso. Vibracao longa a cada toque cansa em dois rallies.
 */
export const VIBRACAO = {
  toque: 12,
  ataque: 28,
  super: 60,
  pontoContra: 45,
} as const;

/**
 * O controle de videogame (Gamepad API, mapeamento "standard": Xbox,
 * PlayStation e os genericos que o navegador reconhece).
 */
export const CONTROLE_DE_JOGO = {
  /**
   * Fracao do curso do analogico que nao conta. Analogico usado descansa fora
   * do zero (0,05 a 0,15 e' comum); sem isto o atleta anda sozinho.
   */
  zonaMorta: 0.18,
  /** Velocidade da mira no analogico direito, em pixels de tela por segundo, no curso todo. */
  velocidadeDaMira: 900,
  /** O analogico direito vale quantos pixels de mouse por segundo pra girar a camera na areia. */
  giroPorSegundo: 700,
  /** Menu: segurar uma direcao repete depois de `atrasoDaRepeticao`, a cada `intervaloDaRepeticao`. */
  atrasoDaRepeticao: 0.38,
  intervaloDaRepeticao: 0.12,
  /** O analogico vira direcao de menu a partir daqui (mais firme que a zona morta: menu nao perdoa deriva). */
  limiarDoMenu: 0.55,
} as const;

/**
 * O rastro do lance decisivo: depois do ponto, o caminho da bola desde o ultimo
 * toque, desenhado na quadra ate' o proximo saque.
 */
export const RASTRO = {
  /** Amostras guardadas (uma por quadro). 4 s a 60 qps cobre qualquer bola de um toque so'. */
  capacidade: 240,
  /** Quantas bolinhas desenham o caminho. Mais que isso vira tubo, menos vira pontilhado solto. */
  pontos: 36,
  /**
   * Raio de cada bolinha, em metros. A bola tem 0,105: o rastro fica abaixo
   * dela, pra nao parecer outra bola. Com 0,05 ele sumia no fundo da quadra a
   * 15 m de camera (medido na imagem); 0,08 ainda le' la' sem competir aqui.
   */
  raio: 0.08,
} as const;

/**
 * O IMPACTO: o que faz um golpe forte PARECER forte.
 *
 * Nada aqui muda a jogada: a bola sai igual, com ou sem isto. O que muda e' o
 * instante do contato — o mundo para por um piscar, a camera leva o tranco e a
 * imagem puxa pro meio — e e' nele que o olho decide se aquilo foi uma pancada.
 */
export const IMPACTO = {
  /** Velocidade de saida (m/s) em que a bola comeca a pesar, e em que pesa tudo. Passe fica abaixo. */
  leve: 11,
  cheio: 26,
  /**
   * A congelada, em segundos de relogio, no golpe cheio, e a escala do tempo
   * nela. Oito centesimos sao cinco quadros: o olho sente e nao chega a "ver"
   * uma pausa. Com 0,15 o jogo parecia engasgar.
   */
  congelada: 0.08,
  escalaDaCongelada: 0.03,
  /** O golpe do outro lado pesa menos: a pancada e' de quem bateu. */
  doOutro: 0.55,
  /** Quanto o tremor some por segundo. Com 2,6 o golpe cheio treme por 0,35 s. */
  esfria: 2.6,
  /** O tremor cheio: giro (rad) e deslocamento (m) da camera. */
  giro: 0.022,
  desloca: 0.09,
  /** O soco da lente: quantos graus o FOV fecha, e em quanto tempo volta (1/s). */
  soco: 4.5,
  voltaDoSoco: 9,
  /**
   * A SUPER, de qualquer um dos dois lados: congela quase o dobro, e o mundo
   * volta arrastando. Sao tres ou quatro por set — pode parar o jogo pra ser vista.
   */
  daSuper: { congelada: 0.14, escala: 0.4, duracao: 0.4, clarao: 1.6 },
  /** Camera lenta de fim de set: escala, duracao (s de relogio) e o quanto demora pra voltar ao normal. */
  ultimoPonto: { escala: 0.22, duracao: 1.5, volta: 0.5 },
  /** Quanto a bola estica na velocidade cheia, e quanto amassa no contato (fracao do raio). */
  estica: 0.3,
  amassa: 0.34,
  /** Quanto dura o amassado (s). */
  tempoDoAmassado: 0.07,
} as const;

/**
 * O FIM DO SET: da ultima bola na areia ate' a tela do resultado, e a camera que
 * fica em volta de quem jogou enquanto ela esta' aberta. Ver `core/festa.ts`.
 *
 * Segundos de RELOGIO, contados da bola na areia: o mundo esta' em camera lenta
 * nessa hora (`IMPACTO.ultimoPonto`), e em tempo de jogo tudo isto duraria o triplo.
 */
export const FESTA = {
  /** A camera so' sai daqui: antes, o assunto ainda e' a bola. */
  camera: 0.85,
  /** Quanto ela leva pra chegar. */
  viagem: 1.7,
  /** A tela do resultado: a camera ja' parou, e da' pra ver a pessoa antes de ler numero. */
  tela: 3.2,
  /**
   * A partir de quando um botao pula pro resultado. Mais cedo que isso, o clique
   * ainda e' o de quem tentava salvar a ultima bola.
   */
  daPraPular: 1.1,

  /** A altura da camera (m): na do peito quem ganhou fica grande. */
  altura: 1.15,
  /**
   * O enquadramento: a quantos metros do corpo, pra que altura ela olha, e onde o
   * corpo fica de lado a lado, de -1 (esquerda) a 1.
   *
   * Deitada, o resultado mora na metade da esquerda e a pessoa na da direita. Em pe'
   * ele mora na metade de baixo: ela se afasta e olha pro chao, e a pessoa sobe.
   */
  deitado: { distancia: 4.3, olhar: 1.28, noQuadro: 0.45 },
  emPe: { distancia: 5.6, olhar: -0.1, noQuadro: 0 },
  /** Quanto o outro aparece ao lado de quem jogou (rad): menos que isto ele some atras do corpo. */
  doOutro: 0.19,
  /** Ate' onde ela vai, do centro da quadra (m): por dentro das placas do estadio (8,5 e 12,5). */
  limiteX: 7.3,
  limiteZ: 11.5,
  /** O menor vao entre ela e a rede (m): do outro lado da malha a pessoa apareceria quadriculada. */
  daRede: 1.2,
  /** A volta lenta com a tela aberta: quanto (rad) e em que ritmo (rad/s). */
  balanco: 0.08,
  ritmo: 0.3,

  /** Os pulos de alegria de quem ganhou o set: o primeiro, e de quanto em quanto (s de jogo). */
  primeiroPulo: 0.2,
  entrePulos: 1.1,

  /** O papel picado: quantos de uma vez, e os que seguem caindo com a tela aberta (de quanto em quanto, s). */
  papeis: 150,
  papeisDepois: 9,
  entrePapeis: 0.45,
  /** Metade da area onde ele cai, em volta de quem ganhou (m). */
  chuva: 4.5,

  /** O publico no fim: a parte do `animo` cheio que ele mantem com a tela aberta. */
  animo: 0.7,
} as const;

/** A cauda da bola: um risco curto atras dela, so' quando ela vem rapida. */
export const CAUDA = {
  /** Pontos guardados. Com 28, ate' a cauda da SUPER ganha um ponto por quadro a 60 qps. */
  pontos: 28,
  /** Quanto tempo cada ponto dura (s de jogo). */
  dura: 0.24,
  /** Aparece a partir desta velocidade (m/s) e fica cheia nesta outra. */
  leve: 9,
  cheia: 22,
  /** Quanto ela tapa o que esta' atras; o resto soma, como luz. */
  cobre: 0.55,
  /** Sai do tamanho da bola e chega na largura cheia em tantos metros. */
  abre: 0.8,
  /** O expoente da ponta: 1 e' um triangulo, menos que isso ela afina so' no fim. */
  ponta: 0.75,
  /**
   * A da SUPER: mais larga, mais comprida, e quase toda cobrindo. Somada ao ceu
   * e ao mar claros a cor dela virava branco, e branco e' a cauda de qualquer um.
   * `corpo` enche o miolo: em 1, de dia, a areia passava por tras e o rosa virava
   * salmao.
   */
  daSuper: { largura: 2.1, dura: 0.42, cobre: 0.92, corpo: 2.6 },
} as const;

/**
 * A areia que voa, o clarao do golpe e o papel picado: um desenho so', com um
 * numero fixo de lugares. Passou do maximo, a mais velha cede o dela.
 */
export const PARTICULAS = {
  maximo: 420,
  /** A cada quantos metros de corrida o pe' joga areia pra tras. E' a passada do `Run`. */
  passada: 1.15,
  /** Abaixo desta velocidade (m/s) o pe' pisa sem levantar nada. */
  corrida: 3.4,
  /** Quanto dura o buraco que a bola deixa na areia (s de jogo). */
  marca: 6,
  /** De quanto em quanto tempo (s) sobe uma faisca de quem esta' com a SUPER pronta. */
  faisca: 0.05,
} as const;

/**
 * O jogo ONLINE: dois navegadores, um manda (o anfitriao, que simula tudo) e o
 * outro mostra e comanda o atleta dele (o visitante). Ver `src/online/`.
 */
export const ONLINE = {
  /**
   * Onde fica o servidor de salas (`servidor/`). Ele so' repassa mensagens
   * entre os dois da mesma sala; quem joga e' o anfitriao.
   */
  servidor: 'wss://volei3d-salas.okaiquemota.workers.dev',
  /**
   * Fotos do anfitriao por segundo. 30 e nao 60: a bola a 24 m/s anda 80 cm
   * entre duas fotos, e a interpolacao preenche; 60 dobraria o trafego e a
   * conta do servidor sem que o olho visse diferenca.
   */
  fotosPorSegundo: 30,
  /** Comandos do visitante por segundo (acao de instante sai na hora, fora desta conta). */
  comandosPorSegundo: 30,
  /**
   * Quanto o visitante desenha o ATLETA DO OUTRO atras da foto mais nova, em
   * segundos: o piso e o teto de uma conta que se ajusta a' conexao
   * (`online/relogio.ts`). A conta e' um intervalo entre fotos mais o atraso
   * que as fotos vem tendo; o piso garante uma foto de cada lado do instante
   * desenhado, o teto impede uma rede ruim de empurrar o desenho pra tras sem
   * limite.
   *
   * Era um numero fixo de 85 ms, e somado a' ida e volta da rede era o que
   * fazia cada tecla de quem entra demorar um quarto de segundo pra aparecer.
   * Hoje so' o atleta do outro passa por ele: o seu anda na hora, e a bola e'
   * desenhada adiantada (`previsaoMaxima`).
   */
  atrasoMinimo: 0.045,
  atrasoMaximo: 0.2,
  /**
   * Quanto a bola do visitante pode ser desenhada a' frente da foto mais nova,
   * no maximo, em segundos.
   *
   * O visitante desenha a bola onde ela vai estar quando o toque dele CHEGAR
   * ao anfitriao (a ida e volta da rede, medida), e nao onde ela estava: o voo
   * e' a mesma conta dos dois lados (`simularBola`), entao da' pra adiantar sem
   * inventar nada. So' quem a conta nao preve e' o toque do outro, e ai' a bola
   * corrige amaciada (`amaciarBola`). O teto existe pra uma conexao horrivel
   * nao fazer a bola correr meio segundo na frente de tudo.
   */
  previsaoMaxima: 0.4,
  /**
   * Quao depressa some a diferenca quando a bola prevista erra (o outro tocou
   * nela), por segundo. 14 apaga 90% em 0,16 s: rapido pra mira nao mentir,
   * devagar pra bola nao teletransportar.
   */
  amaciarBola: 14,
  /** Diferenca maior que esta (metros) nao se amacia: e' outro lance, a bola salta. */
  saltoDaBola: 3,
  /**
   * O buffer de toque do atleta REMOTO, a mais que o do local, em segundos.
   *
   * Com a bola adiantada, o clique de quem entra chega ao anfitriao na hora em
   * que ele viu a bola chegar — sobra so' a variacao da rede de um pacote pro
   * outro. Era 0,22 s quando a bola chegava atrasada na tela dele.
   */
  folgaDoToqueRemoto: 0.08,
  /** Sem nenhuma mensagem do outro por este tempo, a partida cai (segundos). */
  silencioMaximo: 6,
} as const;
