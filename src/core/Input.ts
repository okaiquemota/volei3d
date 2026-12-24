import { CONTROLE_DE_JOGO, CONTROLE_DE_TOQUE } from '../config';
import {
  BOTAO_CAMERA_LONGE, BOTAO_CAMERA_PERTO, BOTOES_DO_JOGO, DIRECIONAL, Repetidor, bordas, direcaoDoAnalogico,
} from './controleDeJogo';
import { lerJoystick, type Eixo } from './joystick';
import { traduzir, type MapaDeTeclas } from './teclas';

const _eixoEsquerdo: Eixo = { x: 0, z: 0 };
const _eixoDireito: Eixo = { x: 0, z: 0 };
const DIRECOES = [12, 13, 14, 15] as const;

/**
 * Teclado e mouse. O jogo so' le' estado daqui; nada de listener espalhado.
 *
 * O pointer lock vale em UM lugar so', e a divisao explica o resto do arquivo.
 * Dentro da quadra a mira e' um ponto no CHAO, resolvido pela posicao ABSOLUTA
 * do cursor: travar o cursor ali so' atrapalharia. Fora da quadra nao ha' mira
 * nenhuma, e a camera gira com o movimento RELATIVO — ali travar e' o unico
 * jeito de girar sem fim, porque cursor solto para de andar na borda da tela.
 *
 * Por isso `pointerX/Y` (absoluto, pra mira) e `arrasteX/Y` (relativo, pra
 * camera) convivem: sao duas perguntas diferentes, nao duas versoes da mesma.
 *
 * O que ficou, e por que:
 *
 * - teclas por `event.code`, nunca por `key`: `key` muda com o layout, e num
 *   teclado ABNT ou AZERTY o WASD iria parar em outro lugar;
 * - `blur` e `visibilitychange` zeram TUDO. Sem isso, trocar de aba com a tecla
 *   apertada deixa o atleta correndo sozinho ate' a volta;
 * - `contextmenu` e `dragstart` bloqueados: os dois botoes do mouse sao acoes do
 *   jogo, e o navegador tem gesto proprio pra cada um.
 */
/**
 * O foco esta' num controle de formulario?
 *
 * Botao, campo, radio, slider — qualquer coisa que o navegador ja' saiba
 * operar pelo teclado. Enquanto o jogo roda nada disso tem foco (o Screens
 * solta o botao assim que a ultima tela fecha), entao em quadra isto e' sempre
 * falso e nao custa nada.
 */
function focoEmControle(): boolean {
  const a = document.activeElement;
  return a instanceof HTMLButtonElement || a instanceof HTMLInputElement
      || a instanceof HTMLSelectElement || a instanceof HTMLTextAreaElement;
}

export class Input {
  private keys = new Set<string>();
  private pressedThisFrame = new Set<string>();

  /** A troca de teclas do jogador. Ver `teclas.ts`: a tecla fisica vira o nome padrao da acao. */
  private mapa: MapaDeTeclas = {};
  /**
   * Tecla fisica segurada -> o nome com que ela entrou em `keys`.
   *
   * O keyup tem que soltar O MESMO nome que o keydown apertou, mesmo que o
   * mapa tenha mudado no meio (trocar tecla com uma segurada). E a reconciliacao
   * dos modificadores (ver `sincronizarModificadores`) precisa saber quais
   * nomes vieram de um Shift DE VERDADE — e nao de um botao de toque ou do
   * gatilho do controle, que tambem apertam `ShiftLeft`.
   */
  private readonly fisicas = new Map<string, string>();

  private buttons = new Set<number>();
  private buttonsPressed = new Set<number>();

  /** Posicao do ponteiro em pixels de tela. E' o que a mira projeta no chao. */
  pointerX = 0;
  pointerY = 0;
  /** Falso ate' o primeiro movimento: antes disso a mira usa o alvo padrao. */
  pointerMoved = false;

