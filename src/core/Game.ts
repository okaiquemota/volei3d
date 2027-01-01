import * as THREE from 'three';
import { AI_SKILL, ATAQUE, ATHLETE, CAMERA, CELULAR, COLORS, COURT, ESTADIO, FESTA, IMPACTO, INTERVALO, MATCH, ONLINE, PASSEIO, RASTRO, SOM, SURFACE, TOQUE, VIBRACAO, type AiSkill } from '../config';
import { Input } from './Input';
import { Tempo } from './Tempo';
import { CameraRig } from './CameraRig';
import { ResolucaoAutomatica } from './ResolucaoAutomatica';
import { PerfMeter } from '../ui/PerfMeter';
import { HUD, type LadoDoPlacar } from '../ui/HUD';
import { ControleDeToque } from '../ui/ControleDeToque';
import { Som } from '../audio/Som';
import {
  bipDoSaque, compassoDasPalmas, intensidadeDoQuique, intensidadeDoToque, vibracaoDoToque, volumeDoNivel,
} from '../audio/mixagem';
import type { OuvinteDaBola, Tocador } from '../ball/Ball';
import { NOME_NO_CONTROLE } from './controleDeJogo';
import { anguloDaFesta, cameraDaFesta, vooDaFesta } from './festa';
import { Impacto, novoTremor } from './impacto';
import { caberNoVao, campoVertical, type VaoDaTela } from './lente';
import { clamp01, lerp } from './math';
import { GravadorDoLance } from './rastro';
import { RastroDoLance } from '../world/RastroDoLance';
import { CaudaDaBola } from '../world/CaudaDaBola';
import { Particulas } from '../world/Particulas';
import { esconderPlacasPerto } from '../world/buildPlacas';
import { nomeDaTecla, teclaDa } from './teclas';
import { Conexao, type Papel } from '../online/Conexao';
import { EntradaRemota } from '../online/EntradaRemota';
import {
  A, ACOES, BufferDeFotos, VERSAO, comandoParado, gerarCodigo, type Comando, type Foto, type Mensagem,
} from '../online/protocolo';
import { preverBola } from '../online/previsao';
import { RelogioDoAnfitriao } from '../online/relogio';
import {
  aplicarAtleta, aplicarCorpo, aplicarDiscreto, direcaoParaFio, fotografarAtleta, pontoParaFio,
} from '../online/sincronia';
import { lerCarga } from '../players/carga';
import { levarProLugar } from '../players/EntrePontos';
import { Fantoche } from '../players/Fantoche';
import { direcaoDoTeclado, miraDoPonteiro } from '../players/controle';
import { lerVirada, linhasDoFim, numerosDoFio, numerosParaFio, type NumerosDeUmLado } from '../match/estatisticas';
import { pontoDeJogo, type MotivoDoPonto, type Ponto } from '../match/Match';
import type { Destaque } from '../match/jogadas';
import { falaDoParceiro } from '../match/falas';
import type { Acao } from '../players/Hitter';
import { DURACAO, escolherDica, textoDaDica, type Dispositivo, type IdDaDica } from './dicas';

/** Onde ficam as dicas ja' vistas. Separado do save do jogo: e' do jogador, nao da partida. */
const CHAVE_DAS_DICAS = 'volei3d.dicas';
import { Screens, type Cenario, type HoraDoDia, type PlacarDaPausa } from '../ui/Screens';
import type { ResultadoDoFim } from '../ui/TelaDoFim';
import { Human } from '../players/Human';
import { Banhista } from '../players/Banhista';
import { carregarCorpos } from '../players/carregarCorpos';
import {
  carregarMeuVisual, guardarMeuVisual, lerVisual, parecidas, uniformeDeVisitante, type Visual,
} from '../players/corpos';
import { Corpos } from '../players/montarCorpo';
import { poucoMovimento } from '../ui/dom';
import { deitarATela } from '../ui/telaDeitada';
import { usarCorposNosRetratos } from '../ui/retratos';
import { AIPlayer } from '../players/AI';
import type { Athlete } from '../players/Athlete';
import type { Dupla } from '../players/Dupla';
import { descartarGeometriasDeAtleta } from '../players/buildAthlete';
import { Arena } from '../world/Arena';
import { construirPraia, type PraiaConstruida } from '../world/buildBeach';
import { Iluminacao } from '../world/Iluminacao';
import { HORAS, horaDoPlacar } from '../world/ambiente';
import { porPocas } from '../world/luzDaHora';
import { Imagem } from './Imagem';
import { detectRenderer } from './gpu';
import { construirGinasio, type GinasioConstruido } from '../world/buildGinasio';
import { construirOrla, type OrlaConstruida } from '../world/buildOrla';
import { carregarQuadraModelo, type ModeloDaQuadra } from '../world/buildQuadraModelo';
import { carregarEstadio, type ModeloDoEstadio } from '../world/buildEstadio';
import {
  DEFINICAO, NOMES_DAS_RODADAS, adversarioAtual, novoTorneio, registrarPartida, type Desfecho, type Etapa, type Jogador,
} from '../match/Circuito';
import { ajudanteDe, carregarParceiro, guardarParceiro, parceiroDoTorneio, parceiroPorId } from '../match/parceiros';
import { personagemPorId, type Personagem } from '../match/personagens';
import { armazemDoNavegador, carregar, guardar, type Progresso } from '../match/salvar';
import { LIMITE_DA_PRAIA, PRAIA } from '../world/praia';
import { oposto, type Side } from '../world/Court';
import { setMaxAnisotropy } from '../world/textures';

export type GameState = 'menu' | 'playing' | 'paused' | 'over';

/** Buffer de tela reaproveitado: o PerfMeter pede o tamanho todo quadro. */
const _tremor = novoTremor();
const _poseSemTremor = new THREE.Vector3();
const _giroSemTremor = new THREE.Quaternion();
const _giroDoTremor = new THREE.Quaternion();
const _eulerDoTremor = new THREE.Euler();
const _bufSize = new THREE.Vector2();
const _ponto = new THREE.Vector3();
const _olhar = new THREE.Vector3();
const _centroDoMenu = new THREE.Vector3();
const _destinoDoVoo = new THREE.Vector3();
const _giroDoVoo = new THREE.Quaternion();
const _cameraAlvo = new THREE.Vector3();
const _vao: VaoDaTela = { topo: 0, base: 1 };
const _foto = { campo: 0, inclinacao: 0 };
const _paraOSolLocal = new THREE.Vector3();
const _centroDaQuadra = new THREE.Vector3();
const _EIXO_Y = new THREE.Vector3(0, 1, 0);
const _vOnline = new THREE.Vector3();
const _dirOnline = new THREE.Vector3();
const _miraOnline = new THREE.Vector3();
const _bolaOnline = new THREE.Vector3();
const _bolaAntes = new THREE.Vector3();
const _velAntes = new THREE.Vector3();
const _noQuadro = new THREE.Vector3();
const _daFesta = new THREE.Vector3();
const _alvoDaFesta = new THREE.Vector3();
/** O papel picado: a cor de quem ganhou, e as do festival. */
const PAPEIS = [COLORS.super, 0xffcf3f, 0xffffff, 0x29e7ff];
const NOME_DO_AMIGO = 'AMIGO';

/** Como um lado aparece no placar: o nome do primeiro, os rostos e a cor do time. */
function ladoDoPlacar(a: Athlete): LadoDoPlacar {
  const ficha = a instanceof AIPlayer ? a.personagem : null;
  const visual = a.visualAtual;
  // Do lado de la' a placa e' da cor da camisa: e' o que liga o placar a quem
  // esta' em quadra. Menos quando ela e' azul, que e' a cor do seu lado.
  const daCamisa = visual.camisa !== null && !parecidas(visual.camisa, COLORS.home) ? visual.camisa : COLORS.away;
  // A cor da ficha so' vale enquanto ele joga com a camisa dele (`Arena.uniformizar`).
  const daFicha = ficha && visual.camisa === a.visualProprio.camisa ? ficha.cor : null;
  return {
    nome: a.nome, visual, parceiro: a.parceiro?.visualAtual ?? null,
    cor: daFicha ?? (a.side === 'home' ? COLORS.home : daCamisa),
  };
}

/** O mesmo lado, do jeito que o placar da parede do ginasio escreve. */
function daParede(a: Athlete): { nome: string; cor: number } {
  const { nome, cor } = ladoDoPlacar(a);
  return { nome, cor };
}

/** A faixa do ponto, por extenso: "PONTO VOCE" nao e' portugues. */
function chamadaDoPonto(nome: string, emDupla: boolean): string {
  if (nome === MEU_NOME) return emDupla ? 'PONTO NOSSO!' : 'PONTO SEU!';
  if (nome === 'CPU') return 'PONTO DA CPU';
  return `PONTO ${nome === NOME_DO_AMIGO ? 'DO' : 'DE'} ${nome}`;
}

/** De onde a camera sai num voo do menu: o lugar, o olhar e a lente. */
interface PoseDeSaida {
  posicao: THREE.Vector3;
  giro: THREE.Quaternion;
  campo: number;
}

/** O fim do set em andamento. Ver `core/festa.ts` e `comecarAFesta`. */
interface Festa {
  /** Segundos de relogio desde a ultima bola. */
  t: number;
  venceu: boolean;
  arena: Arena;
  /** Quem a camera vai ver. */
  eu: Athlete;
  /** Abre a tela do resultado. O que ela diz ja' esta' decidido, e salvo. */
  mostrar: () => void;
  /** De onde a camera saiu, e em que angulo em volta do corpo ela fica. Null enquanto ela nao sai. */
  voo: { posicao: THREE.Vector3; giro: THREE.Quaternion; angulo: number } | null;
  /** Segundos ate' a proxima leva de papel. */
  papel: number;
}

/**
 * Uma partida online em andamento (ou a sala esperando o outro). Ver
 * `src/online/protocolo.ts` pra divisao do trabalho: o anfitriao simula, o
 * visitante desenha e comanda.
 */
interface EstadoOnline {
  papel: Papel;
  conexao: Conexao;
  codigo: string;
  /** Os dois na sala e o `ola` trocado: a partida esta' de pe'. */
  jogando: boolean;
  visualDoOutro: Visual | null;
  // ---- anfitriao
  entrada: EntradaRemota | null;
  remoto: Human | null;
  desdeAFoto: number;
  /** Contadores de som (toques, quiques, rede): o visitante toca quando sobem. */
  sons: [number, number, number];
  /** O relogio do ultimo comando que chegou: volta na foto, e e' a ida e volta (-1 = nenhum). */
  eco: number;
  // ---- visitante
  fotos: BufferDeFotos;
  relogio: RelogioDoAnfitriao;
  /** O `A.colocado` do meu atleta que ja' obedeci (-1: ainda nao sei onde estou). */
  colocacaoVista: number;
  /** A barra de forca, simulada aqui (ver `Comando.k`). */
  carga: number;
  carregando: boolean;
  /** O botao ja' estava apertado quando o saque veio pra mim: so' vale depois de solto. */
  soltaPrimeiro: boolean;
  sacava: boolean;
  /** A foto de que a bola desenhada saiu, e o quanto o desenho ainda difere da previsao nova. */
  baseDaBola: Foto | null;
  erroDaBola: THREE.Vector3;
  comando: Comando;
  desdeOComando: number;
  comandoMudou: boolean;
  sonsVistos: [number, number, number] | null;
  /** Quantos toques o MEU atleta tinha na ultima foto desenhada: e' o que diz quem bateu. */
  toquesVistos: number;
  placarVisto: string;
  saqueVisto: string;
  estadoVisto: string;
  /** Segundos de intervalo, contados aqui; e se na ultima foto a bola estava na mao de alguem. */
  intervaloHa: number;
  bolaVista: boolean;
  /** A mira do visitante, em mundo, pro anel dele. Null = sem mira. */
  mira: THREE.Vector3 | null;
}

/**
 * O criador de personagem: onde o boneco posa e de onde a camera olha, em
 * metros da quadra em foco.
 *
 * DENTRO da quadra, e nao do lado dela: fora, a camera caia atras das placas
 * do estadio (8,5 m da linha) e no meio da torcida — uma placa cortava o
 * boneco pela cintura. E com o SOL atras da camera: com a camera num lado fixo
 * da quadra, numa das orientacoes ela olhava contra o sol e o boneco virava
 * silhueta. Agora a direcao da foto sai do sol (`cameraDoCriador`). Os atletas
 * da quadra somem enquanto o criador esta' aberto: o boneco e' voce, e o seu
 * atleta parado ali seria voce duas vezes.
 */
const CRIADOR = {
  /** O meio da foto, em metros da rede: o fundo de uma das meias quadras. */
  fundo: 6,
  /** Da camera ao boneco, no chao. */
  distancia: 3.7,
  /**
   * Na altura dos OLHOS e olhando um pouco pra baixo. Na altura do peito ela
   * via o rosto de baixo pra cima, e o rosto e' a peca que mais se escolhe.
   */
  altura: 1.6,
  alturaDoOlhar: 1.05,
  /**
   * Quanto a camera sai da linha do sol, em radianos. Com o sol bem atras
   * dela a luz e' chapada; um pouco de lado, ela desenha o volume do rosto.
   */
  tresQuartos: 0.45,
  /** Vira o olhar pra esquerda: joga o boneco pra direita, longe do painel. */
  desvio: 0.3,
  /** O alto da foto, em pe': a cabeca mais um cabelo espetado e um respiro. */
  corpo: 2.1,
  /** Quanto a camera leva pra chegar, e pra voltar ao menu. Relogio, nao jogo. */
  voo: 0.9,
};
const suave = (t: number): number => t * t * (3 - 2 * t);
const proximoQuadro = (): Promise<void> => new Promise((pronto) => requestAnimationFrame(() => pronto()));

/** Segundos do voo da camera, do menu ate' atras do jogador. */
const VOO_DO_MENU = 1.3;
/** Do ponto ate' o parceiro comentar, em segundos: da' tempo de o olho largar a bola. */
const ESPERA_DA_FALA = 0.6;

/** A camera corta em vez de voar, e a do menu para. */
const POUCO_MOVIMENTO = poucoMovimento();

/**
 * A camera do menu: um vai e vem lento do lado de terra, olhando pro mar.
 *
 * Baixa e de longe, como a abertura de uma transmissao, e devagar de proposito:
 * o menu e' pra ler, e o fundo so' tem que estar vivo, nao chamar o olho.
 *
 * Era uma volta inteira em torno da quadra, e metade dela mostrava areia vazia
 * de costas pro mar. O assunto daqui e' o ceu daquela hora em cima da agua.
 */
const MENU_CAMERA = { raio: 16.2, altura: 4.2, alturaDoOlhar: 1.5,
  /** Meio do arco (pi = de costas pra terra), quanto ele abre pra cada lado, e o passo. */
  meio: Math.PI, abertura: 0.72, velocidade: 0.075,
  /** Quanto o olhar vira pra esquerda: joga a quadra pra direita da tela, onde o veu abre. */
  desvio: 0.3 };

/** Seu nome no placar. Vale na quadra que voce ocupar. */
const MEU_NOME = 'VOCE';

/**
 * Laco principal e dono de todos os sistemas.
 *
 * A forma vem do Game do rpk.fps: `loop` chama `update(dt)` e `render()`, e
 * `update` e' publico de proposito — e' por ele que um teste avanca o tempo de
 * JOGO sem pagar rasterizacao, o que aqui importa ainda mais que la': um rally
 * inteiro roda em milissegundos.
 */