  /**
   * Quanto o ponteiro andou NESTE quadro, em pixels.
   *
   * Acumulado e zerado no `endFrame`, e nao lido do ultimo evento: um quadro
   * pode receber varios `mousemove`, e pegar so' o ultimo joga fora movimento
   * — a camera gira menos do que a mao andou, e o arrasto fica pesado.
   *
   * Com o ponteiro TRAVADO vem de `movementX/Y`, que e' o movimento cru do
   * mouse e continua chegando depois que o cursor "encostaria" na borda. Solto,
   * vem da diferenca de `clientX/Y`, que e' o que sobra quando o navegador
   * recusa a captura.
   */
  arrasteX = 0;
  arrasteY = 0;

  /**
   * Roda do mouse neste quadro, em PIXELS. Positivo = pra baixo (afastar).
   *
   * Pixels, e nao entalhes. Contar `Math.sign` por evento trata igual o clique
   * seco de um mouse de roda e o deslize continuo de um trackpad — e o trackpad
   * dispara dezenas de eventos por segundo, entao o zoom atravessaria a faixa
   * inteira num gesto. Em pixels, gesto grande anda muito e gesto pequeno anda
   * pouco, que e' o que a mao pediu nos dois casos.
   */
  roda = 0;

  /**
   * O eixo analogico do joystick de toque, de -1 a 1 (x direita, z frente).
   *
   * Escrito pelo `ControleDeToque`; `direcaoDoTeclado` soma isto ao teclado.
   * Mora aqui, e nao no controle de toque, pelo mesmo motivo do resto do
   * arquivo: o jogo so' le' estado do Input.
   */
  eixoX = 0;
  eixoZ = 0;

  /**
   * O ultimo ponteiro usado foi um DEDO?
   *
   * Decide duas coisas: o controle de toque aparece, e o pointer lock nao e'
   * pedido — no celular nao ha' cursor pra capturar, e no Android o pedido
   * pode deixar a tela num estado de captura que so' o voltar desfaz.
   */
  usandoToque = false;
  /** Chamado quando o dedo e' usado pela primeira vez (ou volta a ser). */
  onToque: (() => void) | null = null;

  /**
   * O dedo que faz de mouse na quadra (mira e carga). So' um: o segundo dedo
   * no canvas e' o polegar esquerdo escorregando pra fora do joystick, e
   * deixar ele mexer na mira faria a mira pular entre os dois.
   */
  private dedoDoCanvas: number | null = null;

  /**
   * O ultimo a mexer foi um controle de videogame? Decide a legenda e o nome
   * dos botoes nas dicas. Volta a falso no primeiro evento de teclado ou mouse
   * de verdade (`isTrusted`: as teclas que o proprio controle fabrica pros
   * menus nao contam).
   */
  usandoControle = false;
  /** O analogico direito esta' girando a camera (na areia, sem botao nenhum). */
  controleGirando = false;
  private botoesAntes: boolean[] = [];
  private readonly teclasDoControle = new Set<string>();
  private readonly repetidor = new Repetidor();

  /** Chamado quando a janela perde o foco — o jogo aproveita pra pausar. */
  onBlur: (() => void) | null = null;

  /**
   * Ha' uma tela aberta (menu, pausa, fim)?
   *
   * O Input nao sabe o que e' partida, e nao devia: quem sabe e' o Game, que
   * escreve aqui uma vez por quadro. O unico uso e' decidir de quem e' o TAB.
   */
  menuAberto = true;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    /**
     * O menu de contexto morre na JANELA, em captura, e nao so' no canvas.
     *
     * No canvas ele cobria o caso comum e deixava passar o resto: a faixa de
     * teclas, o placar e qualquer outro pedaco do HUD sao alvos validos, e um
     * menu do navegador aberto no meio de um rally tira o foco do jogo.
     *
     * `capture: true` pra chegar antes de qualquer outro tratador.
     */
    window.addEventListener('contextmenu', this.onContextMenu, { capture: true });

    /**
     * E o ARRASTE nativo, que e' o irmao do menu de contexto.
     *
     * Segurar o botao esquerdo e mover e' carregar um ataque. Pro navegador e'
     * o comeco de um drag-and-drop: ele considera o canvas conteudo
     * arrastavel, comeca a operacao e desenha uma miniatura semitransparente da
     * tela inteira grudada no cursor. O jogo continua rodando por tras dela, e
     * o que se ve' e' a partida com um fantasma de si mesma por cima.
     *
     * Na janela e em captura pelo mesmo motivo do `contextmenu`: o alvo pode
     * ser o canvas ou qualquer pedaco do HUD.
     */
    window.addEventListener('dragstart', this.onDragStart, { capture: true });
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });

    /**
     * O DEDO no canvas e' o mouse: posicao absoluta pra mira, "botao esquerdo"
     * enquanto encostado (carrega o ataque na quadra, gira a camera na areia).
     *
     * Por pointer events, e so' os de `pointerType === 'touch'`: o mouse
     * continua no caminho dele, la' em cima, sem mudar uma linha. O
     * `preventDefault` no pointerdown impede o navegador de fabricar um
     * `mousedown` de compatibilidade logo depois — sem isso cada toque contaria
     * duas vezes.
     */
    this.canvas.addEventListener('pointerdown', this.onDedoDown);
    window.addEventListener('pointermove', this.onDedoMove);
    window.addEventListener('pointerup', this.onDedoUp);
    window.addEventListener('pointercancel', this.onDedoUp);
  }

  /** Marca que quem esta' jogando usa o dedo. Publico: o controle de toque tambem chama. */
  marcarToque(): void {
    if (this.usandoToque) return;
    this.usandoToque = true;
    this.onToque?.();
  }

  private onDedoDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') {
      // Mouse ou caneta de novo: o jogador voltou pra mesa.
      if (e.pointerType === 'mouse') this.usandoToque = false;
      return;
    }
    e.preventDefault();
    this.marcarToque();
    if (this.dedoDoCanvas !== null) return;
    this.dedoDoCanvas = e.pointerId;

    // O dedo aparece onde encosta: pular do toque anterior ate' aqui nao e'
    // arrasto, e contaria como um giro de camera de meia tela.
    this.pointerX = e.clientX;
    this.pointerY = this.yDaMira(e.clientY);
    this.pointerMoved = true;
    this.buttons.add(0);
    this.buttonsPressed.add(0);
  };

  /**
   * A mira do dedo fica ACIMA dele.
   *
   * O ponto mirado e' o que o dedo cobre — e o anel de mira some justo embaixo
   * da unha, no ataque mais arriscado (o da linha de fundo, no alto da tela).
   * Subir a mira uma distancia fixa deixa o anel visivel logo acima do dedo,
   * que e' o que todo jogo de toque com mira faz. O arraste da camera na areia
   * nao muda: ele usa a DIFERENCA entre dois pontos, e o deslocamento cancela.
   */
  private yDaMira(y: number): number {
    return Math.max(0, y - CONTROLE_DE_TOQUE.miraAcimaDoDedo);
  }

  private onDedoMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.dedoDoCanvas) return;
    const y = this.yDaMira(e.clientY);
    this.arrasteX += (e.clientX - this.pointerX) * CONTROLE_DE_TOQUE.ganhoDoArraste;
    this.arrasteY += (y - this.pointerY) * CONTROLE_DE_TOQUE.ganhoDoArraste;
    this.pointerX = e.clientX;
    this.pointerY = y;
  };

  private onDedoUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dedoDoCanvas) return;
    this.dedoDoCanvas = null;
    this.buttons.delete(0);
  };

  /**
   * O controle de videogame, uma vez por quadro (o `Game` chama antes de tudo).
   *
   * A Gamepad API nao tem evento de botao: so' o estado do momento. Por isso a
   * leitura aqui compara com o quadro anterior (`bordas`) e traduz cada borda
   * na mesma tecla que o teclado apertaria — e o resto do jogo nao sabe a
   * diferenca. Ver `controleDeJogo.ts`.
   */
  atualizarControle(dt: number): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) {
      // Desconectou no meio: nada pode ficar apertado pra sempre.
      if (this.teclasDoControle.size > 0) this.soltarTeclasDoControle();
      this.botoesAntes = [];
      this.controleGirando = false;
      return;
    }

    const agora = gp.buttons.map((b) => b.pressed);
    const { apertados, soltos } = bordas(this.botoesAntes, agora);
    this.botoesAntes = agora;
    const [lx = 0, ly = 0, rx = 0, ry = 0] = gp.axes;
    const z = CONTROLE_DE_JOGO.zonaMorta;

    if (!this.usandoControle) {
      const mexeu = apertados.length > 0 || Math.hypot(lx, ly) > 0.5 || Math.hypot(rx, ry) > 0.5;
      if (!mexeu) return;
      this.usandoControle = true;
    }
    // Quem usa controle navega os menus como quem usa teclado: a selecao ja'
    // nasce no item principal quando uma tela abre (ver `Navegacao.aoAbrir`).
    if (apertados.length > 0) window.dispatchEvent(new Event('controle'));

    if (this.menuAberto) {
      // Tela aberta: o que estava apertado no jogo solta, e o controle navega.
      if (this.teclasDoControle.size > 0) this.soltarTeclasDoControle();
      this.eixoX = 0;
      this.eixoZ = 0;
      this.controleGirando = false;
      const segurado = DIRECOES.find((i) => agora[i]);
      const direcao = segurado !== undefined ? DIRECIONAL[segurado]! : direcaoDoAnalogico(lx, ly);
      const disparar = this.repetidor.passo(direcao, dt);
      if (disparar) teclaSintetica(disparar);
      for (const i of apertados) {
        if (i === 0) confirmarNoMenu();
        else if (i === 1 || i === 9) teclaSintetica('Escape');
      }
      return;
    }
    this.repetidor.passo(null, dt);

    for (const i of apertados) {
      const code = BOTOES_DO_JOGO[i];
      if (code) { this.apertar(code); this.teclasDoControle.add(code); }
      if (i === BOTAO_CAMERA_PERTO) this.roda -= CONTROLE_DE_TOQUE.rodaDoBotaoDeCamera;
      if (i === BOTAO_CAMERA_LONGE) this.roda += CONTROLE_DE_TOQUE.rodaDoBotaoDeCamera;
    }
    for (const i of soltos) {
      const code = BOTOES_DO_JOGO[i];
      if (code) { this.soltar(code); this.teclasDoControle.delete(code); }
    }

    // Analogico esquerdo: o mesmo eixo do joystick de toque. Y da Gamepad API
    // cresce pra BAIXO, igual ao da tela — e `lerJoystick` ja' sabe disso.
    lerJoystick(lx, ly, 1, z, _eixoEsquerdo);
    this.eixoX = _eixoEsquerdo.x;
    this.eixoZ = _eixoEsquerdo.z;

    // Analogico direito: anda com a mira (na quadra) e gira a camera (na areia).
    lerJoystick(rx, ry, 1, z, _eixoDireito);
    this.controleGirando = _eixoDireito.x !== 0 || _eixoDireito.z !== 0;
    if (this.controleGirando) {
      const v = CONTROLE_DE_JOGO.velocidadeDaMira * dt;
      this.pointerX = Math.min(window.innerWidth, Math.max(0, this.pointerX + _eixoDireito.x * v));
      this.pointerY = Math.min(window.innerHeight, Math.max(0, this.pointerY - _eixoDireito.z * v));
      this.pointerMoved = true;
      const g = CONTROLE_DE_JOGO.giroPorSegundo * dt;
      this.arrasteX += _eixoDireito.x * g;
      this.arrasteY -= _eixoDireito.z * g;
    }
  }

  private soltarTeclasDoControle(): void {
    for (const code of this.teclasDoControle) this.soltar(code);
    this.teclasDoControle.clear();
  }

  /**
   * Tecla virtual: o botao de toque "aperta" uma tecla do teclado.
   *
   * Assim o jogo nao ganha um segundo caminho pra cada acao — o PULAR da tela
   * e' o Espaco, o LEVANTAR e' o R, e quem le' a tecla nao sabe de onde ela
   * veio. Um caminho so' e' um caminho que nao diverge.
   */
  apertar(code: string): void {
    if (!this.keys.has(code)) this.pressedThisFrame.add(code);
    this.keys.add(code);
  }

  soltar(code: string): void {
    this.keys.delete(code);
  }

  /**
   * Reconcilia os modificadores com o que o navegador diz que esta' pressionado.
   *
   * Um `keyup` pode nao chegar. Basta o atalho que o usuario apertou pertencer
   * ao navegador ou ao sistema — e' assim que uma tecla "fica presa": o jogo viu
   * o keydown, nunca viu o keyup, e segue achando que o dedo continua la'. Com
   * o SHIFT isso e' camera lenta que nao desliga sozinha.
   *
   * Todo evento de teclado carrega `shiftKey`, `ctrlKey` e `altKey` com a
   * verdade do momento. Conferir a cada evento faz a PROXIMA tecla apertada
   * consertar o estado, sem precisar adivinhar qual atalho comeu o keyup.
   */
  private sincronizarModificadores(e: KeyboardEvent): void {
    for (const [fisica, nome] of this.fisicas) {
      const solto = (fisica.startsWith('Shift') && !e.shiftKey)
        || (fisica.startsWith('Control') && !e.ctrlKey)
        || (fisica.startsWith('Alt') && !e.altKey);
      if (solto) { this.keys.delete(nome); this.fisicas.delete(fisica); }
    }
  }

  /** Troca o mapa de teclas. O que estava segurado solta: mudou de dono. */
  definirMapa(mapa: MapaDeTeclas): void {
    this.mapa = mapa;
    for (const nome of this.fisicas.values()) this.keys.delete(nome);
    this.fisicas.clear();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.isTrusted) this.usandoControle = false;
    // Antes de qualquer saida antecipada: um atalho do navegador que faz o
    // codigo abaixo desistir nao pode deixar um modificador preso pra tras.
    this.sincronizarModificadores(e);

    if (e.repeat) return;
    // Nao roubar atalho do navegador (Ctrl+R, Cmd+T...).
    if (e.ctrlKey && e.code !== 'ControlLeft' && e.code !== 'ControlRight') return;
    if (e.metaKey) return;

    /**
     * Com o foco num controle, a tecla e' DO CONTROLE.
     *
     * E' o mesmo criterio do `onMouseDown`, que so' conta clique no canvas. Sem
     * ele o jogo comia as setas antes de o navegador ver, e o grupo de
     * dificuldade — tres radios — nao andava com o teclado; o ESPACO tambem nao
     * apertava botao nenhum. Um menu que so' funciona com mouse e' um menu
     * quebrado pra metade de quem chega nele.
     */
    // Tecla de funcao (F3) nao e' de controle nenhum, e o medidor tem que
    // abrir com o foco num botao do menu tambem.
    const deFuncao = /^F\d+$/.test(e.code);
    if (focoEmControle() && !deFuncao) return;

    /**
     * Espaco e setas sao sempre do jogo (pular e correr); o TAB depende.
     *
     * Aberto um menu, o TAB e' do NAVEGADOR: e' o unico jeito de alcancar
     * "CONTINUAR" sem mouse, e travar ali foi exatamente o que aconteceu
     * enquanto o jogo engolia o TAB em qualquer estado. Fechado, ele volta a
     * ser "voltar pra minha quadra".
     */
    /**
     * A tecla que o jogo ve: o nome PADRAO da acao a que o jogador a deu.
     * Null e' uma tecla padrao cuja acao foi pra outra — ela nao faz mais nada.
     */
    const nome = traduzir(e.code, this.mapa);
    if (nome === null) return;

    // Tecla que virou acao tambem e' do jogo em quadra: uma `/` dada ao pulo
    // nao pode abrir a busca rapida do Firefox no meio do rally.
    if (nome === 'Space' || e.code.startsWith('Arrow') || (nome !== e.code && !this.menuAberto)
        || (e.code === 'Tab' && !this.menuAberto)) e.preventDefault();

    this.fisicas.set(e.code, nome);
    this.keys.add(nome);
    /**
     * Apertada com uma tela aberta, ela e' da tela: o R que manda JOGAR DE NOVO
     * chegava na quadra no mesmo quadro, como levantamento, e sacava sozinho.
     */
    if (!this.menuAberto || deFuncao) this.pressedThisFrame.add(nome);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.sincronizarModificadores(e);
    const nome = this.fisicas.get(e.code) ?? traduzir(e.code, this.mapa);
    this.fisicas.delete(e.code);
    if (nome) this.keys.delete(nome);
  };

  /**
   * Mesma ideia do `sincronizarModificadores`, pro mouse.
   *
   * Um `mouseup` solto FORA da janela — sobre a barra de abas, sobre outra
   * janela — nao chega aqui, e o botao fica preso: o jogo segue carregando um
   * ataque que o dedo ja' soltou. O `blur` cobre parte disso, mas nao cobre
   * soltar sobre a propria moldura do navegador, que nao tira o foco da pagina.
   *
   * `MouseEvent.buttons` e' a mascara do que esta' pressionado AGORA, e vem em
   * todo evento. O proximo movimento do mouse conserta o estado.
   *
   * Os bits nao seguem a ordem de `button`: primario e' 1, secundario e' 2,
   * do meio e' 4 — enquanto `button` numera 0, 2 e 1. Trocar os dois faz o
   * botao direito "soltar" o esquerdo.
   */
  private static readonly MASCARA: ReadonlyArray<[number, number]> = [[0, 1], [1, 4], [2, 2]];

  private sincronizarBotoes(e: MouseEvent): void {
    for (const [botao, bit] of Input.MASCARA) {
      if ((e.buttons & bit) === 0) this.buttons.delete(botao);
    }
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (e.isTrusted && (e.movementX !== 0 || e.movementY !== 0)) this.usandoControle = false;
    this.sincronizarBotoes(e);

    /**
     * Travado, o cursor nao anda: `clientX/Y` congelam e so' `movementX/Y`
     * reporta. Sair daqui cedo tambem PRESERVA `pointerX/Y` onde o cursor
     * estava — e' pra la' que ele reaparece ao destravar, e e' de la' que a
     * mira do jogo parte antes do primeiro movimento dentro da quadra.
     */
    if (this.ponteiroTravado) {
      this.arrasteX += e.movementX;
      this.arrasteY += e.movementY;
      return;
    }

    this.arrasteX += e.clientX - this.pointerX;
    this.arrasteY += e.clientY - this.pointerY;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;

    // O primeiro movimento nao e' arrasto: e' o cursor aparecendo. Sem isto o
    // salto de (0,0) ate' onde o mouse estava vira um giro de tela inteira.
    if (!this.pointerMoved) {
      this.arrasteX = 0;
      this.arrasteY = 0;
    }
    this.pointerMoved = true;
  };

  private onMouseDown = (e: MouseEvent): void => {
    // So' conta clique no canvas: botao de HUD nao pode virar toque na bola.
    if (e.target !== this.canvas) return;
    this.buttons.add(e.button);
    this.buttonsPressed.add(e.button);
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.buttons.delete(e.button);
  };

  private onWheel = (e: WheelEvent): void => {
    // `preventDefault` exige passive:false. Sem ele, a roda rola a pagina atras
    // do canvas em vez de aproximar a camera.
    e.preventDefault();

    // `deltaMode` diz em que unidade o navegador mandou: 0 pixels, 1 linhas,
    // 2 paginas. Firefox usa linhas onde o Chrome usa pixels — sem converter,
    // o mesmo gesto zooma 16 vezes menos num dos dois.
    const porUnidade = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    this.roda += e.deltaY * porUnidade;
  };

  /**
   * Mata o menu de contexto.
   *
   * O botao direito e' uma ACAO do jogo (levantar), e o menu do navegador em
   * cima dela custa o rally inteiro.
   *
   * Um caso escapa e nao ha' o que fazer: o Firefox trata `SHIFT + botao
   * direito` como escotilha do USUARIO e ignora o `preventDefault` da pagina de
   * proposito. Como o SHIFT aqui e' a camera lenta, a combinacao acontece
   * sozinha no meio de um lance — por isso levantar tambem tem tecla (`R`), que
   * nao passa perto disso.
   */
  private onContextMenu = (e: Event): void => { e.preventDefault(); };

  /** Segurar e mover e' carregar um ataque, nunca arrastar a pagina. */
  private onDragStart = (e: Event): void => { e.preventDefault(); };

  private onWindowBlur = (): void => {
    this.clearAll();
    this.onBlur?.();
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      this.clearAll();
      this.onBlur?.();
    }
  };

  private clearAll(): void {
    this.keys.clear();
    this.fisicas.clear();
    this.buttons.clear();
    this.pressedThisFrame.clear();
    this.buttonsPressed.clear();
    this.arrasteX = 0;
    this.arrasteY = 0;
    this.roda = 0;
    this.eixoX = 0;
    this.eixoZ = 0;
    this.dedoDoCanvas = null;
    this.onLimpar?.();
  }

  /** Avisado quando o Input zera tudo, pro controle de toque soltar o desenho junto. */
  onLimpar: (() => void) | null = null;

  /** O navegador esta' com o cursor capturado pelo canvas? */
  get ponteiroTravado(): boolean { return document.pointerLockElement === this.canvas; }

  /**
   * Pede a captura do cursor. Pode falhar, e falhar e' normal.
   *
   * O navegador so' concede depois de um gesto do usuario, recusa por um
   * segundo depois de um Esc, e nem existe em alguns contextos. Nenhum desses
   * casos e' erro: quem chama tem que continuar funcionando sem a captura — por
   * isso a promessa e' engolida, e nao propagada.
   */
  travarPonteiro(): void {
    if (this.ponteiroTravado || this.usandoToque) return;

    try {
      // `unadjustedMovement` tira a aceleracao do mouse do sistema, que e' o
      // que faz um giro de camera responder diferente do que a mao fez. So' o
      // Chrome tem; onde nao houver, a chamada cai no pedido simples.
      const pedido = this.canvas.requestPointerLock({ unadjustedMovement: true }) as unknown;
      if (pedido instanceof Promise) {
        pedido.catch(() => { try { this.canvas.requestPointerLock(); } catch { /* sem captura */ } });
      }
    } catch {
      /* sem captura: o arrasto com botao ainda gira a camera */
    }
  }

  destravarPonteiro(): void {
    if (this.ponteiroTravado) document.exitPointerLock();
  }

  isDown(code: string): boolean { return this.keys.has(code); }
  wasPressed(code: string): boolean { return this.pressedThisFrame.has(code); }
  isMouseDown(button: number): boolean { return this.buttons.has(button); }
  wasMousePressed(button: number): boolean { return this.buttonsPressed.has(button); }

  /** Chamar no fim de cada quadro: zera os eventos de "aconteceu agora". */
  endFrame(): void {
    this.pressedThisFrame.clear();
    this.buttonsPressed.clear();
    this.arrasteX = 0;
    this.arrasteY = 0;
    this.roda = 0;
  }

  dispose(): void {
    window.removeEventListener('contextmenu', this.onContextMenu, { capture: true });
    window.removeEventListener('dragstart', this.onDragStart, { capture: true });
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointerdown', this.onDedoDown);
    window.removeEventListener('pointermove', this.onDedoMove);
    window.removeEventListener('pointerup', this.onDedoUp);
    window.removeEventListener('pointercancel', this.onDedoUp);
  }
}

/**
 * Uma tecla fabricada pra navegacao dos menus (`Navegacao` escuta o teclado).
 * Desce e sobe no mesmo instante: tecla fabricada que so' desce ficaria
 * "segurada" pra sempre no `Input`.
 */
function teclaSintetica(code: string): void {
  const opcoes = { code, key: code.startsWith('Arrow') ? code : code === 'Escape' ? 'Escape' : code, bubbles: true };
  window.dispatchEvent(new KeyboardEvent('keydown', opcoes));
  window.dispatchEvent(new KeyboardEvent('keyup', opcoes));
}

/**
 * O A do controle nos menus.
 *
 * Num botao com foco, CLICA nele: o Enter fabricado nao aperta botao nenhum —
 * o navegador so' ativa botao com tecla de verdade. Sem foco, um Enter
 * fabricado deixa a `Navegacao` escolher o principal da tela, como o teclado.
 */
function confirmarNoMenu(): void {
  const a = document.activeElement;
  if (a instanceof HTMLButtonElement && !a.disabled && a.offsetParent !== null) {
    a.click();
    return;
  }
  teclaSintetica('Enter');
}