/** Ponteiro principal grosso: celular ou tablet. Lido uma vez, no arranque. */
function ehCelular(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

function densidadeMaxima(): number {
  return ehCelular() ? CELULAR.densidadeMaxima : 2;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;

  private input: Input;
  private perf = new PerfMeter(document.getElementById('perf')!);

  /**
   * O poder de camera lenta.
   *
   * Mora no Game e nao na Arena porque a escala vale pro MUNDO: parar so' a sua
   * quadra enquanto as outras tres seguem em velocidade cheia faria a praia
   * inteira desmentir o efeito, e a camera, que segue voce, estaria acompanhando
   * um tempo e enquadrando outro.
   */
  private tempo = new Tempo();

  /**
   * A pele de modelo da quadra, quando ela chega.
   *
   * Carrega uma vez e em segundo plano: sao 136 kB, mas e' rede, e travar a
   * primeira pintura por causa de um cenario que talvez nao seja escolhido
   * seria pagar caro por nada. Ate' chegar, o ginasio mostra a quadra desenhada
   * por codigo — o jogo nunca fica sem quadra.
   */
  private modeloDaQuadra: ModeloDaQuadra | null = null;

  /**
   * O estadio, quando ele chega.
   *
   * Diferente dos outros dois: este e' buscado SO' quando o cenario ESTADIO e'
   * escolhido, e nao no arranque. Sao 1,5 MB, o mesmo peso do corpo dos
   * atletas, mas o corpo aparece nos tres cenarios e o estadio so' num — puxar
   * ele de saida seria cobrar de todo mundo por um cenario que a maioria nao
   * vai abrir.
   */
  private modeloDoEstadio: ModeloDoEstadio | null = null;
  /** O salao do cenario coberto. So' existe depois da primeira vez que alguem o escolhe. */
  private ginasio: GinasioConstruido | null = null;
  /** Ja' pedimos o estadio? Impede de pedir de novo a cada troca de cenario. */
  private buscandoEstadio = false;

  /**
   * O CIRCUITO: modo, progresso salvo, e o cenario que a etapa impoe.
   *
   * O progresso e' lido uma vez, no arranque, e regravado a cada partida — nao
   * a cada quadro. Nao ha' o que salvar no meio de um ponto, e o `localStorage`
   * e' sincrono: gravar por quadro travaria o jogo em disco lento.
   */
  private modo: 'amistoso' | 'circuito' | 'online' = 'amistoso';
  /** A partida online, quando ha' uma (ou uma sala esperando). */
  private online: EstadoOnline | null = null;
  private readonly armazem = armazemDoNavegador();
  private progresso: Progresso = carregar(this.armazem);
  /** O seu corpo, do criador. Guardado a parte do circuito: nao e' progresso. */
  private meuVisual: Visual = carregarMeuVisual(this.armazem);

  private cenarioForcado: Cenario | null = null;
  /** A hora da etapa do circuito, por cima da do menu. Mesma ideia do cenario. */
  private horaForcada: HoraDoDia | null = null;
  /** O adversario da partida do circuito em curso. Null no amistoso. */
  private adversario: Jogador | null = null;

  /**
   * O personagem desafiado no AMISTOSO, pela tela do elenco.
   *
   * Fica ate' o jogador voltar ao amistoso de sempre pelo menu: "jogar de novo"
   * e o R repetem o desafio, que e' o que se quer depois de perder pra alguem.
   */
  private desafiado: Personagem | null = null;
  /** Quem voce chamou no elenco pra jogar do seu lado, pelo id. Null: a parceira de sempre. */
  private parceiroEscolhido: string | null = carregarParceiro(this.armazem);

  /** O chao do mundo. Guardado porque o cenario troca a cara dele. */
  private praia!: PraiaConstruida;

  /** A hora do dia: as duas luzes, o ceu, a nevoa. */
  private iluminacao!: Iluminacao;
  /** O caminho da cena ate' a tela: direto, ou em HDR com brilho e cor. */
  private readonly imagem: Imagem;
  /** Mar, coqueiros, guarda-sois, morros e nuvens. So' no cenario AREIA. */
  private orla!: OrlaConstruida;

  /**
   * As pecas de corpo dos atletas, quando chegam.
   *
   * Mesmo desenho da quadra de modelo: carrega em segundo plano, e ate' chegar
   * todo mundo joga de capsula. Sao 4 MB — travar a primeira pintura por
   * causa disso seria pagar caro pelo que e' so' aparencia.
   */
  private corpos: Corpos | null = null;

  /**
   * As quadras que estao VIVAS: desenhadas e simuladas.
   *
   * No cenario AREIA sao as tres — e' o que faz a praia ter jogo acontecendo
   * onde voce nao esta'. No ginasio e no estadio e' uma so': sao uma partida, e
   * nao um lugar. As outras duas somem da cena e param de ser atualizadas, que
   * e' o unico jeito honesto de "so' existe esta quadra" — escondidas e ainda
   * jogando, elas continuariam gastando quadro e mudando placar pelas costas.
   */
  private arenasVivas: Arena[] = [];

  /**
   * O cenario e' de uma quadra so'?
   *
   * GINASIO (`quadra`, o nome que os saves guardam) e ESTADIO sao uma PARTIDA, e nao um lugar: em ambos a praia
   * com tres jogos acontecendo ao mesmo tempo nao faz sentido nenhum.
   */
  private get quadraUnica(): boolean {
    return this.cenarioAtivo !== 'areia';
  }

  /** O cenario e' o salao fechado, sem ceu e sem hora do dia? */
  private get noGinasio(): boolean {
    return this.cenarioAtivo === 'quadra';
  }

  private get noEstadio(): boolean {
    return this.cenarioAtivo === 'estadio';
  }

  /**
   * O cenario que vale AGORA.
   *
   * No amistoso e' o do menu. No circuito e' o da etapa — praia, ginasio,
   * estadio — e o do menu fica guardado intacto por baixo, pra voltar quando
   * o jogador sair do circuito. Escrever a etapa por cima do ajuste do menu
   * apagaria a escolha de quem nunca pediu pra mudar ela.
   */
  private get cenarioAtivo(): Cenario {
    return this.cenarioForcado ?? this.screens.ajustes.cenario;
  }

  /**
   * As quadras da praia. Todas rodam ao mesmo tempo.
   *
   * O Game deixou de ser dono de UMA quadra. Ele agora coordena varias, e cada
   * uma se vira sozinha — quem sabe jogar volei e' a Arena, nao ele.
   */
  readonly arenas: Arena[] = [];

  /** Em qual arena a camera esta'. Jogando ou assistindo. */
  private arenaFoco = 0;

  /** Ultimo toque do jogador que ja' virou aviso na tela. */
  private ultimoToqueVisto = 0;

  /**
   * Voce, quando esta' numa quadra. Fora dela, `null`.
   *
   * Era um campo `readonly` criado uma vez, porque o jogador era sempre um
   * atleta de uma quadra — nao havia outro lugar pra estar. Com a praia
   * andavel, "nao estar em quadra nenhuma" passou a ser um estado legitimo, e
   * fingir o contrario com um atleta escondido em algum canto espalharia o
   * fingimento por todo lado: limite de area, saque, mira, escolha de acao.
   */
  player: Human | null = null;

  /** Voce, na areia. O corpo que anda entre as quadras. */
  readonly banhista: Banhista;

  readonly rig: CameraRig;

  private hud = new HUD();
  /** Joystick e botoes na tela. So' aparecem com o dedo; ver `ControleDeToque`. */
  private toque: ControleDeToque;
  /** Ha' uma quadra perto o bastante pra entrar? Escrito pelo passeio, lido pelo toque. */
  private quadraAoAlcance = false;

  /** O som. Mudo ate' o primeiro gesto do jogador (regra do navegador). */
  private readonly som = new Som();
  /** As dicas da primeira partida que o jogador ja' viu. Ver `core/dicas.ts`. */
  private readonly dicasVistas = new Set<IdDaDica>();
  private desdeAUltimaDica = Infinity;
  /** Segundos em que "acabou de queimar" ainda vale pra dica explicar. */
  private queimouHa = 0;
  /** Pontos perdidos na partida atual: os poderes so' sao ensinados depois de fazer falta. */
  private pontosPerdidos = 0;
  /** O resto do que as dicas precisam lembrar: quantos saques eu dei, e se ja' me bloquearam. */
  private meusSaques = 0;
  private fuiBloqueado = false;
  /** O meu medidor da SUPER ja' estava cheio no quadro passado? O aviso e' na virada. */
  private superEstavaPronta = false;
  /** O ultimo grito da dupla que ja' passou pela tela (`Dupla.gritos`), e a ultima chamada. */
  private gritosOuvidos = 0;
  /** O que ja' se ouviu do intervalo, e de que quadra. Ver `ouvirOIntervalo`. */
  private readonly doIntervalo = { arena: null as Arena | null, batidas: 0, pegadas: 0, arremessos: 0 };
  private chamadaOuvida: Dupla['chamada'] = null;
  /** O que o parceiro vai dizer do ponto, e daqui a quantos segundos. */
  private fala = { texto: '', em: 0, vez: 0 };
  /** Quem da minha dupla tocou na bola por ultimo. */
  private ultimoDaDupla: Tocador | null = null;
  private dicasLigadas = true;
  /** O `body.controle` esta' posto? Guardado pra nao mexer em classe todo quadro. */
  private classeDeControle = false;

  /**
   * O caminho da bola desde o ultimo toque, na quadra em foco. Depois do ponto
   * ele vira o RASTRO desenhado — o lance que decidiu, ate' o proximo saque.
   */
  private readonly gravadorDoLance = new GravadorDoLance(RASTRO.capacidade);
  private readonly rastro = new RastroDoLance();

  /**
   * O peso dos golpes: a congelada, o tremor e o soco da lente (`impacto.ts`), a
   * areia que voa e o risco atras da bola. So' da quadra em foco, como o som.
   */
  private readonly impacto = new Impacto();
  private readonly particulas = new Particulas();
  private readonly cauda = new CaudaDaBola();
  private tremorLigado = true;
  /** O quanto o publico esta' animado, de 0 a 1: sobe com o rally comprido. */
  private animo = 0;

  /** As palmas do ponto de jogo: ha' quanto se espera o saque, e quanto falta pra proxima. */
  private readonly palmas = { ha: 0, falta: 0 };

  /** O relogio de saque do quadro anterior, pra o bip tocar uma vez por segundo. */
  private relogioAnterior: number | null = null;

  /**
   * O que a bola da quadra EM FOCO conta pro som. Um objeto so', ligado e
   * desligado no foco (`ligarEventosDaArena`): as outras quadras da praia jogam
   * em silencio, senao seis bolas batendo ao mesmo tempo viram chuva de granizo.
   */
  private readonly ouvinteDaBola: OuvinteDaBola = {
    tocada: (velocidade: number, por: Tocador | null) => {
      // O que o toque foi ja' esta' no Hitter de quem bateu: ele anota antes de
      // mandar a bola. Queimou, o som sai abafado.
      const hitter = (por as { hitter?: { ultimaQualidade: number; ultimaAcao: Acao | null } } | null)?.hitter;
      const limpo = !hitter || hitter.ultimaQualidade >= TOQUE.qualidadeMinima;
      const acao = hitter?.ultimaAcao ?? null;
      this.sentirOGolpe(velocidade, por?.side ?? null, por !== null && por === this.player, limpo, acao);
      if (por && por.side === this.player?.side) this.ultimoDaDupla = por;
      if (acao === 'bloqueio' && this.player && por?.side !== this.player.side) this.fuiBloqueado = true;
      if (this.online) this.online.sons[0]++;
      // Toque novo, lance novo: o rastro mostra so' o que veio depois dele.
      this.gravadorDoLance.zerar();
    },
    quicou: (v: number) => {
      this.sentirOQuique(v);
      if (this.online && intensidadeDoQuique(v) > 0) this.online.sons[1]++;
    },
    redeTocada: () => {
      this.som.rede();
      if (this.online) this.online.sons[2]++;
    },
  };
  /** Publico so' pra depuracao pelo __VOLEI, como o rpk.fps faz. */
  readonly screens = new Screens();

  /** Tudo que precisa de dispose no fim. */
  private descartaveis: Array<{ dispose(): void }> = [];

  private state: GameState = 'menu';
  /** O que o placar esta' mostrando. A hora do dia sai daqui. */
  private readonly placarNaTela: { home: number; away: number; alvo: number } = { home: 0, away: 0, alvo: MATCH.pointsToWin };
  /** O angulo da volta da camera do menu, e onde ela estava no ultimo quadro. */
  private faseDoMenu = -0.5;
  private poseDoMenu: { posicao: THREE.Vector3; giro: THREE.Quaternion } | null = null;
  /** O voo em andamento: de onde saiu, e quanto ja' andou (0 a 1). */
  private voo: { posicao: THREE.Vector3; giro: THREE.Quaternion; t: number } | null = null;
  /** O fim do set, da ultima bola ate' sair da tela do resultado. */
  private festa: Festa | null = null;

  /**
   * O criador aberto: o giro que o jogador pediu, o giro que o boneco ja'
   * fez (anda atras do pedido, pra virar e nao saltar), de onde a camera
   * saiu e quanto do voo ja' foi.
   */
  private criador: {
    giro: number; giroVisto: number; de: PoseDeSaida; t: number; visivelAntes: boolean;
    /** O campo de visao da foto. So' muda numa tela em pe'. */
    campo: number;
    /** O que o criador escondeu da quadra em foco, pra devolver ao fechar. */
    escondidos: THREE.Object3D[];
  } | null = null;
  /** A camera voltando pra volta do menu, do criador ou da festa. */
  private voltaAoMenu: (PoseDeSaida & { t: number }) | null = null;
  private lastTime = 0;
  private lastFrameDt = 0;
  /** A escala de resolucao escolhida nos ajustes. `null` e' o AUTO. */
  private resolucaoFixa: number | null = 1;
  private readonly resolucaoAutomatica = new ResolucaoAutomatica();
  /** O AUTO trocou de escala: vale no proximo quadro, logo antes do desenho. */
  private escalaMudou = false;

  constructor(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, densidadeMaxima()));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    /**
     * PCF, e NAO VSM — e a borda macia sai do `shadow.radius`.
     *
     * A sombra ja' foi VSM, pra amaciar a borda, e o preco nao aparecia em lugar
     * nenhum: o VSM BORRA o mapa inteiro, 2048 x 2048, em dois passes de 16
     * amostras, todo quadro. Medido com o quadro terminado de verdade, era ~90%
     * do tempo de desenho em qualquer cenario — 1010 ms contra 136 ms do PCF no
     * renderizador por software, que exagera o numero mas nao a proporcao.
     *
     * E o motivo de ter ido pro VSM nao valia mais: no r185 o PCF usa o
     * `radius` (cinco amostras num disco, giradas por pixel), e com raio 4 a
     * borda fica igual a' do VSM na camera de jogo. O raio 1 e' que desenhava
     * a sombra de recorte. `PCFSoftShadowMap` continua sem servir: esta'
     * deprecado e cai no PCF sozinho, avisando no console.
     */
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // A anisotropia precisa estar definida ANTES de criar as texturas — elas
    // nascem em construirQuadra, logo abaixo.
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.imagem = new Imagem(this.renderer);
    this.descartaveis.push(this.imagem);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fov,
      window.innerWidth / window.innerHeight,
      CAMERA.near,
      CAMERA.far,
    );

    this.input = new Input(canvas);
    this.toque = new ControleDeToque(this.input);

    /**
     * Monta a praia inteira.
     *
     * Todas as arenas nascem com dois bots e ja' jogando. Uma praia de quadras
     * vazias nao e' mundo aberto, e' um cenario — o que faz o lugar parecer
     * vivo e' ter jogo acontecendo onde voce nao esta'.
     */
    // O chao vem primeiro, e e' UM so' pra praia inteira. Cada quadra desenha
    // o que e' dela: linhas, rede e postes.
    const praia = construirPraia();
    this.scene.add(praia.root);
    this.descartaveis.push(...praia.descartaveis);
    this.praia = praia;

    this.orla = construirOrla();
    this.scene.add(this.orla.raiz);
    this.descartaveis.push(...this.orla.descartaveis);

    // A cupula do ceu cabe dentro do alcance de visao: maior que o `far`, ela
    // seria recortada e o ceu viraria preto.
    this.iluminacao = new Iluminacao(
      this.scene, this.orla, this.imagem, CAMERA.far * 0.9, ehCelular() ? CELULAR.mapaDeSombra : 2048,
    );
    this.descartaveis.push(this.iluminacao);

    for (const lugar of PRAIA) {
      const arena = new Arena(lugar.id, lugar.posicao, lugar.rotacao);
      this.arenas.push(arena);
      this.scene.add(arena.raiz);
      this.descartaveis.push(arena);
      // O publico da praia e' do mundo, entao a quadra so' avisa.
      const quadra = this.arenas.length - 1;
      arena.publicoDeFora = (forca) => {
        if (this.orla.raiz.visible) this.orla.comemorar(quadra, forca);
        else if (this.noGinasio) this.ginasio?.comemorar(forca);
      };
    }

    this.banhista = new Banhista(COLORS.home, this.arenas.map((a) => a.court));
    this.banhista.camera = this.camera;
    this.banhista.input = this.input;
    this.banhista.vestir(this.meuVisual);
    this.banhista.objeto.visible = false;
    this.scene.add(this.banhista.objeto);
    this.descartaveis.push(this.banhista);

    /**
     * O humano entra na primeira quadra, no lado Home.
     *
     * Ele SUBSTITUI o bot que estava ali — a partida daquela arena nao recomeca
     * por causa disso, so' troca de dono. E' o mesmo caminho que um jogador
     * remoto vai usar quando houver rede.
     */
    const minha = this.arenas[0]!;

    this.rig = new CameraRig(this.camera, minha.court, 'home');
    this.entrarNaQuadra(minha, 'home');

    this.ligarTelas();
    this.carregarDicas();
    this.aplicarAjustes();
    this.scene.add(this.rastro.objeto, this.particulas.objeto, this.cauda.objeto);
    this.descartaveis.push(this.particulas, this.cauda);
    this.rig.encaixar();
    this.aquecerShaders();

    // Perder o foco pausa. Um jogo de navegador que continua rodando numa aba
    // escondida devolve o jogador a um ponto que ele nao viu acontecer.
    this.input.onBlur = () => this.pausar();

    window.addEventListener('resize', this.onResize);
    requestAnimationFrame(this.loop);
  }

  /**
   * Compila tudo antes da partida comecar.
   *
   * No three, o shader de um material so' e' compilado quando ele aparece pela
   * primeira vez — e isso trava o quadro. No meio de um rally e' justamente o
   * pior momento. A licao vem do rpk.fps, onde o engasgo aparecia a cada tiro.
   *
   * Renderiza um quadro DE VERDADE, e nao so' `renderer.compile`: aquele nao
   * cobre o shader de sombra nem o envio das geometrias pra GPU.
   *
   * Se voce adicionar material ou geometria novos, eles precisam estar na cena
   * neste ponto — senao o custo volta a cair no meio da partida.
   *
   * Roda de novo quando o ajuste GRAFICOS muda: com e sem o acabamento em HDR
   * os programas sao outros, e o que esta' escondido no menu (areia no ar,
   * cauda, marcadores) so' compilaria no meio do primeiro rally.
   */
  private aquecerShaders(): void {
    // Todo mundo ja' esta' na cena: quadra, rede, postes, bola e os dois
    // atletas. Os marcadores nascem escondidos, entao precisam aparecer aqui —
    // material que nao passa pelo aquecimento compila no meio do rally.
    for (const arena of this.arenas) arena.prepararAquecimento();

    // O banhista tambem: ele nasce escondido, e material escondido nao compila.
    // O primeiro Q do jogador nao pode ser o quadro em que o shader nasce.
    const banhistaVisivel = this.banhista.objeto.visible;
    this.banhista.objeto.visible = true;
    this.rastro.prepararAquecimento();
    this.particulas.prepararAquecimento();
    this.cauda.prepararAquecimento();
    // A orla tambem, mesmo se o cenario de saida nao for a praia: o mar e' um
    // programa proprio, e trocar pra AREIA no menu nao pode travar o quadro.
    const orlaVisivel = this.orla.raiz.visible;
    this.orla.raiz.visible = true;

    this.iluminacao.aplicar();
    // Pelo mesmo caminho do jogo: em HDR os materiais sao outros programas.
    this.imagem.desenhar(this.scene, this.camera);
    this.orla.raiz.visible = orlaVisivel;

    for (const arena of this.arenas) arena.esconderMarcadores();
    this.banhista.objeto.visible = banhistaVisivel;
    this.limparOsEfeitos();
  }

  /** Nada no ar: troca de quadra, volta pro menu, partida nova. */
  private limparOsEfeitos(): void {
    this.rastro.esconder();
    this.particulas.zerar();
    this.cauda.zerar();
    this.impacto.zerar();
    this.animo = 0;
  }

  // ==================================================================
  // telas e estado
  // ==================================================================

  private ligarTelas(): void {
    this.screens.aoJogar = () => { this.desafiado = null; this.comecarAmistoso(); };
    this.screens.aoJogarDeNovo = () => (this.online ? this.recomecarOnline() : this.comecarAmistoso());
    this.screens.aoAbrirJogador = () => this.abrirCriador();
    this.screens.aoVoltarDoJogador = () => this.fecharCriador();
    this.screens.aoMudarJogador = (v) => this.mudarMeuVisual(v);
    this.screens.aoGirarJogador = (r) => { if (this.criador) this.criador.giro += r; };
    this.screens.aoAbrirElenco = () => this.abrirElenco();
    this.screens.aoVoltarDoElenco = () => this.voltarDoElenco();
    this.screens.aoDesafiar = (p) => this.desafiar(p);
    this.screens.aoAbrirCircuito = () => this.abrirCircuito();
    this.screens.aoEscolherEtapa = (etapa) => this.escolherEtapa(etapa);
    this.screens.aoAbandonarTorneio = () => this.abandonarTorneio();
    this.screens.aoJogarPartidaDoCircuito = () => this.comecarPartidaDoCircuito();
    this.screens.aoSeguirNoCircuito = () => this.seguirNoCircuito();
    this.screens.aoVoltarDoCircuito = () => this.voltarDoCircuito();
    this.screens.aoContinuar = () => this.continuar();
    this.screens.aoSair = () => this.sairProMenu();
    this.screens.aoIrProMenu = () => this.menuDepoisDoFim();
    this.screens.aoMudarAjustes = () => this.aplicarAjustes();
    this.screens.aoCriarSala = () => this.abrirSala('anfitriao', gerarCodigo());
    this.screens.aoEntrarNaSala = (codigo) => this.abrirSala('visitante', codigo);
    this.screens.aoCancelarOnline = () => { this.fecharOnline(); this.screens.estadoOnline('escolha'); };
    this.input.definirMapa(this.screens.teclas);
    this.screens.aoMudarTeclas = (mapa) => this.input.definirMapa(mapa);

    /**
     * O som da interface mora aqui, e nao em cada tela: e' uma regra so' pra
     * todo botao de menu. Clique (ou Enter) confirma; o foco andando pelo
     * TECLADO faz um tique — `:focus-visible` e' o que separa o foco de teclado
     * do foco que o clique de mouse tambem da'. Sem isso cada clique soaria
     * duas vezes.
     *
     * Os botoes do controle de toque ficam de fora: cada um ja' vira uma acao
     * de jogo, e um bip de menu em cima do PULAR seria ruido no meio do rally.
     */
    document.addEventListener('click', (e) => {
      const botao = (e.target as Element | null)?.closest?.('button');
      if (botao && !botao.classList.contains('toque-btn')) this.som.ui('confirmar');
    }, { capture: true });
    document.addEventListener('focusin', (e) => {
      const alvo = e.target as Element | null;
      if (alvo instanceof HTMLButtonElement && !alvo.classList.contains('toque-btn') && alvo.matches(':focus-visible')) {
        this.som.ui('mover');
      }
    });
    this.screens.progresso = () => ({ carreira: this.progresso.carreira, torneio: this.progresso.torneio });
    this.screens.meuVisual = () => this.meuVisual;
    this.screens.meuParceiro = () => this.meuParceiro;
    this.screens.aoChamar = (id) => this.chamar(id);

    this.screens.mostrarMenu(true);
    void this.buscarModeloDaQuadra();
    void this.buscarModeloDoAtleta();
  }

  /**
   * Busca o modelo da quadra e aplica, se o cenario ja' estiver escolhido.
   *
   * Falhar aqui nao pode derrubar o jogo: sem rede, sem o arquivo, ou com um
   * glTF quebrado, o que se perde e' um cenario — e o outro continua sendo o
   * que o jogo sempre foi.
   */
  /**
   * Busca o corpo dos atletas e veste todo mundo.
   *
   * Falhar aqui nao derruba o jogo: sem rede ou com o arquivo quebrado, o que
   * se perde e' a aparencia, e a capsula continua jogando o mesmo jogo.
   */
  private async buscarModeloDoAtleta(): Promise<void> {
    try {
      const corpos = await carregarCorpos();
      await this.compilarCorpo(corpos);
      this.corpos = corpos;
      // Uma arena por quadro: vestir a praia inteira de uma vez era um tranco
      // so' no menu, de montar seis corpos e as animacoes deles.
      for (const arena of this.arenas) {
        arena.usarModeloDeAtleta(corpos);
        await proximoQuadro();
      }
      this.banhista.usarModelo(corpos);
      usarCorposNosRetratos(corpos);
    } catch (erro) {
      console.warn('nao deu pra carregar o corpo dos atletas; seguindo de capsula', erro);
      // So' agora a capsula aparece: ate' aqui ninguem tinha corpo nenhum.
      for (const arena of this.arenas) arena.usarModeloDeAtleta(null);
      this.banhista.usarModelo(null);
    }
  }

  /**
   * Compila o shader do corpo ANTES de o corpo entrar em cena.
   *
   * Todo corpo usa o mesmo material, entao e' um programa so' — mas e' o
   * mais pesado do jogo (pele, sombra, nevoa), e compilar trava o quadro em
   * que ele aparece pela primeira vez: era um tranco no menu, bem quando os
   * atletas ganhavam corpo. `compileAsync` compila em paralelo, sem travar,
   * onde o navegador deixa (KHR_parallel_shader_compile); onde nao deixa, o
   * custo fica no primeiro quadro, como antes.
   */
  private async compilarCorpo(corpos: Corpos): Promise<void> {
    // Sem a extensao nao ha' ganho nenhum: seria a mesma compilacao, so' antes.
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    const amostra = corpos.montar(this.meuVisual);
    try {
      await this.renderer.compileAsync(amostra, this.camera, this.scene);
    } catch (erro) {
      console.warn('nao deu pra compilar o corpo antes; compila no primeiro quadro', erro);
    } finally {
      Corpos.descartar(amostra);
    }
  }

  /**
   * Busca o estadio, uma vez, na primeira vez que o cenario for escolhido.
   *
   * Falhar aqui nao derruba nada: sem o arquivo, o cenario ESTADIO e' a quadra
   * de areia de sempre, sem arquibancada em volta. Perde-se a vizinhanca, nao
   * o jogo.
   */
  private async buscarEstadio(): Promise<void> {
    if (this.buscandoEstadio) return;
    this.buscandoEstadio = true;
    try {
      this.modeloDoEstadio = await carregarEstadio();
      this.aplicarCenario();
    } catch (erro) {
      console.warn('nao deu pra carregar o estadio; seguindo sem arquibancada', erro);
    }
  }

  private async buscarModeloDaQuadra(): Promise<void> {
    try {
      this.modeloDaQuadra = await carregarQuadraModelo();
      this.aplicarCenario();
    } catch (erro) {
      console.warn('nao deu pra carregar a quadra de modelo; seguindo na areia', erro);
    }
  }

  /** Poe a pele escolhida em todas as quadras da praia, inclusive as que so' se assiste. */
  private aplicarCenario(): void {
    const naQuadra = this.quadraUnica;

    // A mesma quadra de modelo vale no estadio e no ginasio: eles sao a
    // vizinhanca dela, nao um substituto.
    const molde = naQuadra ? this.modeloDaQuadra?.molde ?? null : null;
    for (const arena of this.arenas) arena.usarModelo(molde);
    this.praia.usarPiso(!naQuadra ? 'areia' : this.noGinasio ? 'ginasio' : 'arena');
    this.particulas.fofo = !naQuadra;

    /**
     * O ceu some so' no ginasio, e sao DUAS perguntas: "uma quadra so'" e
     * "coberto". O estadio e' a primeira sem ser a segunda. Quem pinta fundo,
     * nevoa e luz e' a `Iluminacao`: la' dentro nao ha' hora.
     */
    this.iluminacao.ceu.malha.visible = !this.noGinasio;
    this.iluminacao.fechar(this.noGinasio);
    this.orla.raiz.visible = !naQuadra;

    /**
     * E sobra UMA quadra.
     *
     * Se voce estava na areia na hora da troca, volta pra dentro antes de
     * qualquer outra coisa: sem isto nao ha' "sua quadra", nenhuma arena seria
     * a viva, e o cenario abriria num mundo vazio.
     */
    // O visitante do online nao tem atleta proprio aqui: os dois sao fantoches.
    if (naQuadra && !this.player && this.online?.papel !== 'visitante') this.entrarNaQuadra(this.arenaEmFoco, 'home');

    /**
     * `minhaArena` e' onde o humano esta' — e agora ele pode SAIR dela.
     *
     * Sem o `??`, sair da quadra no cenario de quadra unica zerava a lista de
     * arenas vivas na proxima troca de ajuste: a quadra sumia da tela junto com
     * a partida, e o jogador ficava num estadio vazio.
     */
    const unica = naQuadra ? this.minhaArena ?? this.arenaEmFoco : null;
    this.arenasVivas = unica ? [unica] : [...this.arenas];
    for (const arena of this.arenas) arena.raiz.visible = this.arenasVivas.includes(arena);

    // O refletor da noite e a sombra seguem as quadras vivas: as tres na praia,
    // e so' a sua (com o que esta' em volta) nos lugares de uma quadra so'.
    porPocas(this.arenasVivas.map((a) => a.court.matrix.elements).map((m) => ({ x: m[12]!, z: m[14]! })));
    if (unica) {
      const m = unica.court.matrix.elements;
      const meia = this.noEstadio ? ESTADIO.meiaDaSombra : COURT.length / 2 + COURT.freeZone + 2;
      this.iluminacao.cobrir(_ponto.set(m[12]!, 1.5, m[14]!), meia, meia);
    } else {
      this.iluminacao.cobrir(_ponto.set(0, 1.5, 0), LIMITE_DA_PRAIA.x - 8, COURT.length / 2 + COURT.freeZone + 4);
    }

    /**
     * A arquibancada vai SO' na quadra viva.
     *
     * Um estadio por arena seriam tres bowls de 92 m encaixados um no outro —
     * e as outras duas estao invisiveis de qualquer jeito. Aqui a economia e a
     * imagem querem a mesma coisa.
     */
    const arquibancada = this.noEstadio ? this.modeloDoEstadio?.molde ?? null : null;
    for (const arena of this.arenas) arena.usarEstadio(arena === unica ? arquibancada : null);

    // Pedir o arquivo so' agora: quem nunca abrir o ESTADIO nunca baixa 1,5 MB.
    if (this.noEstadio && !this.modeloDoEstadio) void this.buscarEstadio();

    // O salao anda junto com a quadra viva. Montado na primeira vez que alguem
    // escolhe: quem so' joga na praia nao paga por ele.
    if (this.noGinasio && !this.ginasio) {
      this.ginasio = construirGinasio();
      this.scene.add(this.ginasio.raiz);
      this.descartaveis.push(this.ginasio);
    }
    if (this.ginasio) {
      this.ginasio.raiz.visible = this.noGinasio;
      if (unica) this.ginasio.raiz.position.setFromMatrixPosition(unica.court.matrix);
      this.escreverNaParede();
    }

    // Onde da' pra andar depois de sair da quadra: na praia, a caixa das tres;
    // nos lugares cobertos, por dentro do anel de placas.
    this.banhista.limite = !naQuadra ? LIMITE_DA_PRAIA : { x: ESTADIO.passeio.x, z: ESTADIO.passeio.z };

    // A arquibancada e as placas da praia so' existem na praia.
    this.banhista.obstaculos = naQuadra ? [] : this.orla.obstaculos;

    // A legenda esconde as teclas da praia: tecla que nao faz nada na tela e'
    // pior do que tecla nenhuma.
    document.body.classList.toggle('cenario-quadra', naQuadra);
  }

  private aplicarAjustes(): void {
    /**
     * A dificuldade vale pra todos os bots da praia, inclusive os das quadras
     * que o jogador so' assiste — MENOS os que sao um personagem.
     *
     * Personagem joga com a ficha dele. Antes de existir esta excecao, a forca
     * do adversario do circuito tinha que ser aplicada DEPOIS de
     * `comecarPartida`, porque esta funcao, chamada por ela, devolvia todo bot
     * a' dificuldade do menu — e a ordem errada jogava o torneio inteiro no
     * nivel do amistoso sem ninguem notar. Agora a ordem nao importa.
     */
    this.acertarOFormato();
    for (const arena of this.arenas) {
      for (const atleta of arena.atletas) {
        if (atleta instanceof AIPlayer && !atleta.personagem) atleta.definirHabilidade(this.habilidadeDoMenu);
      }
    }
    this.aplicarCenario();
    this.som.definirVolume(volumeDoNivel(this.screens.ajustes.som));
    const dicas = this.screens.ajustes.dicas === 'sim';
    // Religar as dicas e' pedir pra ve-las de novo: a lista das vistas zera.
    if (dicas && !this.dicasLigadas) this.esquecerDicas();
    this.dicasLigadas = dicas;
    const resolucao = this.screens.ajustes.resolucao;
    const fixa = resolucao === 'auto' ? null : resolucao;
    // Ligar o AUTO parte da escala que estava valendo, e nao do zero.
    if (fixa === null && this.resolucaoFixa !== null) this.resolucaoAutomatica.reiniciar(this.resolucaoFixa);
    this.resolucaoFixa = fixa;
    // Sem placa de video, cada passe a mais e' a tela inteira feita na mao.
    const graficos = this.screens.ajustes.graficos;
    const estava = this.imagem.ligada;
    this.imagem.definir(graficos === 'alto' || (graficos === 'auto' && !ehCelular() && !detectRenderer().software));
    this.tremorLigado = this.screens.ajustes.tremor === 'sim';
    this.acertarAHora(true);
    this.onResize();
    if (this.imagem.ligada !== estava && this.particulas.objeto.parent) this.aquecerShaders();
  }

  /**
   * Duplas ou um contra um, em todas as quadras. Barato quando nada mudou.
   *
   * Online e' sempre um contra um: o mundo e' de dois navegadores, e sao dois
   * jogadores. E no celular so' a SUA quadra tem quatro: as do lado custam o mesmo
   * que ela, e ninguem esta' olhando pra elas.
   */
  private acertarOFormato(): void {
    const dupla = this.screens.ajustes.formato === 'dupla' && !this.online?.jogando;
    const minha = this.minhaArena ?? this.arenaEmFoco;
    for (const arena of this.arenas) {
      arena.usarDupla(dupla && (arena === minha || !ehCelular()));
      this.chamarOsParceiros(arena);
    }
  }

  /**
   * O segundo de cada lado, de acordo com o primeiro. Chamar sempre que o primeiro
   * vira outra pessoa, e antes do `focar`: o placar le' os dois.
   */
  private chamarOsParceiros(arena: Arena): void {
    for (const lado of ['home', 'away'] as const) {
      const segundo = arena.segundo(lado);
      if (!segundo) continue;
      const primeiro = arena[lado];
      const quem = primeiro === this.player ? this.meuParceiro
        : primeiro instanceof AIPlayer && primeiro.personagem ? ajudanteDe(primeiro.personagem) : null;
      segundo.assumir(quem, this.habilidadeDoMenu);
    }
    arena.uniformizar();
  }

  /** Quem joga com voce: no circuito, quem se inscreveu com voce no torneio. */
  private get meuParceiro(): Personagem {
    if (this.modo === 'circuito') return parceiroPorId(this.progresso.torneio?.parceiro ?? null);
    // Desafiou justo quem joga com voce: ele vai pro outro lado, e vem a de sempre.
    const id = this.parceiroEscolhido;
    return parceiroPorId(id === this.desafiado?.id ? null : id);
  }

  /** JOGAR JUNTO, na ficha. Null volta pra parceira de sempre. */
  private chamar(id: string | null): void {
    this.parceiroEscolhido = id;
    guardarParceiro(this.armazem, id);
    const arena = this.minhaArena;
    if (!arena) return;
    this.chamarOsParceiros(arena);
    this.focar(arena);
  }

  /**
   * Pra que hora o ceu tem que ir: a do ajuste (ou da etapa), ou a que o placar
   * diz. Chamado quando uma das duas coisas muda, e nao todo quadro.
   */
  private acertarAHora(jaAgora = false): void {
    const pedida = this.horaForcada ?? this.screens.ajustes.hora;
    if (pedida !== 'placar') {
      this.iluminacao.irPara(HORAS.indexOf(pedida), true);
      return;
    }
    // O placar da TELA, e nao o da partida: no visitante do online quem sabe os
    // pontos e' a foto que chegou.
    const { home, away, alvo } = this.placarNaTela;
    this.iluminacao.irPara(this.state === 'menu' ? 1 : horaDoPlacar(home, away, alvo), jaAgora);
  }

  private comecarPartida(): void {
    deitarATela();
    this.sairDaFesta();
    this.screens.mostrarMenu(false);
    this.screens.esconderFim();
    this.hud.mostrar(true);
    // Partida nova comeca com o poder cheio: herdar a barra gasta do set
    // anterior e' punir por uma partida que ja' acabou.
    this.tempo.zerar();
    this.limparOsEfeitos();

    this.aplicarAjustes();

    /**
     * A minha quadra comeca do zero. As outras so' se ainda nao comecaram.
     *
     * Da' pra chegar aqui duas vezes — "jogar de novo" depois do fim do set
     * passa por este mesmo caminho. Zerar tudo ali jogaria no lixo as partidas
     * das outras quadras, que estao no meio do set e nao tem nada com isso: o
     * jogador voltaria pra uma praia inteira em 0 a 0, como se o mundo
     * existisse so' quando ele joga.
     */
    const minha = this.minhaArena;
    /**
     * O tamanho do set e' escolha do AMISTOSO, e vale so' na sua quadra. O
     * circuito e' sempre de 15 (a rampa de dificuldade foi medida assim, e um
     * torneio de sets de 7 viraria sorteio), e as quadras de bots tambem.
     */
    this.pontosPerdidos = 0;
    if (minha) {
      minha.match.pontosParaVencer = this.modo !== 'circuito' ? this.screens.ajustes.pontos : MATCH.pointsToWin;
    }
    for (const arena of this.arenasVivas) {
      if (arena === minha || arena.match.estadoAtual === 'parada') arena.match.comecar();
    }
    this.state = 'playing';
    this.acertarAHora(true);
  }

  private pausar(): void {
    if (this.state !== 'playing' || this.festa) return;
    this.state = 'paused';
    this.screens.mostrarPausa(true, this.placarDaPausa());
    // Sem cursor nao se clica em "continuar".
    this.input.destravarPonteiro();
  }

  private continuar(): void {
    if (this.state !== 'paused') return;
    this.screens.mostrarPausa(false);
    // Zera o relogio: senao o primeiro quadro depois da pausa vem com o dt de
    // todo o tempo parado, e o clamp de 1/20 ainda seria um salto feio.
    this.lastTime = performance.now();
    this.state = 'playing';
  }

  private sairProMenu(): void {
    /**
     * No circuito, sair no meio da partida e' DESISTIR, e desistir e' perder.
     *
     * Sem isso, pausar e sair toda vez que o placar apertasse deixaria o
     * jogador repetir a partida ate' ganhar. O botao avisa antes — ver
     * `Screens.rotuloDeSair`.
     */
    const arena = this.minhaArena;
    if (this.modo === 'circuito' && this.adversario && this.progresso.torneio && arena && this.player) {
      const dele = oposto(this.player.side);
      arena.match.encerrar(dele);
      arena.reagirAoPonto({ lado: dele, motivo: 'BOLA NO CHAO', destaque: null, virada: null }, true);
      this.terminarPartida(false);
      // Quem desistiu nao espera a festa do outro.
      this.pularAFesta();
      return;
    }

    this.sairDaFesta(true);
    if (this.online) this.fecharOnline();

    this.screens.mostrarPausa(false);
    this.screens.esconderFim();
    this.hud.mostrar(false);
    this.limparOsEfeitos();
    this.screens.mostrarMenu(true);
    this.state = 'menu';
    this.acertarAHora(true);
  }

  /** O placar que a pausa mostra. Quem esta' na areia nao tem placar. */
  private placarDaPausa(): PlacarDaPausa | null {
    const arena = this.minhaArena;
    if (!arena || !this.player) return null;
    const { voce, ele } = this.placarDoCircuito();
    const t = this.progresso.torneio;
    const rotulo = this.modo === 'circuito' && t
      ? `${DEFINICAO[t.etapa].nome} · ${NOMES_DAS_RODADAS[t.rodada]}`
      : 'AMISTOSO';
    return { voce, ele, adversario: this.oponenteNa(arena)?.nome ?? 'CPU', rotulo };
  }

  /** MENU PRINCIPAL no fim do amistoso. No circuito o botao nem aparece. */
  private menuDepoisDoFim(): void {
    if (this.state !== 'over' || this.modo === 'circuito') return;
    // (no online, `sairProMenu` fecha a sala)
    this.sairProMenu();
  }

  /**
   * O set acabou. O resultado se decide, se salva e se manda AGORA: quem fechar a
   * pagina no meio da festa nao perde nada. A tela dele e' que espera.
   */
  private terminarPartida(venceu: boolean): void {
    const arena = this.minhaArena;
    const eu = this.player;
    if (!arena || !eu || this.festa) return;

    const { voce, ele } = this.placarDoCircuito();
    const numeros = arena.match.numeros;
    const dele = oposto(eu.side);
    const r = this.resultado(venceu, eu, arena[dele], { voce, ele }, numeros[eu.side], numeros[dele]);
    let mostrar = (): void => this.screens.mostrarFim(r);

    if (this.modo === 'circuito') {
      const saida = this.registrarNoCircuito(venceu, voce, ele);
      if (saida) mostrar = () => this.screens.mostrarFimDoCircuito(r, saida.desfecho, saida.etapa);
    } else if (this.online?.jogando) {
      const { home, away } = arena.match.placar;
      this.online.conexao.enviar({
        tipo: 'fim', vencedor: venceu ? eu.side : dele, placar: [home, away],
        numeros: [numerosParaFio(numeros.home), numerosParaFio(numeros.away)],
      });
    }
    this.comecarAFesta(venceu, arena, eu, mostrar);
  }

  /** O que a tela do fim mostra, do SEU lado, e nao casa x fora: na praia da' pra entrar pelo lado de la'. */
  private resultado(
    venceu: boolean, eu: Athlete, ele: Athlete, pontos: { voce: number; ele: number },
    meus: NumerosDeUmLado, dele: NumerosDeUmLado,
  ): ResultadoDoFim {
    return {
      venceu,
      rotulo: this.online ? 'ONLINE' : 'AMISTOSO',
      eu: ladoDoPlacar(eu),
      ele: ladoDoPlacar(ele),
      pontos,
      linhas: linhasDoFim(meus, dele),
      // No online, so' quem criou a sala recomeca: a partida mora no computador dele.
      podeRepetir: this.online?.papel !== 'visitante',
    };
  }

  // ==================================================================
  // a festa — ver core/festa.ts
  // ==================================================================

  /**
   * Da ultima bola ate' a tela do resultado: o lance em camera lenta, a camera
   * indo ate' voce, o papel picado. O `state` continua 'playing' ate' a tela abrir;
   * depois o mundo segue andando atras dela, com quem ganhou ainda pulando.
   */
  private comecarAFesta(venceu: boolean, arena: Arena, eu: Athlete, mostrar: () => void): void {
    // No online o jogo corre por tras da pausa, e o fim do set fecha ela.
    if (this.state === 'paused') this.screens.mostrarPausa(false);
    this.state = 'playing';
    this.voo = null;
    this.festa = { t: 0, venceu, arena, eu, mostrar, voo: null, papel: FESTA.entrePapeis };
    document.body.classList.add('festa');
    // O corpo agora e' da festa (`conduzirAFesta`). O do outro navegador tambem para de ler tecla.
    if (this.player) this.player.input = null;
    if (this.online?.remoto) this.online.remoto.input = null;
    // No online o mundo e' dos dois: a camera lenta fica de fora, como a congelada.
    if (!this.online) this.impacto.arrastar(IMPACTO.ultimoPonto.escala, IMPACTO.ultimoPonto.duracao);
  }

  /** O corpo na festa: parado, virado pra camera se ganhou, pra rede se perdeu. Antes da quadra andar. */
  private conduzirAFesta(f: Festa, dt: number): void {
    const m = f.eu.motor;
    m.moverPara(_daFesta.set(0, 0, 0));
    if (!f.venceu) m.encarar(f.arena.court.direcaoParaRede(f.eu.side, _daFesta));
    else if (f.voo) {
      f.arena.court.paraMundo(this.enquadrarAFesta(f, f.voo.angulo), _daFesta);
      m.encarar(_daFesta.sub(m.posicao));
    }
    f.eu.festejar(dt);
  }

  /** A camera da festa e o alvo dela, no espaco da quadra. Devolve a camera (`_daFesta`). */
  private enquadrarAFesta(f: Festa, angulo: number): THREE.Vector3 {
    f.arena.court.paraLocal(f.eu.motor.posicao, _noQuadro);
    cameraDaFesta(_noQuadro, angulo, CAMERA.fov, this.camera.aspect, _daFesta, _alvoDaFesta);
    return _daFesta;
  }

  /** Um quadro da festa, depois do `rig`: daqui pra frente a camera e' esta. */
  private andarAFesta(f: Festa, dt: number): void {
    const antes = f.t;
    f.t += dt;
    const { arena, eu } = f;
    const c = arena.court;
    const dono = f.venceu ? eu : arena[oposto(eu.side)];

    if (antes < FESTA.camera && f.t >= FESTA.camera) {
      const ele = c.paraLocal(arena[oposto(eu.side)].motor.posicao, _alvoDaFesta);
      const angulo = anguloDaFesta(c.paraLocal(eu.motor.posicao, _daFesta), ele, this.camera.aspect);
      f.voo = { posicao: this.camera.position.clone(), giro: this.camera.quaternion.clone(), angulo };
      this.rastro.esconder();
      this.som.fim(f.venceu);
      this.som.torcida(f.venceu ? 1 : 0.6);
      this.soltarPapel(dono, FESTA.papeis);
    }
    if (!f.voo) return;

    f.papel -= dt;
    if (f.papel <= 0) {
      f.papel += FESTA.entrePapeis;
      this.soltarPapel(dono, FESTA.papeisDepois);
    }

    const vai = POUCO_MOVIMENTO ? 0 : Math.sin((f.t - FESTA.camera) * FESTA.ritmo) * FESTA.balanco;
    c.paraMundo(this.enquadrarAFesta(f, f.voo.angulo + vai), this.camera.position);
    this.camera.lookAt(c.paraMundo(_alvoDaFesta, _alvoDaFesta));
    const e = POUCO_MOVIMENTO ? 1 : vooDaFesta(f.t);
    if (e < 1) {
      _giroDoVoo.copy(this.camera.quaternion);
      this.camera.position.lerpVectors(f.voo.posicao, _destinoDoVoo.copy(this.camera.position), e);
      this.camera.quaternion.slerpQuaternions(f.voo.giro, _giroDoVoo, e);
    }

    if (f.t >= FESTA.tela || (f.t >= FESTA.daPraPular && this.pediuPraPular)) this.abrirOResultado();
  }

  private soltarPapel(dono: Athlete, quantos: number): void {
    const { x, z } = dono.motor.posicao;
    this.particulas.papel(x, z, FESTA.chuva, FESTA.chuva, quantos, [ladoDoPlacar(dono).cor, ...PAPEIS]);
  }

  /** Qualquer botao que se aperta quando se quer que algo ande logo. */
  private get pediuPraPular(): boolean {
    const i = this.input;
    return i.wasPressed('Escape') || i.wasPressed('Enter') || i.wasPressed('Space') || i.wasPressed('KeyE')
      || i.wasMousePressed(0);
  }

  private abrirOResultado(): void {
    if (!this.festa || this.state !== 'playing') return;
    this.state = 'over';
    this.festa.mostrar();
  }

  /** Direto pro resultado, com a camera ja' la'. */
  private pularAFesta(): void {
    const f = this.festa;
    if (!f) return;
    this.impacto.zerar();
    f.t = FESTA.camera - 1e-3;
    this.andarAFesta(f, FESTA.viagem);
    this.abrirOResultado();
  }

  /** O corpo volta a ser seu, e a camera sai de onde esta': pro jogo, ou pra volta do menu. */
  private sairDaFesta(proMenu = false): void {
    const f = this.festa;
    if (!f) return;
    this.festa = null;
    document.body.classList.remove('festa');
    if (this.player) this.player.input = this.input;
    if (this.online?.remoto) this.online.remoto.input = this.online.entrada;

    const pose = { posicao: this.camera.position.clone(), giro: this.camera.quaternion.clone() };
    if (!proMenu) {
      this.poseDoMenu = pose;
      return;
    }
    // Atras do menu o mundo para: ninguem pode ficar pendurado no meio de um pulo.
    f.arena.recompor();
    this.voltaAoMenu = { ...pose, campo: this.camera.fov, t: 0 };
  }

  // ==================================================================
  // circuito
  // ==================================================================

  private salvarProgresso(): void {
    guardar(this.armazem, this.progresso);
  }

  /** O placar visto do SEU lado — voce pode estar em casa ou fora. */
  private placarDoCircuito(): { voce: number; ele: number } {
    const p = this.minhaArena?.match.placar ?? { home: 0, away: 0 };
    const emCasa = (this.player?.side ?? 'home') === 'home';
    return emCasa ? { voce: p.home, ele: p.away } : { voce: p.away, ele: p.home };
  }

  private comecarAmistoso(): void {
    this.sairDoModoCircuito();

    // Desafio e' um jogo contra ALGUEM: voce tem que estar numa quadra, e nao
    // assistindo da areia. O amistoso de sempre deixa voce onde estiver.
    if (this.desafiado && !this.player) this.entrarNaQuadra(this.arenaEmFoco, 'home');

    this.comecarPartida();

    const arena = this.minhaArena;
    if (!arena) {
      this.focar(this.arenaEmFoco);
      return;
    }
    if (this.desafiado) this.oponenteNa(arena)?.assumir(this.desafiado, this.habilidadeDoMenu);
    this.chamarOsParceiros(arena);

    /**
     * O HUD so' le' nome no FOCO, e nao a cada quadro.
     *
     * `sairDoModoCircuito` ja' devolveu os bots a "CPU", mas o placar da tela
     * continuava escrito com o ultimo adversario do torneio — o estado certo e
     * o HUD errado, que e' o pior tipo de defeito: o teste do estado passa.
     */
    this.focar(arena);
    this.voarDoMenu();
  }

  // ==================================================================
  // online — ver src/online/protocolo.ts
  // ==================================================================

  /**
   * Onde fica o servidor de salas. Em desenvolvimento, `?salas=ws://...` na
   * URL aponta pra um servidor local (`npx wrangler dev` em `servidor/`).
   */
  private get servidorDeSalas(): string {
    if (import.meta.env.DEV) {
      const local = new URLSearchParams(location.search).get('salas');
      if (local) return local;
    }
    return ONLINE.servidor;
  }

  private abrirSala(papel: Papel, codigo: string): void {
    // Ja' aqui: a partida comeca quando o outro chega, e ai' nao ha' toque nenhum.
    deitarATela();
    this.fecharOnline();
    const conexao = new Conexao(this.servidorDeSalas, codigo, papel);
    this.online = {
      papel, conexao, codigo, jogando: false, visualDoOutro: null,
      entrada: null, remoto: null, desdeAFoto: 0, sons: [0, 0, 0], eco: -1,
      fotos: new BufferDeFotos(), relogio: new RelogioDoAnfitriao(), colocacaoVista: -1,
      toquesVistos: 0, carga: 0, carregando: false, soltaPrimeiro: false, sacava: false, baseDaBola: null, erroDaBola: new THREE.Vector3(),
      comando: comandoParado(), desdeOComando: 0,
      comandoMudou: false, sonsVistos: null, placarVisto: '', saqueVisto: '', estadoVisto: '', intervaloHa: 0, bolaVista: true, mira: null,
    };
    this.screens.estadoOnline('esperando', codigo, papel === 'anfitriao'
      ? 'Mande este codigo pro seu amigo. A partida comeca quando ele entrar.'
      : 'Entrando na sala...');
    conexao.aoReceber = (m) => this.receberOnline(m);
    conexao.aoFechar = (motivo) => this.quedaOnline(motivo === 'erro'
      ? 'Nao deu pra falar com o servidor de salas. Confira a internet e tente de novo.'
      : 'A conexao caiu.');
  }

  private receberOnline(m: Mensagem): void {
    const o = this.online;
    if (!o) return;
    switch (m.tipo) {
      case 'chegou':
        // Os dois estao na sala: cada um se apresenta. Quem cria manda junto o
        // cenario, que vale pros dois (o tamanho da partida vai nas fotos).
        o.conexao.enviar({
          tipo: 'ola', versao: VERSAO, visual: this.meuVisual,
          ...(o.papel === 'anfitriao' ? { cenario: this.cenarioAtivo } : {}),
        });
        if (o.papel === 'visitante') this.screens.estadoOnline('esperando', o.codigo, 'Na sala. Comecando...');
        break;
      case 'ola':
        if (o.jogando) break;
        if (m.versao !== VERSAO) {
          this.quedaOnline('Voces estao com versoes diferentes do jogo. Recarreguem a pagina e tentem de novo.');
          break;
        }
        o.visualDoOutro = lerVisual(m.visual);
        if (o.papel === 'anfitriao') this.comecarComoAnfitriao();
        else this.comecarComoVisitante(m.cenario);
        break;
      case 'comando': {
        o.entrada?.receber(m.comando);
        o.eco = m.comando.tc;
        // O corpo do visitante e' dele: anda la', na hora, e aqui so' se poe
        // onde ele disse. Corpo de ANTES de a partida colocar o atleta num
        // lugar (saque, fim de ponto) nao vale — desfaria a colocacao.
        const r = o.remoto;
        const arena = this.minhaArena;
        if (r && arena && m.comando.c && m.comando.cc === r.motor.colocacoes) {
          aplicarCorpo(m.comando.c, r, arena.court);
          r.motor.prenderNaArea();
        }
        break;
      }
      case 'foto': {
        if (o.papel !== 'visitante') break;
        o.fotos.inserir(m.foto);
        const agora = performance.now() / 1000;
        o.relogio.aoReceberFoto(m.foto.t, agora);
        if (m.foto.ec >= 0) o.relogio.aoReceberEco(m.foto.ec, agora);
        break;
      }
      case 'ponto':
        if (o.papel !== 'visitante') break;
        this.pontoDoOnline({
          // O protocolo ja' conferiu os textos (`lerMensagem`).
          lado: m.lado, motivo: m.motivo as MotivoDoPonto, destaque: m.destaque as Destaque | null, virada: lerVirada(m.virada),
        });
        break;
      case 'fim': {
        if (o.papel !== 'visitante' || this.festa) break;
        const { home, away } = this.arenaEmFoco;
        const r = this.resultado(
          m.vencedor === 'away', away, home, { voce: m.placar[1], ele: m.placar[0] },
          numerosDoFio(m.numeros[1]), numerosDoFio(m.numeros[0]),
        );
        this.comecarAFesta(r.venceu, this.arenaEmFoco, away, () => this.screens.mostrarFim(r));
        break;
      }
      case 'recomecar':
        if (o.papel !== 'visitante') break;
        this.sairDaFesta();
        this.screens.esconderFim();
        this.screens.mostrarPausa(false);
        o.fotos.zerar();
        o.relogio = new RelogioDoAnfitriao();
        o.baseDaBola = null;
        o.placarVisto = '';
        o.saqueVisto = '';
        this.state = 'playing';
        this.voarDoMenu();
        break;
      case 'saiu':
        this.quedaOnline('O outro jogador saiu da partida.');
        break;
      case 'cheia':
        this.quedaOnline('Essa sala ja tem dois jogadores.');
        break;
      case 'semSala':
        this.quedaOnline('Nao existe sala com esse codigo. Confira as letras com quem criou.');
        break;
    }
  }

  /**
   * Quem criou a sala joga como sempre, do lado de casa — e do outro lado da
   * rede entra um `Human` comandado pela rede (`EntradaRemota`), no lugar do bot.
   */
  private comecarComoAnfitriao(): void {
    const o = this.online!;
    this.sairDoModoCircuito();
    this.modo = 'online';
    // Quem cria joga em casa: se estava do outro lado, troca de lado.
    if (this.player && this.player.side !== 'home') this.devolverAoBot();
    if (!this.player) this.entrarNaQuadra(this.arenaEmFoco, 'home');
    const arena = this.minhaArena;
    if (!arena) { this.quedaOnline('Nao deu pra montar a quadra.'); return; }

    arena.usarDupla(false);
    const entrada = new EntradaRemota(arena.court);
    const remoto = new Human(NOME_DO_AMIGO, 'away', COLORS.away, arena.court, arena.ball, arena.rally);
    remoto.input = entrada;
    remoto.remoto = entrada;
    remoto.folgaDoBuffer = ONLINE.folgaDoToqueRemoto;
    remoto.vestir(uniformeDeVisitante(o.visualDoOutro, this.meuVisual));
    arena.ocupar('away', remoto);
    o.entrada = entrada;
    o.remoto = remoto;
    o.jogando = true;
    document.body.classList.add('online');

    this.comecarPartida();
    this.focar(arena);
    this.voarDoMenu();
  }

  /** Jogar de novo, no fim: so' quem criou a sala recomeca (a partida e' dele). */
  private recomecarOnline(): void {
    const o = this.online;
    if (!o?.jogando || o.papel !== 'anfitriao') return;
    o.conexao.enviar({ tipo: 'recomecar' });
    this.comecarPartida();
    const arena = this.minhaArena;
    if (arena) this.focar(arena);
    this.voarDoMenu();
  }

  /** O visitante ficou sabendo de um ponto: a faixa, o som, e os dois corpos. */
  private pontoDoOnline(p: Ponto): void {
    this.anunciarOPonto(p, p.lado === 'home' ? NOME_DO_AMIGO : MEU_NOME, p.lado === 'away');
    this.arenaEmFoco.reagirAoPonto(p, p.virada === 'FIM DE JOGO');
  }

  /** O anfitriao, a cada quadro: solta as teclas remotas lidas e manda a foto. */
  private atualizarAnfitriao(dt: number): void {
    const o = this.online!;
    if (o.papel !== 'anfitriao') return;
    o.entrada?.fimDoQuadro();
    // Acumula e desconta, em vez de zerar: zerando, a 60 qps metade das fotos
    // saia no terceiro quadro e o ritmo real caia pra uns 24 por segundo.
    const periodo = 1 / ONLINE.fotosPorSegundo;
    o.desdeAFoto += dt;
    if (o.desdeAFoto < periodo) return;
    o.desdeAFoto = Math.min(o.desdeAFoto - periodo, periodo);

    const arena = this.minhaArena;
    const r = o.remoto;
    if (!arena || !r) return;
    const c = arena.court;
    const b = arena.ball;
    const m = arena.match;
    c.paraLocal(b.posicao, _vOnline);
    _dirOnline.copy(b.velocidade).applyQuaternion(c.quaternionInv);
    o.conexao.enviar({
      tipo: 'foto',
      foto: {
        t: performance.now() / 1000,
        b: [_vOnline.x, _vOnline.y, _vOnline.z],
        bv: [_dirOnline.x, _dirOnline.y, _dirOnline.z],
        bp: b.presa,
        home: fotografarAtleta(arena.home, c),
        away: fotografarAtleta(arena.away, c),
        pl: [m.placar.home, m.placar.away],
        sq: m.quemSaca,
        e: m.estadoAtual,
        rs: m.segundosParaSacar,
        ec: o.eco,
        sn: [o.sons[0], o.sons[1], o.sons[2]],
        pv: m.pontosParaVencer,
        tl: [m.toquesDoLado('home'), m.toquesDoLado('away')],
      },
    });
  }

  /**
   * Quem entrou na sala nao simula nada: os dois atletas viram fantoches e a
   * bola fica parada esperando as fotos. A camera e' a de jogo, do lado de la'.
   */
  private comecarComoVisitante(cenario: string | undefined): void {
    const o = this.online!;
    this.sairDoModoCircuito();
    this.modo = 'online';
    if (cenario === 'areia' || cenario === 'quadra' || cenario === 'estadio') this.cenarioForcado = cenario;
    // Quem entra numa sala nao tem atleta proprio: os dois sao fantoches.
    if (this.player) this.devolverAoBot();
    o.jogando = true;
    document.body.classList.add('online');

    this.screens.mostrarMenu(false);
    this.screens.esconderFim();
    this.hud.mostrar(true);
    this.tempo.zerar();
    this.aplicarAjustes();

    const arena = this.arenaEmFoco;
    const dele = new Fantoche(NOME_DO_AMIGO, 'home', COLORS.home, arena.court, arena.ball, arena.rally);
    dele.vestir(o.visualDoOutro);
    const meu = new Fantoche(MEU_NOME, 'away', COLORS.away, arena.court, arena.ball, arena.rally);
    meu.vestir(uniformeDeVisitante(this.meuVisual, o.visualDoOutro));
    arena.ocupar('home', dele);
    arena.ocupar('away', meu);
    arena.ball.soltar();
    arena.esconderMarcadores();
    this.banhista.objeto.visible = false;

    this.focar(arena);
    this.rig.jogar(arena.court, 'away', meu.objeto, arena.ball.mesh);
    this.input.destravarPonteiro();
    this.state = 'playing';
    this.voarDoMenu();
  }

  /**
   * Quem entrou na sala, a cada quadro.
   *
   * Tres relogios convivem aqui, e e' isso que tira a rede do caminho de cada
   * tecla:
   *
   * - o SEU atleta anda agora, no motor daqui (`pilotar`), e vai no comando;
   * - a BOLA e' desenhada onde vai estar quando o seu toque chegar la'
   *   (`desenharBola`): a ida e volta medida, a mesma conta de voo do anfitriao;
   * - o atleta DO OUTRO, o placar e os sons vem das fotos, um pouco no passado
   *   (`relogio.atraso`), interpolados — o outro e' o unico que a gente nao
   *   tem como adivinhar.
   */
  private atualizarVisitante(dt: number): void {
    const o = this.online!;
    const arena = this.arenaEmFoco;
    // As outras quadras da praia seguem com os bots delas; a sua e' do anfitriao.
    for (const a of this.arenasVivas) if (a !== arena) a.update(dt);

    const agora = performance.now() / 1000;
    const ultima = o.fotos.ultima;
    const foto = o.relogio.pronto ? o.fotos.amostrar(o.relogio.instanteDoDesenho(agora)) : null;
    if (foto) this.aplicarFoto(foto, arena);
    if (ultima) this.seguirAPartida(ultima, arena, dt);
    if (this.festa) {
      this.conduzirAFesta(this.festa, dt);
      arena.away.motor.update(dt);
    } else this.pilotar(dt, arena);
    arena.home.update(dt);
    arena.away.update(dt);
    if (ultima) this.desenharBola(dt, agora, ultima, foto, arena);
    arena.ball.desenhar(dt);
    // So' o tremor: o tempo do mundo e' do anfitriao, e nao para aqui.
    this.impacto.passo(dt);

    this.enviarComando(dt, arena);
    this.barraDoVisitante();
    const meu = arena.away;
    const vale = meu.sacando || arena.court.ladoDe(arena.ball.posicao) === 'away';
    if (this.festa) arena.esconderMarcadores();
    else arena.marcadoresDeFora(ultima?.e !== 'rally' || ultima.bp, vale ? o.mira : null, o.carregando ? o.carga / ATAQUE.cargaMaxima : 0);
    this.rig.update(dt);
    if (this.festa) this.andarAFesta(this.festa, dt);
    const parada = ultima?.bp !== false || o.intervaloHa > INTERVALO.reacao;
    this.sentirOChao(dt, dt, arena, parada, ultima?.e === 'rally');
  }

  /** O que vem do passado, interpolado: o atleta do outro, o placar, o saque, os sons. */
  private aplicarFoto(f: Foto, arena: Arena): void {
    const o = this.online!;
    aplicarAtleta(f.home, arena.home, arena.court);

    const placar = `${f.pl[0]}:${f.pl[1]}:${f.pv}`;
    if (placar !== o.placarVisto) {
      o.placarVisto = placar;
      this.mostrarPlacar(f.pl[0], f.pl[1], f.pv);
    }
    if (f.sq !== o.saqueVisto) {
      o.saqueVisto = f.sq;
      this.hud.saque(f.sq, f.sq === 'away');
    }
    const comABola = f.e === 'rally' ? arena.court.ladoDe(arena.ball.posicao) : null;
    this.hud.toques(comABola, comABola ? f.tl[comABola === 'home' ? 0 : 1] : 0);
    const relogio = f.e === 'esperandoSaque' ? f.rs : null;
    this.hud.relogioDoSaque(relogio);
    const bip = arena.away.sacando ? bipDoSaque(this.relogioAnterior, relogio) : null;
    if (bip !== null) this.som.bip(bip === 1);
    this.relogioAnterior = relogio;
    this.hud.tempo(-1, false);

    // O som segue os contadores do anfitriao: subiu, aconteceu.
    if (o.sonsVistos) {
      if (f.sn[0] > o.sonsVistos[0]) {
        // Quem bateu e' quem tem um toque a mais. Pelo lado da bola nao da': no
        // bloqueio ela esta' em cima da rede.
        const meu = f.away[A.toques]! > o.toquesVistos;
        const v = meu ? f.away : f.home;
        this.sentirOGolpe(
          v[A.velocidade]!, meu ? 'away' : 'home', meu, v[A.qualidade]! >= TOQUE.qualidadeMinima, ACOES[v[A.acao]!] ?? null,
        );
      }
      if (f.sn[1] > o.sonsVistos[1]) this.sentirOQuique(Math.abs(f.bv[1]) / SURFACE.sand.restitution);
      if (f.sn[2] > o.sonsVistos[2]) this.som.rede();
    }
    o.sonsVistos = [f.sn[0], f.sn[1], f.sn[2]];
    o.toquesVistos = f.away[A.toques]!;
  }

  /**
   * O que a partida decide sobre o MEU atleta, pela foto mais nova: se saco,
   * quantos toques, que gesto. O corpo e' meu — com uma excecao: quando a
   * partida me COLOCA num lugar (saque, fim de ponto), eu vou pra la'.
   */
  private seguirAPartida(ultima: Foto, arena: Arena, dt: number): void {
    const o = this.online!;
    const meu = arena.away;
    const v = ultima.away;
    const primeira = o.colocacaoVista < 0;
    if (v[A.colocado] !== o.colocacaoVista) {
      aplicarAtleta(v, meu, arena.court);
      o.colocacaoVista = v[A.colocado]!;
    } else {
      aplicarDiscreto(v, meu);
    }
    // O humor do ponto dura o intervalo. Pela MUDANCA, e nao pelo estado: a noticia
    // do ponto chega antes da foto do intervalo, e a do rally apagaria ele na hora.
    if (ultima.e !== o.estadoVisto) {
      if (o.estadoVisto === 'intervalo' || o.estadoVisto === 'acabou') {
        arena.home.reagir(null);
        meu.reagir(null);
      }
      o.estadoVisto = ultima.e;
    }
    arena.rally.emJogoLa = ultima.e === 'rally' || ultima.e === 'esperandoSaque';
    this.voltarProLugar(ultima, arena, dt);
    // A primeira foto traz os toques que ja' foram: nao sao novidade.
    if (primeira) this.ultimoToqueVisto = meu.hitter.toques;
    this.avisarQualidadeDoToque(meu);
    this.mostrarEnergia(arena, meu);
  }

  /**
   * O intervalo de quem entrou na sala: o meu corpo vai pro lugar dele do mesmo jeito
   * (`EntrePontos`), e a mao de quem saca sobe quando a bola vem chegando.
   */
  private voltarProLugar(ultima: Foto, arena: Arena, dt: number): void {
    const o = this.online!;
    const meu = arena.away;
    const euSaco = ultima.sq === 'away';
    const saca = arena[ultima.sq];
    if (ultima.e !== 'intervalo') {
      o.intervaloHa = 0;
      arena.home.vaiPegarABola = meu.vaiPegarABola = false;
      if (meu.tarefa && (ultima.e !== 'esperandoSaque' || meu.sacando || meu.chegou())) meu.tarefa = null;
      return;
    }
    if (ultima.bp && !o.bolaVista && o.intervaloHa > 0) this.som.pegou();
    o.bolaVista = ultima.bp;
    o.intervaloHa += dt;
    levarProLugar(meu, euSaco, euSaco, o.intervaloHa, MATCH.pointBreak - o.intervaloHa);
    const { x, z } = arena.ball.posicao;
    const perto = Math.hypot(x - saca.posicao.x, z - saca.posicao.z) < INTERVALO.arremesso.maoNoAlto * 12;
    saca.vaiPegarABola = ultima.bp || (perto && arena.ball.velocidade.y < 0 && o.intervaloHa > INTERVALO.reacao);
  }

  /**
   * O meu atleta, no motor daqui: as mesmas regras do `Human` (anda relativo a'
   * camera, encara a bola do meu lado, pula, mergulha), e a barra de forca.
   * E' o que faz a tecla responder no quadro em que foi apertada.
   */
  private pilotar(dt: number, arena: Arena): void {
    const o = this.online!;
    // Antes da primeira foto nao sei onde estou: andar agora seria andar de
    // um lugar que a partida vai desfazer.
    if (o.colocacaoVista < 0) return;
    const meu = arena.away;
    const m = meu.motor;
    const c = arena.court;
    const input = this.input;

    const dir = direcaoDoTeclado(input, this.camera, _dirOnline);
    const quer = dir.lengthSq() > 1e-4;
    if (quer && arena.rally.emJogo) meu.tarefa = null;
    const tarefa = meu.tarefa;
    if (tarefa && (tarefa.semEscolha || !quer)) meu.andarSozinho(tarefa);
    else {
      m.moverPara(dir);
      const bolaPresa = o.fotos.ultima?.bp ?? true;
      if (!bolaPresa && c.ladoDe(arena.ball.posicao) === 'away') {
        m.encarar(_vOnline.subVectors(arena.ball.posicao, m.posicao));
      } else {
        m.encarar(c.direcaoParaRede('away', _vOnline));
      }
    }
    if (input.wasPressed('Space')) m.pular();

    // A barra, com a regra do `Human`: enche segurando, no teto sai sozinha,
    // o mergulho mata a carga. Cada aperto novo comeca do zero.
    const tq = this.tocando(meu);
    if (input.wasPressed('KeyC') && !meu.sacando && m.livre && m.noChao) {
      m.mergulhar(dir);
      o.carga = 0;
      o.carregando = false;
    }
    if (tq && !o.comando.tq) o.carga = 0;
    if (tq) {
      o.carregando = true;
      o.carga = Math.min(ATAQUE.cargaMaxima, o.carga + dt / ATAQUE.tempoDeCarga);
    }
    if (o.carregando && (!tq || o.carga >= ATAQUE.cargaMaxima)) o.carregando = false;
    if (meu instanceof Fantoche) meu.carga = o.carregando ? o.carga : null;

    m.update(dt);
  }

  /**
   * O botao de tocar do visitante, com a regra do `Human`: o dedo que ficou na barra desde
   * o ponto anterior nao saca. Sem isto a barra enchia aqui e o anfitriao nao sacava.
   */
  private tocando(meu: Athlete): boolean {
    const o = this.online!;
    const apertado = this.input.isMouseDown(0) || this.input.isDown('KeyE');
    if (!apertado) o.soltaPrimeiro = false;
    else if (meu.sacando && !o.sacava) o.soltaPrimeiro = true;
    o.sacava = meu.sacando;
    return apertado && !o.soltaPrimeiro;
  }

  /**
   * A bola, adiantada ate' a hora em que um toque dado agora chega la'.
   *
   * Presa, ela vai com quem a segura: na minha mao, se sou eu que saco (o meu
   * corpo e' o daqui); na do outro, pela foto, junto com o corpo dele.
   *
   * Solta, ela sai da foto mais nova levada pra frente pela mesma conta de voo
   * do anfitriao. A previsao so' erra quando o OUTRO toca nela — a foto nova
   * traz o rumo novo, e a diferenca entre a previsao velha e a nova some aos
   * poucos (`amaciarBola`), em vez de a bola pular de lugar.
   */
  private desenharBola(dt: number, agora: number, ultima: Foto, foto: Foto | null, arena: Arena): void {
    const o = this.online!;
    const ball = arena.ball;
    const c = arena.court;
    if (ultima.bp) {
      if (arena.away.sacando) arena.away.ancoraDeSaque.getWorldPosition(ball.mesh.position);
      else if (foto) c.paraMundo(_vOnline.set(foto.b[0], foto.b[1], foto.b[2]), ball.mesh.position);
      ball.velocidade.set(0, 0, 0);
      o.baseDaBola = null;
      o.erroDaBola.set(0, 0, 0);
      return;
    }
    const chegada = o.relogio.instanteDaChegada(agora);
    const adiante = (f: Foto): number => Math.min(ONLINE.previsaoMaxima, Math.max(0, chegada - f.t));
    preverBola(c, arena.colisores, ultima.b, ultima.bv, adiante(ultima), _bolaOnline, ball.velocidade);
    const base = o.baseDaBola;
    if (base && base !== ultima) {
      preverBola(c, arena.colisores, base.b, base.bv, adiante(base), _bolaAntes, _velAntes);
      o.erroDaBola.add(_bolaAntes.sub(_bolaOnline));
    }
    o.baseDaBola = ultima;
    o.erroDaBola.multiplyScalar(Math.exp(-ONLINE.amaciarBola * dt));
    if (o.erroDaBola.lengthSq() > ONLINE.saltoDaBola * ONLINE.saltoDaBola) o.erroDaBola.set(0, 0, 0);
    ball.mesh.position.copy(_bolaOnline).add(o.erroDaBola);
  }

  /** O arco da forca de quem entrou: o da barra daqui. */
  private barraDoVisitante(): void {
    const o = this.online!;
    const leitura = lerCarga(o.carga);
    this.hud.carga(
      o.carregando ? o.carga / ATAQUE.cargaMaxima : -1, leitura.naZona, leitura.passou, this.arenaEmFoco.away.energia >= 1,
    );
  }

  /**
   * O comando do visitante: o que o teclado, o mouse, o dedo ou o controle
   * DAQUI estao pedindo, resolvido pela camera daqui e mandado em espaco local
   * — e o corpo, a barra e o relogio daqui junto.
   * Acao de instante sai na hora; o resto, no ritmo de `comandosPorSegundo`.
   */
  private enviarComando(dt: number, arena: Arena): void {
    const o = this.online!;
    const c = arena.court;
    const input = this.input;
    const cmd = o.comando;

    // Na festa ninguem joga: vai so' o corpo, que ainda pula do lado de la'.
    const jogando = this.festa === null;
    cmd.d = jogando ? direcaoParaFio(direcaoDoTeclado(input, this.camera, _dirOnline), c) : [0, 0];
    if (jogando && miraDoPonteiro(input, this.camera, c.floorY, _miraOnline)) {
      c.limitarMiraDoJogador(_miraOnline, 'home', _vOnline);
      o.mira = (o.mira ?? new THREE.Vector3()).copy(_vOnline);
      cmd.m = pontoParaFio(_vOnline, c);
    } else {
      o.mira = null;
      cmd.m = null;
    }

    let instante = false;
    if (jogando) {
      if (input.wasPressed('Space')) { cmd.n[0]++; instante = true; }
      if (input.wasPressed('KeyC')) { cmd.n[1]++; instante = true; }
      if (input.wasMousePressed(2) || input.wasPressed('KeyR')) { cmd.n[2]++; instante = true; }
    }
    const tq = jogando && this.tocando(arena.away);
    const fc = jogando && input.isDown('KeyF');
    // Soltar o toque e' o instante do ataque: vai na hora, como o pulo.
    if (tq !== cmd.tq || fc !== cmd.fc) instante = true;
    cmd.tq = tq;
    cmd.fc = fc;
    cmd.k = o.carga;
    cmd.cc = o.colocacaoVista;
    cmd.c = o.colocacaoVista >= 0 ? fotografarAtleta(arena.away, c, cmd.c ?? undefined) : null;

    const periodo = 1 / ONLINE.comandosPorSegundo;
    o.desdeOComando += dt;
    if (instante || o.desdeOComando >= periodo) {
      o.desdeOComando = instante ? 0 : Math.min(o.desdeOComando - periodo, periodo);
      cmd.tc = performance.now() / 1000;
      o.conexao.enviar({ tipo: 'comando', comando: cmd });
    }
  }

  /**
   * Tira o seu atleta da quadra e devolve o bot — SEM ir passear na areia.
   *
   * Nao e' `sairDaQuadra`: aquele pede a trava do cursor (passeio gira a camera
   * pelo mouse), e o pedido e' atendido DEPOIS, assincrono, quando o jogo ja'
   * voltou pra quadra. Com o cursor travado o navegador manda `mousemove` com
   * `buttons = 0` e o clique do saque morre no `sincronizarBotoes` — foi o
   * defeito que o teste de dois navegadores pegou.
   */
  private devolverAoBot(): void {
    const humano = this.player;
    const arena = this.minhaArena;
    if (!humano || !arena) return;
    arena.liberar(humano.side);
    this.player = null;
    this.acertarOFormato();
  }

  /** A sala acabou — de proposito ou nao. Desfaz o que o online montou. */
  private fecharOnline(): void {
    const o = this.online;
    if (!o) return;
    this.online = null;
    o.conexao.fechar();
    document.body.classList.remove('online');
    if (!o.jogando) return;

    const arena = o.papel === 'anfitriao' ? this.minhaArena ?? this.arenaEmFoco : this.arenaEmFoco;
    arena.rally.emJogoLa = null;
    // Os bots voltam pro lugar de quem jogava pela rede.
    if (o.papel === 'anfitriao') arena.liberar('away');
    else { arena.liberar('home'); arena.liberar('away'); }
    this.modo = 'amistoso';
    this.cenarioForcado = null;
    this.horaForcada = null;
    this.rastro.esconder();
    this.aplicarAjustes();
  }

  /** Caiu, recusou, o outro saiu: volta pro menu e conta o que houve na tela ONLINE. */
  private quedaOnline(texto: string): void {
    const estava = this.online?.jogando ?? false;
    this.sairDaFesta(true);
    this.fecharOnline();
    if (estava) {
      this.screens.mostrarPausa(false);
      this.screens.esconderFim();
      this.hud.mostrar(false);
      this.state = 'menu';
      this.acertarAHora(true);
      this.screens.abrirOnline();
    }
    this.screens.estadoOnline('erro', '', texto);
  }

  /** A habilidade da CPU sem nome: a dificuldade escolhida no menu. */
  private get habilidadeDoMenu(): AiSkill {
    return AI_SKILL[this.screens.ajustes.dificuldade];
  }

  /** O bot do outro lado da rede, na quadra onde voce esta'. */
  private oponenteNa(arena: Arena): AIPlayer | null {
    const meuLado = this.player?.side ?? 'home';
    const outro = meuLado === 'home' ? arena.away : arena.home;
    return outro instanceof AIPlayer ? outro : null;
  }

  // ---------------------------------------------------------- o criador

  /** MEU JOGADOR: o banhista posa no fundo da quadra em foco, e a camera vai ate' ele. */
  private abrirCriador(): void {
    this.screens.mostrarMenu(false);
    this.criador = {
      giro: 0,
      giroVisto: 0,
      de: { posicao: this.camera.position.clone(), giro: this.camera.quaternion.clone(), campo: this.camera.fov },
      campo: CAMERA.fov,
      t: 0,
      visivelAntes: this.banhista.objeto.visible,
      escondidos: [],
    };
    // A quadra vira estudio: sem os atletas e sem a bola parados no meio.
    const arena = this.arenaEmFoco;
    for (const o of [...arena.atletas.map((a) => a.objeto), arena.ball.mesh]) {
      if (!o.visible) continue;
      o.visible = false;
      this.criador.escondidos.push(o);
    }
    this.voltaAoMenu = null;
    this.banhista.vestir(this.meuVisual);
    this.banhista.objeto.visible = true;
    this.screens.mostrarJogador(true, this.meuVisual);
  }

  private fecharCriador(): void {
    const c = this.criador;
    if (!c) return;
    this.banhista.objeto.visible = c.visivelAntes;
    for (const o of c.escondidos) o.visible = true;
    this.criador = null;
    this.voltaAoMenu = { posicao: this.camera.position.clone(), giro: this.camera.quaternion.clone(), campo: this.camera.fov, t: 0 };
    this.screens.mostrarJogador(false);
    this.screens.mostrarMenu(true);
  }

  /**
   * Cada escolha vale na hora, e fica salva: no banhista que posa e no seu
   * atleta da quadra, que no menu continua la', parado.
   */
  private mudarMeuVisual(v: Visual): void {
    this.meuVisual = v;
    guardarMeuVisual(this.armazem, v);
    this.banhista.vestir(v);
    this.player?.vestir(v);
    // A camisa do time e' a sua: quem joga com voce troca junto, e o outro lado se afasta dela.
    const arena = this.minhaArena;
    if (!arena) return;
    arena.uniformizar();
    this.focar(arena);
  }

  /** Um quadro do criador. No RELOGIO, como a camera do menu: o mundo esta' parado. */
  private cameraDoCriador(dt: number): void {
    const c = this.criador!;
    const court = this.arenaEmFoco.court;
    const k = CRIADOR;

    /**
     * O sol no espaco da quadra, so' no chao. A camera vai pro lado dele (o
     * sol fica atras dela, a luz cai no rosto), e na meia quadra pra onde ele
     * aponta: a foto olha pra rede, e o caminho da camera ao boneco nunca
     * atravessa a rede nem sai da zona livre.
     */
    court.paraMundo(_centroDaQuadra.set(0, 0, 0), _centroDaQuadra);
    court.paraLocal(_paraOSolLocal.copy(_centroDaQuadra).add(this.iluminacao.paraALuz), _paraOSolLocal);
    _paraOSolLocal.setY(0).normalize().applyAxisAngle(_EIXO_Y, k.tresQuartos);
    const meia = _paraOSolLocal.z >= 0 ? 1 : -1;
    const metade = k.distancia / 2;
    court.paraMundo(_ponto.set(-_paraOSolLocal.x * metade, 0, meia * k.fundo - _paraOSolLocal.z * metade), _ponto);
    court.paraMundo(_olhar.set(_paraOSolLocal.x * metade, k.altura, meia * k.fundo + _paraOSolLocal.z * metade), _olhar);

    // De frente pra camera, mais o giro pedido — que o boneco alcanca rapido.
    c.giroVisto += (c.giro - c.giroVisto) * Math.min(1, Math.min(dt, 0.1) * 9);
    this.banhista.posar(_ponto, Math.atan2(_olhar.x - _ponto.x, _olhar.z - _ponto.z) + c.giroVisto, Math.min(dt, 0.1));

    this.camera.position.copy(_olhar);
    if (this.camera.aspect >= 1) {
      this.camera.lookAt(_cameraAlvo.set(_ponto.x, k.alturaDoOlhar, _ponto.z));
      this.camera.rotateY(k.desvio);
    } else {
      // Em pe' nao ha' lado pra onde jogar o boneco: ele vai pro vao acima das opcoes.
      this.screens.vaoDoCriador(_vao);
      caberNoVao(_vao, k.altura, k.distancia, k.corpo, _foto);
      this.camera.lookAt(_cameraAlvo.set(_ponto.x, k.altura, _ponto.z));
      this.camera.rotateX(_foto.inclinacao);
      c.campo = _foto.campo;
    }
    if (c.t < 1) {
      c.t = Math.min(1, c.t + Math.min(dt, 0.1) / k.voo);
      const e = suave(c.t);
      _destinoDoVoo.copy(this.camera.position);
      _giroDoVoo.copy(this.camera.quaternion);
      this.camera.position.lerpVectors(c.de.posicao, _destinoDoVoo, e);
      this.camera.quaternion.slerpQuaternions(c.de.giro, _giroDoVoo, e);
    }
  }

  private abrirElenco(): void {
    this.screens.mostrarMenu(false);
    this.screens.mostrarElenco(true, this.progresso.carreira);
  }

  private voltarDoElenco(): void {
    this.screens.mostrarElenco(false);
    this.screens.mostrarMenu(true);
  }

  /** Amistoso contra um personagem do elenco, escolhido na tela dele. */
  private desafiar(p: Personagem): void {
    this.screens.mostrarElenco(false);
    this.desafiado = p;
    this.comecarAmistoso();
  }

  /**
   * Desfaz tudo o que o circuito pos no mundo.
   *
   * Cenario do menu de volta, e todo bot de volta a CPU sem nome: nome,
   * dificuldade do menu, corpo e roupa de sempre. Inclusive o desafiado do
   * amistoso anterior — quem desafia de novo veste ele outra vez.
   */
  private sairDoModoCircuito(): void {
    this.modo = 'amistoso';
    this.adversario = null;
    this.cenarioForcado = null;
    this.horaForcada = null;
    this.screens.rotuloDeSair(false);
    for (const arena of this.arenas) {
      for (const atleta of [arena.home, arena.away]) {
        if (atleta instanceof AIPlayer) atleta.assumir(null, this.habilidadeDoMenu);
      }
      this.chamarOsParceiros(arena);
    }
  }

  private abrirCircuito(): void {
    this.screens.mostrarMenu(false);
    this.screens.mostrarChave(false);
    this.screens.esconderFim();
    this.hud.mostrar(false);
    this.state = 'menu';
    this.acertarAHora(true);
    this.screens.mostrarCircuito(true, this.progresso.carreira, this.progresso.torneio);
  }

  private voltarDoCircuito(): void {
    this.screens.mostrarCircuito(false);
    this.sairDoModoCircuito();
    // O mundo atras do menu volta pro cenario que o jogador escolheu.
    this.aplicarCenario();
    this.screens.mostrarMenu(true);
  }

  /**
   * Continua o torneio desta etapa, ou abre um novo.
   *
   * A semente vem do relogio: cada torneio e' uma chave diferente. E ela vive
   * DENTRO do torneio salvo, entao fechar a aba e voltar nao sorteia de novo.
   */
  private escolherEtapa(etapa: Etapa): void {
    const t = this.progresso.torneio;
    const andando = t !== null && !t.eliminado && !t.campeao;
    if (!andando || t.etapa !== etapa) {
      const parceiro = parceiroDoTorneio(this.progresso.carreira, this.parceiroEscolhido);
      this.progresso = { ...this.progresso, torneio: novoTorneio(etapa, Date.now() >>> 0, parceiro) };
      this.salvarProgresso();
    }
    this.screens.mostrarCircuito(false);
    this.screens.mostrarChave(true, this.progresso.torneio!, this.progresso.carreira);
  }

  private abandonarTorneio(): void {
    this.progresso = { ...this.progresso, torneio: null };
    this.salvarProgresso();
    this.screens.mostrarCircuito(true, this.progresso.carreira, null);
  }

  private comecarPartidaDoCircuito(): void {
    const t = this.progresso.torneio;
    const ele = t ? adversarioAtual(t) : null;
    if (!t || !ele) return;

    this.modo = 'circuito';
    this.adversario = ele;
    this.cenarioForcado = DEFINICAO[t.etapa].local;
    this.horaForcada = DEFINICAO[t.etapa].hora;
    this.screens.mostrarChave(false);
    this.screens.rotuloDeSair(true);

    /**
     * Voce joga do lado de CASA, e esta' dentro de uma quadra.
     *
     * No municipal o cenario e' a praia, onde da' pra estar andando fora de
     * quadra — e ali `aplicarCenario` NAO poe ninguem pra dentro, porque na
     * praia estar fora e' permitido. Sem isto a partida do torneio comecaria
     * com voce assistindo da areia.
     */
    if (this.player && this.player.side !== 'home') this.sairDaQuadra();
    if (!this.player) this.entrarNaQuadra(this.arenaEmFoco, 'home');

    this.comecarPartida();

    const arena = this.minhaArena;
    if (!arena) return;
    const oponente = this.oponenteNa(arena);
    if (oponente) {
      // O save so' guarda torneio com personagem que o elenco conhece, entao o
      // `null` aqui e' rede de baixo: joga a CPU do menu, com o nome da chave.
      oponente.assumir(personagemPorId(ele.id), this.habilidadeDoMenu);
      oponente.nome = ele.nome;
    }
    this.chamarOsParceiros(arena);
    // Refaz o placar e os nomes do HUD, agora com o nome de verdade.
    this.focar(arena);
    this.voarDoMenu();
  }

  /** Registra e SALVA, na hora. Quem mostra e' a tela do fim, depois da festa. */
  private registrarNoCircuito(venceu: boolean, voce: number, ele: number): { desfecho: Desfecho; etapa: Etapa } | null {
    const t = this.progresso.torneio;
    if (!t || !this.adversario) return null;

    const saida = registrarPartida(t, this.progresso.carreira, venceu, { voce, ele });
    this.progresso = { versao: 1, carreira: saida.carreira, torneio: saida.torneio };
    this.salvarProgresso();
    return { desfecho: saida.desfecho, etapa: t.etapa };
  }

  /**
   * Depois do fim da partida: de volta pra chave.
   *
   * Sempre pra CHAVE, mesmo eliminado ou campeao — e' ali que se ve' onde voce
   * caiu, ou o caminho ate' a taca. De la', o VOLTAR leva ao circuito.
   */
  private seguirNoCircuito(): void {
    this.sairDaFesta(true);
    this.screens.esconderFim();
    this.hud.mostrar(false);
    this.state = 'menu';
    this.acertarAHora(true);
    const t = this.progresso.torneio;
    if (t) this.screens.mostrarChave(true, t, this.progresso.carreira);
    else this.abrirCircuito();
  }

  // ==================================================================
  // laco
  // ==================================================================

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const inicio = performance.now();

    // Clamp de dt: voltar de uma aba em segundo plano nao pode teleportar todo
    // mundo. O medidor guarda o valor CRU — com o clamp, um quadro de 200 ms
    // apareceria como 50 e o F3 mentiria justamente quando importa.
    const cru = (now - this.lastTime) / 1000;
    this.lastFrameDt = cru;
    const dt = Math.min(cru, 1 / 20);
    this.lastTime = now;

    // De quem e' o teclado neste quadro. Uma linha so', no laco, porque o
    // estado muda em cinco lugares e manter cinco copias e' manter quatro
    // erradas.
    this.input.menuAberto = this.state !== 'playing';
    // O controle de videogame nao tem evento: e' lido aqui, depois de saber de
    // quem e' o quadro (menu ou jogo) e antes de qualquer leitura de tecla.
    this.input.atualizarControle(Math.min(cru, 0.1));
    if (this.input.usandoControle !== this.classeDeControle) {
      this.classeDeControle = this.input.usandoControle;
      document.body.classList.toggle('controle', this.classeDeControle);
    }

    if (this.input.wasPressed('F3')) this.perf.toggle();
    if (this.input.wasPressed('KeyH')) this.hud.alternarManual();

    /**
     * Tudo que e' sobre ESTAR EM OUTRO LUGAR so' existe na praia.
     *
     * Sair, entrar, assistir a vizinha, voltar pra sua: sao quatro teclas que
     * pressupoem mais de uma quadra. No cenario de quadra unica elas nao tem
     * pra onde ir, e deixar cada uma falhar em silencio no seu proprio `if`
     * seria quatro jeitos diferentes de nao acontecer nada.
     *
     * Nem no online: a noticia do ponto e o fim saem dos eventos da quadra em
     * FOCO, e olhar a vizinha deixaria o outro jogador sem saber de nada.
     */
    if (!this.quadraUnica && !this.festa && !this.online?.jogando) {
      if (this.input.wasPressed('BracketLeft')) this.assistir(this.arenaFoco - 1);
      if (this.input.wasPressed('BracketRight')) this.assistir(this.arenaFoco + 1);
      if (this.input.wasPressed('Tab')) this.voltarPraMinhaQuadra();
    }

    if (this.festa) {
      // Sem pausa e sem sair: sao tres segundos, e um botao ja' pula eles. Com a
      // tela do resultado aberta (`over`) o mundo segue andando atras dela.
      this.update(dt);
    } else if (this.state === 'playing') {
      // Entrar e sair de quadra. Uma tecla so' vale de cada vez: quem esta'
      // jogando sai, quem esta' na areia entra.
      if (this.online?.jogando) {
        // Online nao se entra nem sai de quadra: a partida e' esta.
        if (cru - 0 > 0 && performance.now() / 1000 - this.online.conexao.ultimaChegada > ONLINE.silencioMaximo) {
          this.quedaOnline('O outro jogador parou de responder.');
        }
      } else if (this.player) {
        /**
         * Sair da quadra vale nos TRES cenarios.
         *
         * Era bloqueado na quadra unica porque nao havia praia pra onde ir — e
         * com o estadio passou a haver: o piso da arena em volta da quadra e'
         * um lugar. O limite de quanto da' pra andar e' que muda por cenario,
         * e quem decide isso e' `aplicarCenario`.
         */
        /**
         * No circuito nao se sai da quadra no meio da partida.
         *
         * Sair entrega o seu lado pra um bot — e um bot que termina a partida
         * por voce ganharia (ou perderia) um jogo de torneio em seu nome.
         */
        if (this.input.wasPressed('KeyQ') && this.modo === 'amistoso') this.sairDaQuadra();
      } else {
        if (this.input.wasPressed('KeyE')) this.entrarNaQuadraMaisPerto();

        // Um clique na areia recaptura o cursor. E' o caminho de volta depois
        // do Esc — e o unico, porque o navegador so' concede depois de gesto.
        if (this.input.wasMousePressed(0)) this.input.travarPonteiro();
      }

      if (this.input.wasPressed('Escape')) this.pausar();
      else {
        this.update(dt);
        // No RELOGIO, e nao no dt do jogo: o dt tem teto de 1/20, e numa
        // maquina a 10 fps o voo de 1,3 s levaria o dobro, com o saque correndo.
        this.aplicarVoo(Math.min(cru, 0.5));
      }
    } else if (this.state === 'paused' && this.online?.jogando) {
      // A pausa do online nao para o mundo: ele e' dos dois. O menu abre e a
      // partida continua por tras (quem pausou deixa o atleta parado).
      this.update(dt);
    } else if (this.state === 'menu') {
      if (this.criador) this.cameraDoCriador(cru);
      else this.cameraDoMenu(cru);
    }
    // O R do "jogar de novo" e' da tela de fim (`Screens`), que so' mostra o
    // botao no amistoso: no circuito, repetir a partida perdida apagaria a
    // derrota.

    this.toque.atualizar({
      contexto: this.player || this.online?.jogando ? 'quadra' : 'areia',
      podeTrocarDeLugar: this.online?.jogando ? false : this.player ? this.modo === 'amistoso' : this.quadraAoAlcance,
      cameraLonge: this.rig.estaLonge,
      largar: this.daPraLargar,
    });

    this.iluminacao.atualizar(dt);
    this.som.fundo(
      this.quadraUnica ? 'publico' : 'praia', this.festa ? FESTA.animo : this.state === 'playing' ? this.animo : 0,
    );
    this.acertarLente();
    this.posicionarHud();
    this.hud.update(dt);
    // Trocar o tamanho do canvas APAGA a imagem. Feita depois do desenho, cada
    // ajuste da resolucao automatica mostrava um quadro preto; aqui, quem apaga
    // desenha por cima no mesmo quadro.
    if (this.escalaMudou) {
      this.escalaMudou = false;
      this.aplicarEscala();
    }
    this.render();
    this.input.endFrame();

    /**
     * A resolucao automatica olha o quadro inteiro: quanto tempo passou desde
     * o anterior, e quanto disso foi trabalho nosso. Intervalo longo com pouco
     * trabalho e' a placa de video atrasando — o caso em que menos pixel ajuda.
     */
    if (this.resolucaoFixa === null && this.resolucaoAutomatica.amostrar(cru, (performance.now() - inicio) / 1000)) {
      this.escalaMudou = true;
    }
  };

  /** Um passo de jogo. Publico: e' a porta de entrada dos testes. */
  update(dt: number): void {
    if (this.online?.jogando && this.online.papel === 'visitante') {
      this.atualizarVisitante(dt);
      return;
    }
    /**
     * O tempo do JOGO e o tempo do RELOGIO se separam aqui, e so' aqui.
     *
     * Tudo que e' mundo — bolas, atletas, relogio de saque, a camera que os
     * segue — anda em `dtJogo`. O que e' leitura do jogador continua no relogio:
     * a propria barra deste poder (que senao demoraria a recarregar na sua
     * propria camera lenta) e o aviso do ponto, la' no laco.
     *
     * A barra de FORCA fica de propósito do lado do mundo: ela e' um QTE de
     * 180 ms, e comprar tempo pra acertar a zona e' o poder inteiro.
     */
    // No online o mundo e' um so' pros dois: camera lenta de um seria camera
    // lenta imposta ao outro. O poder fica de fora.
    const querLento = this.player !== null && !this.online && !this.festa
      && (this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight'));
    // A congelada do golpe entra aqui tambem, e pelo mesmo motivo fica fora do
    // online: parar o meu mundo pararia o do outro.
    const congelando = !this.online && this.impacto.congelando;
    const doGolpe = this.impacto.passo(dt);
    const dtJogo = dt * this.tempo.passo(dt, querLento) * (this.online ? 1 : doGolpe);

    // Todas as arenas VIVAS avancam, inclusive as que ninguem esta' olhando. E'
    // o que faz a praia ter jogo acontecendo em vez de quadras congeladas — e
    // no cenario de quadra unica a lista tem um item so'.
    if (this.festa) this.conduzirAFesta(this.festa, dtJogo);
    for (const arena of this.arenasVivas) arena.update(dtJogo);
    this.verSeAcabouLonge();
    if (congelando) this.arenaEmFoco.terminarGestos(dt);
    if (this.orla.raiz.visible) this.orla.atualizar(dtJogo);
    else if (this.noGinasio) this.ginasio?.atualizar(dtJogo);
    if (this.online?.jogando) this.atualizarAnfitriao(dt);

    // O caminho da bola em foco, enquanto o rally vale.
    const foco = this.arenaEmFoco;
    if (foco.match.rallyVivo) {
      const b = foco.ball.mesh.position;
      this.gravadorDoLance.gravar(b.x, b.y, b.z);
    }

    // O banhista so' anda quando existe: dentro da quadra quem se mexe e' o
    // atleta, e o corpo na areia esta' guardado.
    if (!this.player) {
      this.girarACamera();
      this.banhista.update(dtJogo);
      this.atualizarPasseio();
      // Quem passeia tambem esbarra na rede: ela reage a qualquer corpo, e nao
      // so' a quem esta' jogando.
      for (const arena of this.arenasVivas) {
        arena.encostarNaRede(this.banhista, this.banhista.posicao, !this.banhista.motor.noChao, dtJogo, this.banhista.motor);
      }
    }

    // A roda aproxima e afasta nos DOIS modos. O que muda e' o que ela mexe:
    // andando, o raio da orbita; jogando, a altura e a distancia da camera.
    if (!this.festa) this.rig.aproximar(this.input.roda);

    const carga = this.player?.leituraDaCarga;
    this.hud.carga(
      this.player?.carregandoAtaque ? this.player.forcaDoAtaque : -1,
      carga?.naZona ?? false,
      carga?.passou ?? false,
      (this.player?.energia ?? 0) >= 1 && !this.player?.sacando,
    );
    const comABola = foco.match.rallyVivo ? foco.court.ladoDe(foco.ball.posicao) : null;
    this.hud.toques(comABola, comABola ? foco.match.toquesDoLado(comABola) : 0);
    if (this.player) this.avisarQualidadeDoToque(this.player);
    this.mostrarEnergia(foco, this.minhaArena === foco ? this.player : null);
    this.ouvirOParceiro(foco, dt);
    this.ouvirOIntervalo(foco);
    this.atualizarDicas(dt);
    const relogio = this.minhaArena?.match.segundosParaSacar ?? null;
    this.hud.relogioDoSaque(relogio);
    // So' quem esta' SACANDO ouve o relogio dele correr: o do adversario nao e'
    // problema seu.
    const bip = this.player?.sacando ? bipDoSaque(this.relogioAnterior, relogio) : null;
    if (bip !== null) this.som.bip(bip === 1);
    this.relogioAnterior = relogio;
    // A barra do poder so' existe pra quem esta' em quadra: na areia nao ha'
    // toque pra salvar, e um recurso na tela sem uso e' so' ruido.
    this.hud.tempo(this.player ? this.tempo.fracao : -1, this.tempo.ativo);

    this.rig.update(dtJogo);
    // No relogio, e por cima do `rig`: a camera da festa nao e' a do jogo.
    if (this.festa) this.andarAFesta(this.festa, dt);
    this.sentirOChao(dtJogo, dt, foco, foco.ball.presa || foco.entrePontos.devolvendo, foco.match.rallyVivo);
  }

  /**
   * A sua partida acabou enquanto voce assistia a quadra do lado.
   *
   * O fim chega por evento, e so' a quadra em FOCO tem ouvinte. Sem olhar aqui, a
   * sua ficava em 15 pra sempre, sem resultado — e no circuito, sem registro.
   */
  private verSeAcabouLonge(): void {
    const minha = this.minhaArena;
    if (this.festa || !this.player || !minha || minha === this.arenaEmFoco) return;
    if (minha.match.estadoAtual !== 'acabou') return;
    this.voltarPraMinhaQuadra();
    this.terminarPartida(minha.match.vencedor === this.player.side);
  }

  /**
   * A pancada inteira, de quem quer que seja: som, congelada, tremor, clarao e a
   * cauda na cor de quem bateu. O visitante do online chama daqui tambem.
   */
  private sentirOGolpe(velocidade: number, lado: Side | null, meu: boolean, limpo: boolean, acao: Acao | null): void {
    const ehSuper = limpo && acao === 'super';
    if (ehSuper) this.som.super();
    else if (acao === 'bloqueio') this.som.bloqueio(intensidadeDoToque(velocidade));
    else this.som.toque(intensidadeDoToque(velocidade), limpo);

    const { posicao, velocidade: rumo } = this.arenaEmFoco.ball;
    const cor = ehSuper ? COLORS.super : lado === 'home' ? COLORS.home : lado === 'away' ? COLORS.away : 0xffffff;
    this.cauda.bater(cor, ehSuper);
    if (!limpo) return;
    const f = ehSuper ? this.impacto.golpeSuper() * IMPACTO.daSuper.clarao : this.impacto.golpe(velocidade, meu);
    this.particulas.estalo(posicao, rumo, f, cor);
    _noQuadro.copy(posicao).project(this.camera);
    this.imagem.foco.set((_noQuadro.x + 1) / 2, (_noQuadro.y + 1) / 2);
  }

  /** A bola no chao: som, areia, e o chao sente se ela veio cravada. `v` e' a vertical da chegada. */
  private sentirOQuique(v: number): void {
    this.som.quique(intensidadeDoQuique(v));
    const { posicao, velocidade } = this.arenaEmFoco.ball;
    // A horizontal ja' passou pelo atrito do quique: desfaz, pra saber como ela veio.
    const vx = velocidade.x / SURFACE.sand.tangential;
    const vz = velocidade.z / SURFACE.sand.tangential;
    const f = clamp01((Math.hypot(v, vx, vz) - 3) / 19);
    this.particulas.quique(posicao, vx, vz, f);
    if (f > 0.45) this.impacto.tremer(f * 0.5);
  }

  /** Um quadro da areia, da cauda e do publico. Depois da camera: a cauda vira de lado pra ela. */
  private sentirOChao(dtJogo: number, dt: number, arena: Arena, presa: boolean, vivo: boolean): void {
    for (const quem of arena.atletas) {
      const caiu = this.particulas.seguir(quem, quem.motor, dtJogo);
      if (caiu > 0 && this.particulas.fofo) this.som.areia(caiu);
      if (quem.energia >= 1) this.particulas.faiscas(quem, quem.motor, dtJogo);
    }
    if (!this.player && !this.online) this.particulas.seguir(this.banhista, this.banhista.motor, dtJogo);
    this.particulas.update(dtJogo, dt);

    if (presa) this.cauda.zerar();
    else this.cauda.update(dtJogo, arena.ball.posicao, arena.ball.velocidade.length(), this.camera.position);

    this.animo = clamp01(this.animo + (vivo ? dt / 14 : -dt / 4));
    this.baterPalmas(dt, arena, presa);
  }

  /**
   * PONTO DE JOGO: enquanto alguem segura a bola, a arquibancada bate palma no
   * compasso, cada vez mais depressa — e cala quando ela sobe. O silencio e'
   * metade do efeito.
   */
  private baterPalmas(dt: number, arena: Arena, presa: boolean): void {
    const { home, away, alvo } = this.placarNaTela;
    const p = this.palmas;
    if (!presa || pontoDeJogo(home, away, alvo) === null) {
      p.ha = 0;
      p.falta = SOM.palmas.primeira;
      return;
    }
    p.ha += dt;
    p.falta -= dt;
    if (p.falta > 0) return;
    p.falta += compassoDasPalmas(p.ha);
    this.som.palmas(this.quadraUnica ? 1 : 0.7);
    arena.animarOPublico(SOM.palmas.corpo);
  }

  /**
   * As dicas da primeira partida, uma vez por quadro. Ver `core/dicas.ts`: la'
   * mora a decisao (qual, quando, uma de cada vez); aqui so' a leitura do lance
   * e o desenho.
   */
  private atualizarDicas(dt: number): void {
    this.desdeAUltimaDica += dt;
    if (this.queimouHa > 0) this.queimouHa -= dt;

    const p = this.player;
    const arena = this.minhaArena;
    if (!p || !arena || !this.dicasLigadas || this.festa) return;

    const id = escolherDica({
      rallyVivo: arena.match.rallyVivo,
      sacando: p.sacando,
      bolaMinha: p.bolaDoMeuLado && p.bolaEhMinha,
      meusToques: p.meusToques,
      anelNaBola: p.aberturaDoToque !== null,
      carregando: p.carregandoAtaque,
      acabouDeQueimar: this.queimouHa > 0,
      pontosPerdidos: this.pontosPerdidos,
      meusSaques: this.meusSaques,
      superPronta: p.energia >= 1,
      fuiBloqueado: this.fuiBloqueado,
      emDupla: arena.emDupla,
      parceiroLevanta: arena.emDupla && p.meusToques === 1 && arena.ball.ultimoTocador === p,
    }, this.dicasVistas, this.desdeAUltimaDica);
    if (!id) return;

    this.hud.dica(textoDaDica(id, this.dispositivo, (acao) => this.nomeDaAcao(acao)), DURACAO);
    this.dicasVistas.add(id);
    this.desdeAUltimaDica = 0;
    if (id === 'queimou') this.queimouHa = 0;
    try { localStorage.setItem(CHAVE_DAS_DICAS, JSON.stringify([...this.dicasVistas])); } catch { /* sem save */ }
  }

  private carregarDicas(): void {
    try {
      const cru = JSON.parse(localStorage.getItem(CHAVE_DAS_DICAS) ?? '[]') as unknown;
      if (Array.isArray(cru)) for (const id of cru) this.dicasVistas.add(id as IdDaDica);
    } catch { /* sem save, ou save quebrado: as dicas comecam do zero */ }
  }

  private esquecerDicas(): void {
    this.dicasVistas.clear();
    try { localStorage.removeItem(CHAVE_DAS_DICAS); } catch { /* sem save */ }
  }

  /** Com o que se esta' jogando agora: decide de que botao as dicas falam. */
  private get dispositivo(): Dispositivo {
    if (this.input.usandoControle) return 'controle';
    return this.input.usandoToque ? 'toque' : 'teclado';
  }

  /** O nome do que aperta uma acao, no dispositivo atual. */
  private nomeDaAcao(acao: string): string {
    if (this.dispositivo === 'controle') return NOME_NO_CONTROLE[acao] ?? acao.toUpperCase();
    if (this.dispositivo === 'toque') {
      const botoes: Record<string, string> = {
        tocar: 'TOQUE', mergulho: 'MERGULHO', lento: 'LENTO', entrar: 'ENTRAR', pular: 'PULAR', levantar: 'LARGAR',
      };
      return botoes[acao] ?? acao.toUpperCase();
    }
    const id = acao === 'entrar' ? 'tocar' : acao;
    return nomeDaTecla(teclaDa(this.screens.teclas, id)) || acao.toUpperCase();
  }

  /**
   * Vibra o celular, se o jogador deixou. So' com o dedo: no computador o
   * `navigator.vibrate` nao existe ou nao faz nada, e num notebook com tela de
   * toque usado no mouse nao ha' mao no vidro pra sentir.
   */
  private vibrar(ms: number): void {
    if (!this.input.usandoToque || this.screens.ajustes.vibracao !== 'sim') return;
    try { navigator.vibrate?.(ms); } catch { /* sem vibracao */ }
  }

  /**
   * Conta pro jogador como saiu o toque que ele acabou de dar.
   *
   * O gatilho e' o CONTADOR do Hitter, e nao a qualidade: dois toques seguidos
   * podem sair identicos, e comparar qualidade perderia o segundo. O que se
   * escreve e' decidido em `ui/avisoDoToque.ts`.
   */
  private avisarQualidadeDoToque(eu: Athlete): void {
    const h = eu.hitter;
    if (h.toques === this.ultimoToqueVisto) return;
    this.ultimoToqueVisto = h.toques;

    this.vibrar(vibracaoDoToque(h.ultimaAcao ?? ''));
    if (h.ultimaQualidade < TOQUE.qualidadeMinima) this.queimouHa = 1.5;
    if (h.ultimaAcao === 'saque' || h.ultimaAcao === 'viagem') this.meusSaques++;
    this.hud.toqueDado({
      acao: h.ultimaAcao, qualidade: h.ultimaQualidade, leitura: h.ultimaLeitura, velocidade: h.ultimaVelocidade,
    });
  }

  /** O medidor da SUPER dos dois, e o aviso no quadro em que o meu enche. */
  private mostrarEnergia(arena: Arena, eu: Athlete | null): void {
    const { home, away } = arena;
    this.hud.energia(home.energia, home.parceiro?.energia ?? 0, away.energia, away.parceiro?.energia ?? 0);
    const pronta = eu !== null && eu.energia >= 1;
    if (pronta && !this.superEstavaPronta) {
      this.som.energiaCheia();
      this.hud.golpe('SUPER PRONTA', 'super');
    }
    this.superEstavaPronta = pronta;
  }

  /** A dupla de quem joga, se e' esta quadra que esta' na tela. */
  private minhaDupla(arena: Arena): Dupla | null {
    return this.player && this.minhaArena === arena ? arena.dupla(this.player.side) : null;
  }

  /**
   * Tudo que quem joga com voce diz: SUA! ou MINHA! na bola que vem do outro lado, a
   * chamada na hora de cortar, e um comentario depois do ponto.
   */
  private ouvirOParceiro(arena: Arena, dt: number): void {
    const dupla = this.minhaDupla(arena);
    if (!dupla) return;
    if (dupla.gritos !== this.gritosOuvidos) {
      this.gritosOuvidos = dupla.gritos;
      if (dupla.dono) {
        const sua = dupla.dono === this.player;
        this.hud.grito(sua ? 'SUA!' : 'MINHA!', sua);
        this.som.grito(sua);
      }
    }
    if (dupla.chamada !== this.chamadaOuvida) {
      this.chamadaOuvida = dupla.chamada;
      if (dupla.chamada) {
        this.hud.grito(`${dupla.chamada.qual}!`, true, dupla.chamada.lado);
        this.som.grito(true);
      }
    }
    if (this.fala.em > 0 && (this.fala.em -= dt) <= 0 && !this.festa) this.hud.fala(this.fala.texto);
  }

  /** As maos que se batem e a bola que volta pra mao, na quadra que esta' na tela. */
  private ouvirOIntervalo(arena: Arena): void {
    const { batidas, pegadas, arremessos } = arena.entrePontos;
    const o = this.doIntervalo;
    if (o.arena === arena) {
      if (batidas > o.batidas) this.som.maos();
      if (pegadas > o.pegadas) this.som.pegou();
      if (arremessos > o.arremessos) this.particulas.quique(arena.ball.posicao, 0, 0, 0.12);
    }
    o.arena = arena;
    o.batidas = batidas;
    o.pegadas = pegadas;
    o.arremessos = arremessos;
  }

  /** O ponto acabou de sair: escolhe o que o parceiro vai dizer dele. */
  private pensarNaFala(arena: Arena, ponto: Ponto): void {
    const eu = this.player;
    const dupla = this.minhaDupla(arena);
    if (!eu || !dupla) return;
    const { placar, pontosParaVencer } = arena.match;
    const falta = pontoDeJogo(placar.home, placar.away, pontosParaVencer);
    // Quem tomou o ponto sem encostar por ultimo nao errou o toque: nao chegou na bola.
    const errou = arena.ball.ultimoTocador?.side === eu.side ? arena.ball.ultimoTocador : dupla.dono;
    const quem = ponto.lado === eu.side ? this.ultimoDaDupla : errou;
    this.fala.texto = falaDoParceiro({
      nosso: ponto.lado === eu.side,
      dequem: quem === null ? null : quem === eu ? 'voce' : 'ele',
      destaque: ponto.destaque,
      porUm: falta === null || falta === 'ambos' ? falta : falta === eu.side ? 'nos' : 'eles',
    }, this.fala.vez++);
    this.fala.em = ESPERA_DA_FALA;
  }

  /** No ar e perto da rede, o botao de levantar LARGA. O do toque muda de nome na hora. */
  private get daPraLargar(): boolean {
    const eu = this.online?.papel === 'visitante' ? this.arenaEmFoco.away : this.player;
    return eu !== null && !eu.motor.noChao && !eu.motor.mergulhando && eu.daPraLargar();
  }

  /**
   * O HUD que mora NO LANCE: o medidor abraca o atleta, o anel abraca a bola, e
   * a seta mostra a bola que saiu por cima da tela.
   *
   * Roda depois da camera — do `rig` E do voo que sai do menu —, senao tudo
   * aqui anda um quadro atrasado em relacao ao que abraca.
   */
  private posicionarHud(): void {
    const visitante = this.online?.jogando === true && this.online.papel === 'visitante';
    const foco = this.arenaEmFoco;
    const eu = visitante ? foco.away : this.minhaArena === foco ? this.player : null;
    const jogando = !this.festa && (this.state === 'playing' || (this.state === 'paused' && this.online?.jogando === true));
    if (!eu || !jogando) {
      foco.markers.esconderAnel();
      this.hud.bolaFora(null);
      this.hud.ancorarOGrito(null);
      return;
    }

    // `lookAt` mexe no giro e nao na matriz; sem isto a conta sai da camera de
    // um quadro atras.
    this.camera.updateMatrixWorld();
    const largura = window.innerWidth;
    const altura = window.innerHeight;

    const pes = eu.motor.posicao;
    _noQuadro.set(pes.x, pes.y, pes.z).project(this.camera);
    const yDosPes = _noQuadro.y;
    _noQuadro.set(pes.x, pes.y + ATHLETE.height, pes.z).project(this.camera);
    const corpo = Math.abs(((_noQuadro.y - yDosPes) / 2) * altura);
    const xDoCorpo = ((_noQuadro.x + 1) / 2) * largura;
    const yDoCorpo = ((1 - (_noQuadro.y + yDosPes) / 2) / 2) * altura;

    // O aviso do toque sai do lado pra onde a bola NAO vai: em cima dela, ele
    // tampava justo o que se precisa ver em seguida. Subindo reto, vai pro lado
    // da tela em que sobra espaco.
    const bola = foco.ball.mesh.position;
    _noQuadro.copy(bola).addScaledVector(foco.ball.velocidade, 0.35).project(this.camera);
    const desvio = _noQuadro.z > 1 ? 0 : ((_noQuadro.x + 1) / 2) * largura - xDoCorpo;
    const livre = Math.abs(desvio) < corpo * 0.2 ? (xDoCorpo < largura / 2 ? 1 : -1) : desvio > 0 ? -1 : 1;
    this.hud.ancorar(xDoCorpo, yDoCorpo, corpo, livre);

    const com = eu.parceiro?.motor.posicao;
    if (com) {
      _noQuadro.set(com.x, com.y + ATHLETE.height + 0.1, com.z).project(this.camera);
      this.hud.ancorarOGrito(((_noQuadro.x + 1) / 2) * largura, ((1 - _noQuadro.y) / 2) * altura);
    }

    const vivo = visitante ? this.online!.fotos.ultima?.e === 'rally' : foco.match.rallyVivo;
    const abertura = vivo ? eu.aberturaDoToque : null;
    if (abertura === null) foco.markers.esconderAnel();
    else foco.markers.mostrarAnel(bola, abertura, this.meusToquesNaJogada(eu, visitante) >= foco.match.maxToques - 1);

    // Presa na mao ou parada na areia, a bola nao se perde de vista.
    if (foco.ball.presa || foco.ball.parada) {
      this.hud.bolaFora(null);
      return;
    }
    _noQuadro.copy(bola).applyMatrix4(this.camera.matrixWorldInverse);
    // Passando por cima da camera, ela esta' ATRAS do plano de corte, e
    // projetar ali devolveria o ponto espelhado.
    const atras = _noQuadro.z > -0.5;
    const ladoDela = Math.sign(_noQuadro.x) || 1;
    _noQuadro.copy(bola).project(this.camera);
    if (atras) this.hud.bolaFora(ladoDela > 0 ? largura : 0, bola.y);
    else if (_noQuadro.y > 1) this.hud.bolaFora(((_noQuadro.x + 1) / 2) * largura, bola.y);
    else this.hud.bolaFora(null);
  }

  /** Quantos toques o meu lado ja' deu nesta jogada. No visitante, pela foto. */
  private meusToquesNaJogada(eu: Athlete, visitante: boolean): number {
    if (!visitante) return this.arenaEmFoco.match.toquesDoLado(eu.side);
    return this.online?.fotos.ultima?.tl[1] ?? 0;
  }

  /** A arena em que voce esta' jogando. `null` enquanto voce anda pela areia. */
  get minhaArena(): Arena | null {
    return this.arenas.find((a) => a.humano !== null) ?? null;
  }

  /**
   * Entra numa quadra, no lugar do bot daquele lado.
   *
   * A partida NAO recomeca: placar, saque e contagem de toques continuam de
   * pe'. E' o mesmo caminho que um jogador remoto vai usar quando houver rede —
   * entrar e sair sao operacoes da Arena, e nao do mundo em volta dela.
   *
   * Voce entra com o corpo que montou (`meuVisual`). A cor do LADO fica na
   * capsula, que e' o que aparece enquanto as pecas nao chegam.
   */
  entrarNaQuadra(arena: Arena, lado: Side): void {
    if (this.player) return;

    const humano = new Human(
      MEU_NOME,
      lado,
      lado === 'home' ? COLORS.home : COLORS.away,
      arena.court,
      arena.ball,
      arena.rally,
    );
    humano.camera = this.camera;
    humano.input = this.input;
    humano.vestir(this.meuVisual);
    arena.ocupar(lado, humano);
    this.player = humano;
    this.acertarOFormato();
    // Hitter novo, contador novo: sem isto o primeiro toque na quadra nova
    // passaria despercebido ou dispararia um aviso que nao aconteceu.
    this.ultimoToqueVisto = 0;

    this.banhista.objeto.visible = false;
    this.hud.dicaDaPraia(null);
    this.hud.esconderAvisoDeQuadra();

    // Dentro da quadra o cursor volta a ser cursor: e' por ele que a mira
    // resolve um ponto no chao.
    this.input.destravarPonteiro();

    this.focar(arena);
    this.rig.jogar(arena.court, lado, humano.objeto, arena.ball.mesh);
  }

  /**
   * Sai da quadra e vai a pe' pra areia.
   *
   * Um bot assume no seu lugar na hora. Sair no meio de um rally significa que
   * a bola que vinha pra voce vai pro bot — que e' o que aconteceria numa
   * quadra de verdade se voce saisse andando.
   */
  sairDaQuadra(): void {
    const arena = this.minhaArena;
    const humano = this.player;
    if (!arena || !humano) return;

    const lado = humano.side;
    arena.saidaDe(lado, _ponto);
    arena.court.direcaoParaRede(lado, _olhar);

    // `liberar` DESCARTA o humano: nada pode ler `this.player` depois disto.
    arena.liberar(lado);
    // Os bots que assumem jogam o set inteiro, e nao o amistoso curto que voce
    // tinha escolhido pra voce.
    arena.match.pontosParaVencer = MATCH.pointsToWin;
    this.player = null;
    this.acertarOFormato();

    this.banhista.colocarEm(_ponto, _olhar);
    this.banhista.objeto.visible = true;
    this.rig.passear(this.banhista.objeto);
    this.hud.esconderAvisoDeQuadra();

    // Fora da quadra o mouse vira camera, e camera pede cursor capturado: solto,
    // ele para de andar na borda da tela e o giro morre no meio.
    this.input.travarPonteiro();

    // O placar volta a ser de CPU contra CPU: quem estava escrito ali era voce,
    // e voce acabou de sair.
    this.focar(arena);
  }

  /**
   * Girar a camera com o mouse. So' fora da quadra.
   *
   * Exige BOTAO SEGURADO, e nao mouse solto. Sem pointer lock o cursor tem uma
   * posicao na tela que importa — e' por ela que a mira do jogo se resolve — e
   * uma camera que gira com o cursor solto giraria tambem quando a mao so'
   * atravessa a tela pra chegar em outro canto. Arrastar e' a intencao dita.
   *
   * Qualquer botao serve: aqui nenhum deles tem outro trabalho.
   */
  private girarACamera(): void {
    /**
     * Com o cursor capturado, mover o mouse ja' gira: e' pra isso que ele foi
     * capturado. Sem captura ainda da' pra girar ARRASTANDO com qualquer botao
     * — e sem captura acontece de verdade, porque o navegador recusa enquanto
     * nao houver gesto do usuario e desfaz a captura a cada Esc.
     *
     * Exigir botao no caso solto nao e' teimosia: sem captura o cursor tem uma
     * posicao na tela que importa, e uma camera que girasse com o cursor solto
     * giraria tambem quando a mao so' atravessa a tela pra chegar noutro canto.
     */
    const gira = this.input.ponteiroTravado
      || this.input.controleGirando
      || this.input.isMouseDown(0)
      || this.input.isMouseDown(1)
      || this.input.isMouseDown(2);

    if (gira) this.rig.orbitar(this.input.arrasteX, this.input.arrasteY);
  }

  /** A quadra mais perto de quem anda, e por qual lado ele esta' chegando. */
  private quadraMaisPerto(): { arena: Arena; lado: Side; distancia: number } | null {
    let melhor: { arena: Arena; lado: Side; distancia: number } | null = null;

    for (const arena of this.arenas) {
      const { lado, distancia } = arena.ladoMaisPerto(this.banhista.posicao);
      if (!melhor || distancia < melhor.distancia) melhor = { arena, lado, distancia };
    }
    return melhor;
  }

  /**
   * O que ha' em volta de quem esta' andando.
   *
   * O placar do HUD acompanha a quadra mais perto — atravessar a praia devia
   * dar a sensacao de passar por jogos, nao a de carregar um placar de uma
   * partida que voce nem esta' vendo.
   *
   * So' vale com a camera atras de VOCE. Se ela estiver assistindo outra
   * quadra, trocar o placar por proximidade mostraria um placar que nao e' o da
   * quadra na tela.
   */
  private atualizarPasseio(): void {
    this.quadraAoAlcance = false;
    if (this.rig.modoAtual !== 'passeio') {
      this.hud.dicaDaPraia(null);
      return;
    }

    const perto = this.quadraMaisPerto();
    if (!perto) return;

    if (perto.arena !== this.arenaEmFoco) this.focar(perto.arena);

    if (perto.distancia > PASSEIO.alcanceDeEntrada) {
      // Longe de tudo, a dica vira o aviso de que o mouse esta' solto — que e'
      // a unica coisa que o jogador precisa saber pra girar a camera de novo.
      if (this.input.usandoToque) this.hud.dicaDaPraia('ARRASTE O DEDO PRA GIRAR A CAMERA');
      else this.hud.dicaDaPraia(this.input.ponteiroTravado ? null : 'GIRAR A CAMERA COM O MOUSE', 'CLIQUE');
      return;
    }
    this.quadraAoAlcance = true;

    const nome = PRAIA[this.arenas.indexOf(perto.arena)]?.nome ?? perto.arena.id;
    const cor = perto.lado === 'home' ? 'AZUL' : 'VERMELHO';
    this.hud.dicaDaPraia(`ENTRAR NA QUADRA ${nome}, LADO ${cor}`, this.nomeDaAcao('entrar'));
  }

  /** Entra na quadra mais perto, se houver uma ao alcance. */
  private entrarNaQuadraMaisPerto(): void {
    const perto = this.quadraMaisPerto();
    if (!perto || perto.distancia > PASSEIO.alcanceDeEntrada) return;
    this.entrarNaQuadra(perto.arena, perto.lado);
  }

  /** A arena que a camera esta' mostrando. Pode nao ser a do jogador. */
  get arenaEmFoco(): Arena {
    return this.arenas[this.arenaFoco] ?? this.arenas[0]!;
  }

  /**
   * Troca a quadra que a camera mostra.
   *
   * Assistir e' a mesma coisa que jogar, menos o atleta: a camera prende na
   * quadra escolhida e o HUD passa a contar aquele placar. Nao ha' modo
   * espectador separado — ha' uma camera que pode olhar pra outro lugar.
   */
  assistir(indice: number): void {
    const destino = this.arenas[((indice % this.arenas.length) + this.arenas.length) % this.arenas.length];
    if (!destino) return;
    // Ja' estou olhando pra ela com o enquadramento certo: nao ha' o que fazer,
    // e refazer daria um tranco de camera por tecla apertada a' toa.
    if (destino === this.arenaEmFoco && this.rig.modoAtual !== 'passeio') return;

    this.focar(destino);

    // A camera segue o humano na sua quadra; nas outras, enquadra a quadra
    // inteira de fora — e' o ponto de vista de quem assiste, nao o de quem joga.
    const humano = destino.humano;
    if (humano) this.rig.jogar(destino.court, humano.side, humano.objeto, destino.ball.mesh);
    else this.rig.assistir(destino.court, destino.ball.mesh);

    this.hud.avisoDeQuadra(PRAIA[this.arenaFoco]?.nome ?? destino.id, humano !== null);
  }

  /**
   * Faz uma arena ser a que alimenta o HUD. Nao mexe na camera.
   *
   * Foco e ENQUADRAMENTO sao duas coisas: quem anda pela areia troca o placar
   * da tela ao passar por uma quadra sem que a camera saia de cima dele.
   */
  private focar(arena: Arena): void {
    this.desligarEventosDaArena(this.arenaEmFoco);
    this.arenaFoco = this.arenas.indexOf(arena);
    this.ligarEventosDaArena(arena);

    this.hud.definirLados(ladoDoPlacar(arena.home), ladoDoPlacar(arena.away));
    this.mostrarPlacar(arena.match.placar.home, arena.match.placar.away, arena.match.pontosParaVencer);

    /**
     * A linha de saque tambem, e nao so' o placar.
     *
     * Ela so' muda por EVENTO, e evento a gente perde ao trocar de arena: quem
     * sai da quadra no meio do rally fica com o saque na mao pelo resto da
     * partida dos bots, e o relogio dele junto.
     */
    this.hud.saque(arena.match.quemSaca, arena.match.atletaDoSaque === arena.humano);
  }

  /** O placar, ate' quanto vai, e se o proximo ponto pode acabar com ele. */
  private mostrarPlacar(home: number, away: number, alvo: number): void {
    this.placarNaTela.home = home;
    this.placarNaTela.away = away;
    this.placarNaTela.alvo = alvo;
    this.acertarAHora();
    this.hud.alvoDaPartida(alvo);
    this.hud.placar(home, away);
    this.hud.pontoDeJogo(pontoDeJogo(home, away, alvo));
    this.escreverNaParede();
  }

  /** O placar da parede do ginasio, com o que esta' na tela. */
  private escreverNaParede(): void {
    if (!this.ginasio || !this.noGinasio) return;
    const { home, away } = this.arenaEmFoco;
    this.ginasio.placar(
      { ...daParede(home), pontos: this.placarNaTela.home }, { ...daParede(away), pontos: this.placarNaTela.away },
    );
  }

  /**
   * Tab: volta a camera pra voce.
   *
   * Pra sua quadra se voce esta' jogando; pro seu corpo se voce esta' na areia.
   * Nos dois casos e' a mesma promessa — a tecla devolve o controle.
   */
  voltarPraMinhaQuadra(): void {
    const minha = this.minhaArena;
    if (minha) {
      this.assistir(this.arenas.indexOf(minha));
      return;
    }

    this.rig.passear(this.banhista.objeto);
    this.hud.esconderAvisoDeQuadra();
  }

  /**
   * Liga os eventos da partida ao HUD.
   *
   * So' UMA arena por vez alimenta o HUD: a que esta' em foco. As outras jogam
   * caladas — dez partidas gritando placar na mesma tela nao seria informacao,
   * seria barulho.
   */
  private ligarEventosDaArena(arena: Arena): void {
    const nomeDe = (lado: 'home' | 'away'): string =>
      (lado === 'home' ? arena.home : arena.away).nome;

    arena.match.eventos.placarMudou = (home, away) => this.mostrarPlacar(home, away, arena.match.pontosParaVencer);
    // Em dupla o saque do meu lado pode ser do parceiro: o aviso e' de quem esta' com a bola.
    arena.match.eventos.saqueMudou = (lado) => this.hud.saque(lado, arena.match.atletaDoSaque === arena.humano);
    arena.match.eventos.pontoFeito = (ponto) => {
      const meu = arena.humano ? arena.humano.side === ponto.lado : null;
      this.anunciarOPonto(ponto, nomeDe(ponto.lado), meu);
      this.pensarNaFala(arena, ponto);
      if (this.online?.jogando) this.online.conexao.enviar({ tipo: 'ponto', ...ponto });
      const quem = arena.ball.ultimoTocador?.side;
      this.rastro.mostrar(this.gravadorDoLance, quem === 'home' ? COLORS.home : quem === 'away' ? COLORS.away : 0xffffff);
      if (meu === false) this.pontosPerdidos++;
    };
    arena.ball.ouvinte = this.ouvinteDaBola;
    arena.match.eventos.partidaAcabou = (vencedor) => {
      if (arena.humano) this.terminarPartida(vencedor === arena.humano.side);
    };
    arena.match.eventos.estadoMudou = (estado) => {
      if (estado !== 'esperandoSaque') this.hud.esconderDicaDeSaque();
      // O rastro vive no intervalo; o proximo lance o apaga.
      if (estado === 'esperandoSaque' || estado === 'rally') {
        this.rastro.esconder();
        this.gravadorDoLance.zerar();
      }
    };
  }

  /**
   * O ponto, na tela e no ouvido. O visitante do online chama daqui tambem,
   * quando a noticia chega. `meu` e' null pra quem so' assiste.
   */
  private anunciarOPonto(ponto: Ponto, nome: string, meu: boolean | null): void {
    this.hud.ponto(ponto, chamadaDoPonto(nome, this.arenaEmFoco.emDupla));
    this.som.apito();
    // Ponto seu anima mais o publico; jogada com nome e rally comprido, tambem.
    // Na praia ele e' menor.
    const grito = (meu ? 0.75 : 0.35) + (ponto.destaque ? 0.2 : 0);
    this.som.torcida(grito * (this.quadraUnica ? 1 : 0.7) + this.animo * 0.25);
    if (meu === false) this.vibrar(VIBRACAO.pontoContra);
  }

  /** Desliga o HUD de uma arena, pra ela jogar em silencio. */
  private desligarEventosDaArena(arena: Arena): void {
    arena.ball.ouvinte = null;
    arena.markers.esconderAnel();
    this.limparOsEfeitos();
    this.gravadorDoLance.zerar();
    arena.match.eventos.placarMudou = undefined;
    arena.match.eventos.saqueMudou = undefined;
    arena.match.eventos.pontoFeito = undefined;
    arena.match.eventos.partidaAcabou = undefined;
    arena.match.eventos.estadoMudou = undefined;
  }

  /**
   * A volta da camera atras do menu. Roda no RELOGIO (`cru`, sem o teto do
   * dt): o mundo esta' parado, e o que anda aqui e' so' o olhar.
   */
  private cameraDoMenu(dt: number): void {
    const c = MENU_CAMERA;
    if (!POUCO_MOVIMENTO) this.faseDoMenu += Math.min(dt, 0.1) * c.velocidade;
    const giro = c.meio + Math.sin(this.faseDoMenu) * c.abertura;
    this.arenaEmFoco.court.paraMundo(_centroDoMenu.set(0, 0, 0), _centroDoMenu);
    this.camera.position.set(
      _centroDoMenu.x + Math.sin(giro) * c.raio,
      c.altura,
      _centroDoMenu.z + Math.cos(giro) * c.raio,
    );
    this.camera.lookAt(_centroDoMenu.x, c.alturaDoOlhar, _centroDoMenu.z);
    this.camera.rotateY(c.desvio);

    // Voltando do criador: da pose de la' ate' a volta, sem corte seco.
    const v = this.voltaAoMenu;
    if (v) {
      v.t = POUCO_MOVIMENTO ? 1 : Math.min(1, v.t + Math.min(dt, 0.1) / CRIADOR.voo);
      const e = suave(v.t);
      _destinoDoVoo.copy(this.camera.position);
      _giroDoVoo.copy(this.camera.quaternion);
      this.camera.position.lerpVectors(v.posicao, _destinoDoVoo, e);
      this.camera.quaternion.slerpQuaternions(v.giro, _giroDoVoo, e);
      if (v.t >= 1) this.voltaAoMenu = null;
    }

    this.poseDoMenu ??= { posicao: new THREE.Vector3(), giro: new THREE.Quaternion() };
    this.poseDoMenu.posicao.copy(this.camera.position);
    this.poseDoMenu.giro.copy(this.camera.quaternion);
  }

  /**
   * Sai do menu VOANDO: da pose em que o menu deixou a camera ate' atras do
   * jogador, em `VOO_DO_MENU` segundos. Sem isto o corte seria seco — a quadra
   * do menu some e a de jogo aparece.
   *
   * Duracao FIXA, e nao o amaciamento da camera de jogo: aquele e' feito pra
   * seguir um atleta que corre, e do outro lado da quadra ele levava mais de
   * dois segundos pra chegar — com o relogio do saque ja' correndo.
   *
   * Chamar DEPOIS de focar a quadra. Na areia (passeio) nao voa: aquela camera
   * e' rigida e ignoraria a pose.
   */
  private voarDoMenu(): void {
    const pose = this.poseDoMenu;
    this.poseDoMenu = null;
    if (!pose || this.rig.modoAtual === 'passeio') return;
    this.voo = { posicao: pose.posicao, giro: pose.giro, t: POUCO_MOVIMENTO ? 1 : 0 };
    this.aplicarVoo(0);
  }

  /**
   * Um quadro do voo. O destino e' onde a camera de jogo quer estar AGORA
   * (`encaixar`), e nao onde ela estava na largada: o jogador pode andar
   * durante o voo, e a camera chega nele, e nao no lugar vazio de antes.
   */
  private aplicarVoo(dt: number): void {
    const v = this.voo;
    if (!v) return;
    v.t = Math.min(1, v.t + dt / VOO_DO_MENU);
    this.rig.encaixar();
    const e = v.t * v.t * (3 - 2 * v.t);
    _destinoDoVoo.copy(this.camera.position);
    _giroDoVoo.copy(this.camera.quaternion);
    this.camera.position.copy(v.posicao).lerp(_destinoDoVoo, e);
    this.camera.quaternion.copy(v.giro).slerp(_giroDoVoo, e);
    if (v.t >= 1) this.voo = null;
  }

  private render(): void {
    // O contador do three e' zerado no comeco de cada quadro: ler ANTES.
    const alvo = this.renderer.getDrawingBufferSize(_bufSize);
    const escala = `${Math.round(this.escalaDeResolucao * 100)}%${this.resolucaoFixa === null ? ' auto' : ''}`;
    this.perf.sample(this.lastFrameDt, this.renderer.info, alvo.x, alvo.y, escala);

    /**
     * O tremor e o soco da lente entram SO' em volta do desenho, e saem.
     *
     * A camera de jogo se amacia a partir de onde ela esta', e a mira do mouse
     * sai dela: um tremor escrito de verdade na posicao viraria deriva da
     * camera e faria o ponto mirado sambar no chao.
     */
    const c = this.camera;
    const t = this.impacto.tremor(_tremor);
    const mexe = this.tremorLigado && this.state === 'playing' && (t.soco > 0 || t.giroX !== 0);
    this.imagem.puxao = mexe ? t.soco : 0;
    if (!mexe) {
      this.imagem.desenhar(this.scene, c);
      return;
    }
    _poseSemTremor.copy(c.position);
    _giroSemTremor.copy(c.quaternion);
    const fov = c.fov;
    c.translateX(t.x);
    c.translateY(t.y);
    c.quaternion.multiply(_giroDoTremor.setFromEuler(_eulerDoTremor.set(t.giroX, t.giroY, t.giroZ)));
    c.fov = fov - t.fov;
    c.updateProjectionMatrix();
    this.imagem.desenhar(this.scene, c);
    c.position.copy(_poseSemTremor);
    c.quaternion.copy(_giroSemTremor);
    c.fov = fov;
    c.updateProjectionMatrix();
  }

  /**
   * A lente deste quadro. So' muda numa tela em pe' (`campoVertical`), e so' em
   * jogo: no menu e na festa o assunto esta' no meio, e vale a de sempre. Nos voos
   * entre um e outro ela vai junto com a camera.
   */
  private acertarLente(): void {
    const c = this.camera;
    let jogo = 1;
    if (this.state === 'menu') jogo = 0;
    else if (this.festa) jogo = 1 - (POUCO_MOVIMENTO && this.festa.voo ? 1 : vooDaFesta(this.festa.t));
    else if (this.voo) jogo = suave(this.voo.t);
    let fov = CAMERA.fov + (campoVertical(c.aspect) - CAMERA.fov) * jogo;
    if (this.criador) fov = lerp(this.criador.de.campo, this.criador.campo, suave(this.criador.t));
    else if (this.voltaAoMenu) fov = lerp(this.voltaAoMenu.campo, fov, suave(this.voltaAoMenu.t));
    if (fov === c.fov) return;
    c.fov = fov;
    c.updateProjectionMatrix();
    esconderPlacasPerto(fov > CAMERA.fov ? CAMERA.placaPerto : 0);
  }

  private get escalaDeResolucao(): number {
    return this.resolucaoFixa ?? this.resolucaoAutomatica.escala;
  }

  /** So' a densidade de pixels: e' o que a resolucao automatica muda. */
  private aplicarEscala(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, densidadeMaxima()) * this.escalaDeResolucao);
  }

  private onResize = (): void => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.aplicarEscala();
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.input.dispose();
    for (const d of this.descartaveis) d.dispose();
    // O modelo e' UM: as arenas so' tem clones, que compartilham geometria e
    // material. Quem descarta e' o molde, e uma vez so'.
    this.modeloDaQuadra?.dispose();
    this.corpos?.dispose();
    descartarGeometriasDeAtleta();
    this.renderer.dispose();
  }
}
