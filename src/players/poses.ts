import * as THREE from 'three';
import { CLIPE_DO_TOQUE } from './animacoes';
import type { Acao } from './Hitter';

/**
 * As animacoes que o pack nao tem: pulo, mergulho e os gestos de bola.
 *
 * Escritas a mao, como numero e comentario, igual ao resto do projeto — e nao
 * como arquivo binario que ninguem revisa.
 *
 * A DECISAO que faz isto ser viavel: a pose nao diz "gire o ombro 40 graus em
 * X". Ela diz PRA ONDE O OSSO APONTA, em espaco do corpo, e o quaternion sai de
 * uma conta. O motivo e' que este rig e' feito a mao e os eixos locais do braco
 * esquerdo e do direito NAO sao espelhados: escrever angulo por eixo exigiria
 * decorar cada osso e ainda erraria calado na hora de espelhar uma pose.
 *
 * Medido com uma sonda no proprio .glb: o corpo olha pra +Z, cima e' +Y, e a
 * DIREITA do corpo e' -X — a mesma convencao do `controle.ts`.
 */

/** Direcoes em espaco do CORPO. Somar e misturar: tudo e' normalizado depois. */
const F = [0, 0, 1];      // frente
const T = [0, 0, -1];     // tras
const C = [0, 1, 0];      // cima
const B = [0, -1, 0];     // baixo
const D = [-1, 0, 0];     // direita do corpo
const E = [1, 0, 0];      // esquerda do corpo

/** Mistura direcoes com peso. `mix([B,3],[F,1])` e' "pra baixo, puxando pra frente". */
function mix(...partes: Array<[number[], number]>): number[] {
  const v = [0, 0, 0];
  for (const [d, p] of partes) for (let i = 0; i < 3; i++) v[i]! += d[i]! * p;
  return v;
}

/** Uma pose: por osso, pra onde a ponta dele aponta. Osso ausente fica em repouso. */
export type Pose = Record<string, number[]>;

/**
 * Onde os pes pisam, quando nao e' embaixo do quadril. Tudo em metros.
 *
 * Com os dois pes colados, todo gesto de pe' tinha a mesma metade de baixo: um
 * soldado em posicao de sentido. Quem joga pisa largo, com um pe' na frente.
 */
export interface Base {
  /** Cada pe' pra fora do quadril. */
  abrir: number;
  /** O pe' esquerdo este tanto a' frente, e o direito este tanto atras. */
  passo?: number;
  /** O quadril sai do meio dos pes: pra esquerda do corpo, e pra frente. */
  peso?: readonly [number, number];
}

/** Um quadro-chave: um instante e a pose nele. */
export interface Quadro {
  t: number;
  pose: Pose;
  /** Quanto o quadril desce, em metros. Ver `pernasDe`. */
  descer: number;
  /** Sem ela, os pes ficam embaixo do quadril. */
  base?: Base;
  /**
   * Torcao de um osso em torno de si mesmo, em radianos, depois de apontar.
   *
   * `apontar` deixa esse giro livre, e na maioria dos ossos ninguem ve'. Na
   * MAO ve': o repouso do rig tem a palma virada pro corpo, polegar pra cima,
   * e segurar a bola por baixo pede a palma pra cima. O osso continua
   * apontando pro mesmo lugar; so' gira em volta do proprio eixo.
   */
  giros?: Record<string, number>;
}

export interface Receita {
  nome: string;
  duracao: number;
  quadros: Quadro[];
  /**
   * So' do peito pra cima, tocando POR CIMA do clipe de baixo.
   *
   * O clipe nao leva perna, quadril nem pe': quem manda neles continua sendo o
   * `Idle` ou o `Walk` que estiver tocando, e o `Animador` mistura este com
   * peso alto so' nos ossos que ele escreve. E' o que deixa o sacador segurar
   * a bola ANDANDO — um clipe de corpo inteiro faria o boneco deslizar de pe'
   * parado. Sem pernas, `descer` tem que ser zero: nao ha' quadril pra baixar.
   */
  camada?: boolean;
  /**
   * Anda em CICLO, como os do pack, em vez de parar no ultimo quadro.
   *
   * E' o caso de quem comemora: o corpo fica naquilo ate' o ponto seguinte. O
   * primeiro e o ultimo quadro tem que ser iguais, senao a volta da' um tranco.
   */
  ciclo?: boolean;
  /** De mao fechada, o clipe inteiro. Ver `fecharPunhos`. */
  punho?: boolean;
}

/**
 * POR QUE TODO GESTO COMECA NO CONTATO.
 *
 * O atleta so' sabe que tocou a bola DEPOIS de tocar: o `Hitter` resolve o
 * toque e a bola sai no mesmo quadro. Nao ha' aviso previo pra armar o braco.
 *
 * Entao o quadro t=0 de cada gesto e' a pose DO CONTATO, e o resto do clipe e'
 * o acompanhamento. Quem faz o papel da armada e' a propria mistura entre
 * clipes: o braco sai de onde estava e chega na pose de contato em
 * `CRUZAMENTO_DO_GESTO` — curto de proposito, porque uma armada longa faria a
 * bola sair antes da mao chegar. Fica um golpe seco, que e' como um ataque de
 * verdade se parece; uma armada de 0,2 s ficaria visivelmente fora de hora.
 *
 * E a pose de contato dos golpes FICA por `CONTATO` segundos antes de varrer.
 * A mistura gasta 0,06 s chegando nela, e a varrida comecava junto: o braco no
 * alto, que e' a pose que diz "cortada", nunca aparecia na tela.
 */
const CONTATO = 0.07;

// ------------------------------------------------------- pernas e agachamento

/**
 * Medidas da perna, tiradas do proprio esqueleto (`medirPerna`).
 *
 * Servem pra uma conta so', e importante: as pernas deste rig penduram no
 * `Body`, nao sustentam ele. Dobrar o joelho NAO abaixa o quadril — levanta o
 * pe'. Quem agacha e' o `Body` descendo, e ai o joelho tem que dobrar o tanto
 * exato pra sola continuar na areia. Uma coisa sem a outra da' boneco flutuando
 * ou pe' enterrado, e foi o primeiro defeito que apareceu ao medir.
 *
 * Medidas, e nao numeros fixos, porque sao dois esqueletos: o do homem tem
 * coxa de 0,433 m e quadril a 0,93; o da mulher, coxa de 0,482 e quadril a 1,0
 * — mesma altura, perna mais comprida. Com os numeros do homem, a mulher
 * agachava com o pe' 7 cm acima da areia.
 */
export interface MedidaDaPerna {
  /** Coxa e canela tem o mesmo comprimento. */
  osso: number;
  /** Altura da juncao da coxa, em repouso. */
  quadril: number;
  /** Altura do tornozelo (a ponta da canela), em repouso. */
  tornozelo: number;
  /**
   * O eixo LOCAL de cada osso da perna que fica de lado, apontando pra +X do
   * corpo — o eixo do joelho. Ver `orientarPerna`.
   */
  lateral: ReadonlyMap<string, THREE.Vector3>;
}

/**
 * As pernas que mantem os pes no chao com o quadril `descer` metros mais baixo, e
 * o eixo em que cada joelho dobra.
 *
 * Coxa e canela tem o mesmo comprimento, entao as duas fazem o MESMO angulo com a
 * reta que vai do quadril ao tornozelo: a coxa pra frente dela, a canela pra tras.
 * O angulo sai do cosseno do vao. Com os pes embaixo do quadril a reta e' a
 * vertical; com a perna aberta ela inclina, e o eixo do joelho inclina junto —
 * joelho e' dobradica, e os dois ossos dela tem que girar no mesmo eixo.
 */
function pernasDe(descer: number, perna: MedidaDaPerna, base: Base = PES_JUNTOS): { pose: Pose; joelho: Pose } {
  const desce = perna.quadril - descer - perna.tornozelo;
  const [pesoX, pesoZ] = base.peso ?? [0, 0];
  const pose: Pose = {};
  const joelho: Pose = {};
  for (const [lado, s] of [['L', 1], ['R', -1]] as const) {
    const x = s * base.abrir - pesoX;
    const z = s * (base.passo ?? 0) - pesoZ;
    const longe = Math.hypot(x, desce, z);
    const u = [x / longe, -desce / longe, z / longe];
    // A frente, sem a parte dela que vai ao longo da perna.
    const k = [-u[2]! * u[0]!, -u[2]! * u[1]!, 1 - u[2]! * u[2]!];
    const kk = Math.hypot(k[0]!, k[1]!, k[2]!);
    const cos = Math.min(1, longe / (2 * perna.osso));
    const sen = Math.sqrt(1 - cos * cos) / kk;
    pose[`UpperLeg${lado}`] = u.map((c, i) => c * cos + k[i]! * sen);
    pose[`LowerLeg${lado}`] = u.map((c, i) => c * cos - k[i]! * sen);
    joelho[`UpperLeg${lado}`] = joelho[`LowerLeg${lado}`] = [desce, x, 0];
  }
  return { pose, joelho };
}

const PES_JUNTOS: Base = { abrir: 0 };

/** Os ossos que `pernasDe` escreve. Entram em todo clipe, escritos ou nao. */
const PERNAS = ['UpperLegR', 'LowerLegR', 'UpperLegL', 'LowerLegL'] as const;

/**
 * Os PES, e a canela que cada um segue.
 *
 * `FootL` e `FootR` nao sao os pes da cadeia da perna: sao alvos de IK
 * pendurados no `Root`. E a pele do sapato e' presa a DOIS ossos — o cano a'
 * canela, a sola ao `Foot`. As animacoes do pack movem o `Foot` em todo quadro;
 * as escritas aqui nao moviam, e o pe' ficava parado onde estava enquanto a
 * canela ia embora. A pele esticava entre os dois, e o sapato virava uma
 * prancha de meio metro no chao — no pulo de forma gritante, e em TODO gesto de
 * leve, porque a pose de repouso deste modelo e' um passo de caminhada e as
 * pernas "de pe'" daqui poem o tornozelo embaixo do quadril, longe dali.
 *
 * Por isso todo clipe grava os dois pes, quadro a quadro — ver `pesDoQuadro`.
 */
const PES = [['FootL', 'LowerLegL'], ['FootR', 'LowerLegR']] as const;

/**
 * Um quadro-chave. `pose` e' so' o que a receita escreveu a mao.
 *
 * As pernas vem por baixo, de `pernasDe`, na hora de montar o clipe — e o que a
 * receita escrever sobre perna VENCE. E' como pulo e mergulho recolhem e
 * esticam as pernas, que nesses dois nao estao pisando em nada.
 */
function quadro(t: number, descer: number, pose: Pose, giros?: Record<string, number>): Quadro {
  return giros ? { t, descer, pose, giros } : { t, descer, pose };
}

/** Os mesmos quadros, pisando nesta base. */
function sobre(base: Base, ...quadros: Quadro[]): Quadro[] {
  return quadros.map((q) => ({ ...q, base }));
}

/** A pose do contato de um golpe, parada por `CONTATO` segundos. */
function segurando(descer: number, pose: Pose): [Quadro, Quadro] {
  return [quadro(0, descer, pose), quadro(CONTATO, descer, pose)];
}

// ---------------------------------------------------------------- as poses

/**
 * PULO.
 *
 * O jogo ja' controla a ALTURA — o corpo sobe pela fisica, nao pela animacao.
 * O que falta e' a pose: bracos subindo e pernas recolhidas. Dois quadros so',
 * e de proposito: o salto dura 0,59 s e um ciclo com muito movimento dentro
 * dessa janela vira tremor.
 *
 * O clipe comeca com os bracos JA' na metade da subida. A armada acontece no
 * chao, antes de decolar, e quando este clipe entra o atleta ja' saiu — comecar
 * de braco caido seria remar no ar.
 */
const PULO: Receita = {
  nome: 'Pulo',
  duracao: 0.6,
  quadros: [
    quadro(0, 0, {
      // Quase na horizontal: o braco deste modelo tem 42 cm e o ombro esta' a
      // 1,37 m, entao um levantar de 45 graus ja' poe a mao acima da cabeca. Pra
      // o salto ter subida visivel, o quadro de saida tem que comecar baixo.
      UpperArmR: mix([C, 0.4], [F, 1]), LowerArmR: mix([C, 0.8], [F, 1]),
      UpperArmL: mix([C, 0.4], [F, 1]), LowerArmL: mix([C, 0.8], [F, 1]),
      /**
       * Perna quase ESTICADA e embaixo do corpo: e' a saida do chao, a perna
       * que acabou de empurrar. A primeira versao jogava coxa E canela pra
       * tras, e o corpo inteiro virava uma diagonal — de lado lia como boneco
       * caindo pra frente, e nao como salto.
       */
      UpperLegR: mix([B, 6], [F, 0.25]), LowerLegR: mix([B, 6], [T, 0.6]),
      UpperLegL: mix([B, 6], [F, 0.1]), LowerLegL: mix([B, 6], [T, 0.7]),
    }),
    quadro(0.6, 0, {
      // Dois bracos RETOS e juntos no alto, como quem bloqueia. E' a silhueta
      // que separa o pulo do levantamento (cotovelo aberto, mao na testa) e do
      // ataque (um braco so'). As tres eram "braco pro alto" e viravam a mesma
      // coisa a' distancia da camera de jogo.
      UpperArmR: mix([C, 5], [F, 1]), LowerArmR: mix([C, 5], [F, 1]),
      UpperArmL: mix([C, 5], [F, 1]), LowerArmL: mix([C, 5], [F, 1]),
      // No alto os joelhos dobram: coxa um pouco a' frente, canela pra tras, e
      // o pe' (preso na canela) fica apontado embaixo do quadril.
      UpperLegR: mix([B, 3], [F, 0.9]), LowerLegR: mix([B, 2], [T, 1.3]),
      UpperLegL: mix([B, 3], [F, 0.6]), LowerLegL: mix([B, 2], [T, 1.5]),
    }),
  ],
};

/**
 * MERGULHO.
 *
 * ATENCAO ao referencial, e' o contrario do que parece. O `Motor` deita o corpo
 * inteiro 1,35 rad em torno do proprio +X, DEPOIS de mirar. Com o corpo quase
 * deitado, o "pra cima" do corpo aponta pra FRENTE no mundo e o "pra frente" do
 * corpo aponta pra BAIXO.
 *
 * Ou seja: a pose de repouso, de braco caido, ja' deixa os bracos apontando pra
 * TRAS no mundo. Pra esticar o peixinho a' frente os bracos tem que subir em
 * espaco do corpo (`C`), e as pernas so' precisam de um `T` pequeno pra sair do
 * chao — elas ja' vem esticadas pra tras pela inclinacao. Escrever isto com `F`
 * de "pra frente", que foi a primeira tentativa, enfiava os bracos na areia.
 *
 * Nada de deitar tronco aqui: quem deita e' o Motor, quem estica e' esta pose.
 */
const MERGULHO: Receita = {
  nome: 'Mergulho',
  duracao: 0.5,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([C, 3], [F, 0.8]), LowerArmR: mix([C, 3], [F, 0.6]),
      UpperArmL: mix([C, 3], [F, 0.8]), LowerArmL: mix([C, 3], [F, 0.6]),
      // Peito pra tras do corpo = cabeca erguida quando deitado: quem mergulha
      // olha a bola, nao a areia.
      Chest: mix([C, 7], [T, 1]),
      UpperLegR: mix([B, 5], [T, 1]), LowerLegR: mix([B, 5], [T, 1.4]),
      UpperLegL: mix([B, 5], [T, 1]), LowerLegL: mix([B, 5], [T, 1.4]),
    }),
    quadro(0.5, 0, {
      // A mao desce pro chao no fim do voo: e' o amortecimento do tombo.
      UpperArmR: mix([C, 3], [F, 1.4]), LowerArmR: mix([C, 3], [F, 1.2]),
      UpperArmL: mix([C, 3], [F, 1.4]), LowerArmL: mix([C, 3], [F, 1.2]),
      Chest: mix([C, 8], [T, 1]),
      UpperLegR: mix([B, 4], [T, 1]), LowerLegR: mix([B, 4], [T, 1.6]),
      UpperLegL: mix([B, 4], [T, 1]), LowerLegL: mix([B, 4], [T, 1.6]),
    }),
  ],
};

/**
 * ATAQUE — a batida DE PE'. A do ar e' a `Cortada`.
 *
 * t=0 e' o contato: braco direito no alto e ESTICADO (o `LowerArm` aponta quase
 * pra onde o `UpperArm` aponta), que e' o que separa uma batida de um tapa.
 * Depois o braco varre pra baixo e pra frente, e o ultimo quadro agacha pra
 * absorver.
 */
const ATAQUE: Receita = {
  nome: 'Ataque',
  duracao: 0.5,
  // O pe' contrario ao braco vai na frente: e' quem segura o corpo que vem atras do golpe.
  quadros: sobre({ abrir: 0.07, passo: 0.15 },
    ...segurando(0, {
      // Quase na vertical e esticado: a mao tem que ser, sozinha, o ponto mais
      // alto do corpo.
      UpperArmR: mix([C, 4], [F, 1]), LowerArmR: mix([C, 4], [F, 1.2]),
      /**
       * O braco de mira vai pro QUADRIL, nao pro peito.
       *
       * E' o que o cortador faz de verdade — o braco livre puxa pra baixo pra
       * girar o tronco — e e' tambem a unica coisa que faz o gesto ler como
       * ataque a' distancia. Com os dois bracos em cima, ataque, saque,
       * levantamento e pulo viram a mesma silhueta: "levantou os dois bracos".
       */
      UpperArmL: mix([B, 2], [T, 1], [E, 0.5]), LowerArmL: mix([B, 2], [T, 0.8]),
      Chest: mix([C, 7], [T, 1]),
    }),
    quadro(0.22, 0, {
      // A varrida passa do quadril: e' ela que le' como pancada, e nao como
      // "baixou o braco".
      UpperArmR: mix([F, 1.5], [B, 2.5]), LowerArmR: mix([B, 3], [F, 1]),
      UpperArmL: mix([B, 2.5], [T, 0.6]), LowerArmL: mix([B, 2.5], [F, 0.4]),
      Chest: mix([C, 3], [F, 2]),
    }),
    quadro(0.5, 0.12, {
      UpperArmR: mix([B, 3], [F, 1]), LowerArmR: mix([B, 3], [F, 1]),
      UpperArmL: mix([B, 3], [F, 0.6]), LowerArmL: mix([B, 3], [F, 0.6]),
      Chest: mix([C, 8], [F, 1]),
    }),
  ),
};

/**
 * CORTADA — o ataque no AR.
 *
 * Separada do `Ataque` porque as pernas sao outras. A batida de pe' pisa na
 * areia; a cortada acontece no alto do salto, com o corpo em arco: joelhos
 * dobrados e pes pra tras no contato, e o corpo fechando feito canivete na
 * varrida — e' o fechar que da' a pancada. O `Ataque` antigo servia pros dois,
 * e a cortada saia de perna reta, pendurada no ar.
 *
 * Perna escrita a mao = quadro no ar: o pe' vai preso na canela, apontado.
 */
const CORTADA: Receita = {
  nome: 'Cortada',
  duracao: 0.5,
  quadros: [
    ...segurando(0, {
      UpperArmR: mix([C, 4], [F, 1]), LowerArmR: mix([C, 4], [F, 1.3]),
      UpperArmL: mix([B, 2], [T, 0.6], [E, 0.5]), LowerArmL: mix([B, 2], [F, 0.3]),
      // O arco: peito pra tras, e as pernas dobradas atras do corpo.
      Chest: mix([C, 6], [T, 1]),
      UpperLegR: mix([B, 3], [F, 0.35]), LowerLegR: mix([B, 1.3], [T, 2]),
      UpperLegL: mix([B, 3], [F, 0.1]), LowerLegL: mix([B, 1.5], [T, 1.7]),
    }),
    quadro(0.21, 0, {
      // O canivete: braco varre pra baixo, peito fecha, coxas sobem.
      UpperArmR: mix([F, 1.5], [B, 2.2], [E, 0.4]), LowerArmR: mix([B, 3], [F, 1.2]),
      UpperArmL: mix([B, 2.5], [T, 0.5]), LowerArmL: mix([B, 2.5], [F, 0.4]),
      Chest: mix([C, 3], [F, 2]),
      UpperLegR: mix([B, 2], [F, 1]), LowerLegR: mix([B, 2], [T, 1.1]),
      UpperLegL: mix([B, 2], [F, 0.8]), LowerLegL: mix([B, 2], [T, 1.2]),
    }),
    quadro(0.5, 0, {
      // Descendo: pernas estendem pra receber o chao, bracos soltos.
      UpperArmR: mix([B, 3], [F, 1]), LowerArmR: mix([B, 3], [F, 1]),
      UpperArmL: mix([B, 3], [F, 0.6]), LowerArmL: mix([B, 3], [F, 0.6]),
      Chest: mix([C, 8], [F, 1]),
      UpperLegR: mix([B, 5], [F, 0.5]), LowerLegR: mix([B, 5], [T, 0.4]),
      UpperLegL: mix([B, 5], [F, 0.3]), LowerLegL: mix([B, 5], [T, 0.5]),
    }),
  ],
};

/**
 * LARGADA — o toque por cima do bloqueio.
 *
 * O corpo e' o da cortada ate' a hora de bater, e e' essa a graca do golpe: de
 * longe e' uma cortada. O que a entrega e' o braco que NAO varre — o cotovelo
 * fica dobrado, a mao empurra a bola um palmo pra frente e para la' em cima.
 */
const LARGADA: Receita = {
  nome: 'Largada',
  duracao: 0.42,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([C, 2], [F, 1.1], [D, 0.3]), LowerArmR: mix([C, 3], [F, 0.7]),
      UpperArmL: mix([B, 1.2], [F, 1], [E, 0.6]), LowerArmL: mix([B, 1], [F, 1.4]),
      Chest: mix([C, 8], [T, 0.6]),
      UpperLegR: mix([B, 3], [F, 0.5]), LowerLegR: mix([B, 1.8], [T, 1.5]),
      UpperLegL: mix([B, 3], [F, 0.2]), LowerLegL: mix([B, 2], [T, 1.3]),
    }),
    quadro(0.16, 0, {
      UpperArmR: mix([C, 1.8], [F, 1.8]), LowerArmR: mix([C, 1.7], [F, 1.5]),
      UpperArmL: mix([B, 2], [F, 0.8], [E, 0.4]), LowerArmL: mix([B, 2], [F, 1]),
      Chest: mix([C, 8], [F, 0.8]),
      UpperLegR: mix([B, 4], [F, 0.6]), LowerLegR: mix([B, 3], [T, 1.1]),
      UpperLegL: mix([B, 4], [F, 0.4]), LowerLegL: mix([B, 3], [T, 1]),
    }),
    quadro(0.42, 0, {
      UpperArmR: mix([C, 0.4], [F, 2]), LowerArmR: mix([C, 0.6], [F, 1.6]),
      UpperArmL: mix([B, 3], [F, 0.7]), LowerArmL: mix([B, 3], [F, 0.8]),
      Chest: mix([C, 8], [F, 0.8]),
      UpperLegR: mix([B, 5], [F, 0.5]), LowerLegR: mix([B, 5], [T, 0.4]),
      UpperLegL: mix([B, 5], [F, 0.3]), LowerLegL: mix([B, 5], [T, 0.5]),
    }),
  ],
};

/**
 * BLOQUEIO — os dois bracos por cima da fita, e o tranco.
 *
 * O `Pulo` ja' termina de bracos retos no alto, entao quem esperava na rede ja'
 * tem a silhueta. O que este clipe conta e' a BATIDA: as maos passam pro outro
 * lado, cedem um palmo com a pancada, e voltam.
 */
const BLOQUEIO: Receita = {
  nome: 'Bloqueio',
  duracao: 0.38,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([C, 5], [F, 1.6]), LowerArmR: mix([C, 3], [F, 1.7]),
      UpperArmL: mix([C, 5], [F, 1.6]), LowerArmL: mix([C, 3], [F, 1.7]),
      Chest: mix([C, 8], [F, 0.8]),
      UpperLegR: mix([B, 5], [F, 0.6]), LowerLegR: mix([B, 4], [T, 0.8]),
      UpperLegL: mix([B, 5], [F, 0.5]), LowerLegL: mix([B, 4], [T, 0.9]),
    }),
    quadro(0.1, 0, {
      UpperArmR: mix([C, 5], [F, 0.6]), LowerArmR: mix([C, 4], [F, 0.7]),
      UpperArmL: mix([C, 5], [F, 0.6]), LowerArmL: mix([C, 4], [F, 0.7]),
      Chest: mix([C, 8], [T, 0.8]),
      UpperLegR: mix([B, 5], [F, 0.9]), LowerLegR: mix([B, 4], [T, 0.6]),
      UpperLegL: mix([B, 5], [F, 0.8]), LowerLegL: mix([B, 4], [T, 0.7]),
    }),
    quadro(0.38, 0, {
      UpperArmR: mix([C, 1.2], [F, 1.6]), LowerArmR: mix([C, 1.6], [F, 1.2]),
      UpperArmL: mix([C, 1.2], [F, 1.6]), LowerArmL: mix([C, 1.6], [F, 1.2]),
      Chest: mix([C, 8], [F, 0.6]),
      UpperLegR: mix([B, 5], [F, 0.5]), LowerLegR: mix([B, 5], [T, 0.4]),
      UpperLegL: mix([B, 5], [F, 0.4]), LowerLegL: mix([B, 5], [T, 0.5]),
    }),
  ],
};

/**
 * MANCHETE.
 *
 * O gesto inteiro e' AGACHAR: quem passa de manchete desce no quadril e sobe
 * junto com a bola. Por isso o `descer` de 15 cm no contato e quase nada no
 * acompanhamento — sem essa subida a manchete vira "ficou parado de braco
 * estendido", que foi como ela saiu na primeira tentativa.
 *
 * Nos bracos, duas coisas fazem ler como manchete e nenhuma e' obvia: o
 * cotovelo nao dobrar (`LowerArm` quase na direcao do `UpperArm`) e as maos se
 * encontrarem no meio — por isso o direito puxa pra `E` e o esquerdo pra `D`.
 * Sem essa convergencia os ombros mantem as maos a 20 cm uma da outra e viram
 * dois bracos soltos em vez de uma plataforma.
 */
const MANCHETE: Receita = {
  nome: 'Manchete',
  duracao: 0.4,
  quadros: sobre({ abrir: 0.17, passo: 0.07 },
    quadro(0, 0.15, {
      UpperArmR: mix([B, 2], [F, 1.5], [E, 0.5]), LowerArmR: mix([B, 2], [F, 1.6], [E, 0.4]),
      UpperArmL: mix([B, 2], [F, 1.5], [D, 0.5]), LowerArmL: mix([B, 2], [F, 1.6], [D, 0.4]),
      // Tronco a' frente: o ombro vem por cima da plataforma. So' o braco nao
      // alcanca — ele tem 42 cm e a bola vem na altura do joelho.
      Abdomen: mix([C, 1], [F, 0.45]),
      Chest: mix([C, 5], [F, 1]),
    }),
    quadro(0.16, 0.04, {
      UpperArmR: mix([B, 2], [F, 1.9], [E, 0.4]), LowerArmR: mix([B, 2], [F, 2], [E, 0.3]),
      UpperArmL: mix([B, 2], [F, 1.9], [D, 0.4]), LowerArmL: mix([B, 2], [F, 2], [D, 0.3]),
      Abdomen: mix([C, 1], [F, 0.25]),
      Chest: mix([C, 7], [F, 1]),
    }),
    quadro(0.4, 0.12, {
      UpperArmR: mix([B, 3], [F, 1], [E, 0.2]), LowerArmR: mix([B, 3], [F, 1]),
      UpperArmL: mix([B, 3], [F, 1], [D, 0.2]), LowerArmL: mix([B, 3], [F, 1]),
      Abdomen: mix([C, 1], [F, 0.3]),
      Chest: mix([C, 7], [F, 1]),
    }),
  ),
};

/**
 * LEVANTAMENTO.
 *
 * Maos acima da testa, cotovelos abertos. Aqui o cotovelo DOBRA — e' o oposto
 * exato da manchete, e e' o que separa os dois de relance, a' distancia da
 * camera de jogo, onde o resto do corpo some.
 *
 * O empurrao e' perna junto com braco: o quadril sobe de 10 cm pra zero no
 * mesmo quadro em que os bracos estendem.
 */
const LEVANTAMENTO: Receita = {
  nome: 'Levantamento',
  duracao: 0.35,
  quadros: sobre({ abrir: 0.08, passo: -0.09 },
    quadro(0, 0.12, {
      /**
       * Cotovelo QUASE na horizontal e antebraco subindo pra dentro. A mao para
       * na altura da testa, e isso e' o ponto: mao acima da cabeca era o que
       * fazia o levantamento virar o mesmo "bracos pro alto" do pulo e do
       * ataque. O losango cotovelo-mao-cotovelo e' a silhueta do gesto.
       */
      UpperArmR: mix([C, 1], [D, 3], [F, 0.5]), LowerArmR: mix([C, 1], [E, 0.7], [F, 0.35]),
      UpperArmL: mix([C, 1], [E, 3], [F, 0.5]), LowerArmL: mix([C, 1], [D, 0.7], [F, 0.35]),
      Chest: mix([C, 9], [T, 1]),
    }),
    quadro(0.12, 0, {
      // O empurrao: perna estende e a mao sobe um palmo. Continua sem passar do
      // alto da cabeca.
      UpperArmR: mix([C, 1], [D, 2], [F, 0.5]), LowerArmR: mix([C, 1], [E, 0.4], [F, 0.3]),
      UpperArmL: mix([C, 1], [E, 2], [F, 0.5]), LowerArmL: mix([C, 1], [D, 0.4], [F, 0.3]),
      Chest: mix([C, 10], [T, 1]),
    }),
    quadro(0.35, 0.06, {
      UpperArmR: mix([C, 1], [D, 2.5], [F, 0.8]), LowerArmR: mix([C, 1], [F, 0.8]),
      UpperArmL: mix([C, 1], [E, 2.5], [F, 0.8]), LowerArmL: mix([C, 1], [F, 0.8]),
      Chest: mix([C, 8], [F, 1]),
    }),
  ),
};

/**
 * SAQUE — por baixo, tirando a bola da palma.
 *
 * Era uma batida por cima da cabeca, e a bola saia da mao esquerda, na altura do
 * peito: a mao que batia passava a 60 cm dela. O saque com os pes no chao sai da
 * palma, entao o braco vem de baixo e de tras, como quem saca uma Jornada nas
 * Estrelas — que e' o que a carga baixa ja' fazia. Por cima da cabeca e' o VIAGEM.
 *
 * O corpo passa do pe' de tras pro da frente enquanto o braco sobe.
 */
const SAQUE: Receita = {
  nome: 'Saque',
  duracao: 0.55,
  quadros: [
    ...sobre({ abrir: 0.05, passo: 0.17, peso: [0, 0.05] },
      ...segurando(0.05, {
        UpperArmR: mix([F, 2], [B, 1.5], [E, 1]), LowerArmR: mix([F, 2], [B, 0.1], [E, 1]),
        UpperArmL: mix([B, 1.6], [F, 1], [E, 0.9]), LowerArmL: mix([F, 1.6], [B, 0.4], [E, 0.8]),
        Abdomen: mix([C, 3], [F, 0.7]),
        Chest: mix([C, 6], [F, 1]),
      })),
    ...sobre({ abrir: 0.05, passo: 0.17, peso: [0, 0.1] },
      quadro(0.24, 0.01, {
        // O braco segue a bola pra cima, e para apontando pra onde ela foi.
        UpperArmR: mix([F, 1.4], [C, 1.3], [E, 0.3]), LowerArmR: mix([C, 1.5], [F, 1]),
        UpperArmL: mix([B, 2], [E, 1], [F, 0.2]), LowerArmL: mix([B, 1.6], [F, 1], [E, 0.4]),
        Chest: mix([C, 9], [F, 0.4]),
      }),
      quadro(0.55, 0.05, {
        UpperArmR: mix([B, 2.5], [F, 1.2]), LowerArmR: mix([B, 1.6], [F, 1.6]),
        UpperArmL: mix([B, 3], [F, 0.6]), LowerArmL: mix([B, 3], [F, 0.8]),
        Chest: mix([C, 8], [F, 1]),
      })),
  ],
};

/**
 * ATERRISSAGEM — o amortecimento de quem cai de um salto.
 *
 * Sem ela o `Pulo` ficava congelado de braco pro alto ate' o pe' tocar a areia
 * e dai' cortava seco pra corrida: o boneco pousava duro, feito peca de metal.
 * Quem cai de um salto dobra o joelho e baixa os bracos pra frente, e sobe.
 * E' curta, e quem decide quando entra e' `clipeDoCorpo` (`pousando`).
 */
const ATERRISSAGEM: Receita = {
  nome: 'Aterrissagem',
  duracao: 0.3,
  quadros: sobre({ abrir: 0.14, passo: 0.05 },
    quadro(0, 0.17, {
      UpperArmR: mix([B, 3], [F, 1], [D, 0.4]), LowerArmR: mix([B, 2], [F, 1.2]),
      UpperArmL: mix([B, 3], [F, 1], [E, 0.4]), LowerArmL: mix([B, 2], [F, 1.2]),
      Chest: mix([C, 5], [F, 1.2]),
    }),
    quadro(0.3, 0.03, {
      UpperArmR: mix([B, 4], [F, 0.5]), LowerArmR: mix([B, 4], [F, 0.6]),
      UpperArmL: mix([B, 4], [F, 0.5]), LowerArmL: mix([B, 4], [F, 0.6]),
      Chest: mix([C, 8], [F, 0.6]),
    }),
  ),
};

/**
 * ESPERA DO SAQUE — a bola na mao esquerda, a direita solta.
 *
 * O sacador ficava de braco caido com a bola boiando ao lado do corpo. E' como
 * se saca destro: a esquerda segura (e depois larga, que e' o braco esticado do
 * `Saque`), a direita bate. No jogo a bola vai em cima do osso desta palma
 * (`Athlete.levarABola`), entao a palma tem que ficar virada pra CIMA — ha'
 * teste pra isso, com o `Idle` por baixo como no jogo.
 *
 * E' CAMADA: o sacador pode andar pela linha de fundo escolhendo o lugar, e a
 * bola tem que continuar na mao enquanto as pernas andam.
 */
const ESPERA_DO_SAQUE: Receita = {
  nome: 'EsperaDoSaque',
  duracao: 0.8,
  camada: true,
  quadros: [
    // A palma vira pra cima com a torcao dividida entre antebraco e punho: um
    // quarto de volta num osso so' estrangulava a pele do pulso.
    quadro(0, 0, {
      UpperArmL: mix([B, 2.5], [F, 1], [E, 0.8]), LowerArmL: mix([F, 2], [E, 0.35]),
      UpperArmR: mix([B, 4], [F, 0.4], [D, 0.2]), LowerArmR: mix([B, 3], [F, 0.8]),
      Chest: mix([C, 9], [F, 0.5]),
    }, { LowerArmL: -0.8, WristL: -0.77 }),
    quadro(0.8, 0, {
      UpperArmL: mix([B, 2.5], [F, 1], [E, 0.8]), LowerArmL: mix([F, 2], [E, 0.35]),
      UpperArmR: mix([B, 4], [F, 0.5], [D, 0.2]), LowerArmR: mix([B, 3], [F, 1]),
      Chest: mix([C, 9], [F, 0.6]),
    }, { LowerArmL: -0.8, WristL: -0.77 }),
  ],
};

/**
 * O braco que vai sacar: pra tras e pra baixo, enquanto a esquerda segura a bola.
 * Entra quando o jogador segura o botao, e o tronco se inclina em cima dela.
 */
const ARMA_O_SAQUE: Receita = {
  nome: 'ArmaOSaque',
  duracao: 0.45,
  camada: true,
  quadros: [
    quadro(0, 0, {
      ...ESPERA_DO_SAQUE.quadros[0]!.pose,
      UpperArmR: mix([B, 3], [T, 0.8], [D, 0.5]), LowerArmR: mix([B, 3], [F, 0.3]),
    }, ESPERA_DO_SAQUE.quadros[0]!.giros),
    quadro(0.45, 0, {
      ...ESPERA_DO_SAQUE.quadros[0]!.pose,
      UpperArmR: mix([B, 1.5], [T, 2], [D, 0.6]), LowerArmR: mix([B, 1.7], [T, 1.7], [D, 0.3]),
      Abdomen: mix([C, 4], [F, 1]),
      Chest: mix([C, 5], [F, 1]),
    }, ESPERA_DO_SAQUE.quadros[0]!.giros),
  ],
};

/**
 * ARMAR — o corpo se preparando ANTES de a bola chegar.
 *
 * Todo gesto aqui comeca no contato, porque o toque so' se sabe depois de dado. Mas
 * que a bola VEM da' pra saber antes, e e' a preparacao que faz o olho entender o
 * golpe: plataforma formada esperando a bola, maos na testa, braco armado atras da
 * cabeca. Sao camadas (as pernas continuam correndo ate' a bola), e cada uma termina
 * onde o gesto dela comeca.
 */
function armar(nome: string, gesto: Receita): Receita {
  const { Chest, Abdomen, UpperArmR, LowerArmR, UpperArmL, LowerArmL } = gesto.quadros[0]!.pose;
  const pose: Pose = {
    UpperArmR: UpperArmR!, LowerArmR: LowerArmR!, UpperArmL: UpperArmL!, LowerArmL: LowerArmL!, Chest: Chest!,
    ...(Abdomen ? { Abdomen } : {}),
  };
  return { nome, duracao: 0.2, camada: true, quadros: [quadro(0, 0, pose), quadro(0.2, 0, pose)] };
}

const ARMA_A_MANCHETE = armar('ArmaAManchete', MANCHETE);
const ARMA_O_LEVANTAMENTO = armar('ArmaOLevantamento', LEVANTAMENTO);

/**
 * O arco de quem vai bater: cotovelo direito atras e no alto, mao ao lado da
 * orelha; o esquerdo aponta a bola. O peito gira junto, abrindo o ombro que bate.
 */
const BRACO_ARMADO: Pose = {
  // Aberto pro LADO: atras da cabeca, a camera de jogo (nas costas) nao via braco nenhum.
  UpperArmR: mix([D, 2.2], [C, 0.9], [T, 0.9]), LowerArmR: mix([C, 1.7], [T, 0.9], [D, 0.1]),
  UpperArmL: mix([C, 1.2], [F, 1.3], [E, 0.8]), LowerArmL: mix([C, 1.8], [F, 1.1], [E, 0.4]),
  Chest: mix([C, 6], [T, 1]),
};
const PEITO_ABERTO = { Chest: -0.45 };

/** Vai atacar com os pes no chao: e' o que se ve' enquanto a barra enche. */
const ARMADA: Receita = {
  nome: 'Armada',
  duracao: 0.3,
  camada: true,
  quadros: [quadro(0, 0, BRACO_ARMADO, { Chest: -0.25 }), quadro(0.3, 0, BRACO_ARMADO, PEITO_ABERTO)],
};

/** A ultima passada antes de pular pra cortar: os dois bracos vao pra tras. */
const PASSADA: Receita = {
  nome: 'Passada',
  duracao: 0.22,
  camada: true,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([B, 2], [T, 0.8], [D, 0.4]), LowerArmR: mix([B, 2], [T, 0.4]),
      UpperArmL: mix([B, 2], [T, 0.8], [E, 0.4]), LowerArmL: mix([B, 2], [T, 0.4]),
      Abdomen: mix([C, 3], [F, 0.8]), Chest: mix([C, 4], [F, 1]),
    }),
    quadro(0.22, 0, {
      UpperArmR: mix([B, 1], [T, 2], [D, 0.5]), LowerArmR: mix([B, 0.7], [T, 2], [D, 0.2]),
      UpperArmL: mix([B, 1], [T, 2], [E, 0.5]), LowerArmL: mix([B, 0.7], [T, 2], [E, 0.2]),
      Abdomen: mix([C, 2], [F, 1]), Chest: mix([C, 3], [F, 1.2]),
    }),
  ],
};

/**
 * SALTO DE ATAQUE — o corpo em arco, no ar, esperando a bola descer.
 *
 * O `Pulo` e' de quem bloqueia: dois bracos retos. Quem sobe pra bater sobe com os
 * dois e abre: um arma, o outro aponta. E' a silhueta que diz ao adversario, de
 * longe, que vem pancada.
 */
const SALTO_DE_ATAQUE: Receita = {
  nome: 'SaltoDeAtaque',
  duracao: 0.34,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([F, 1.4], [C, 0.9], [D, 0.5]), LowerArmR: mix([C, 1.4], [F, 0.8]),
      UpperArmL: mix([F, 1.4], [C, 0.9], [E, 0.4]), LowerArmL: mix([C, 1.4], [F, 0.9]),
      Chest: mix([C, 8], [F, 0.4]),
      UpperLegR: mix([B, 6], [T, 0.2]), LowerLegR: mix([B, 6], [T, 1]),
      UpperLegL: mix([B, 6], [F, 0.3]), LowerLegL: mix([B, 6], [T, 0.8]),
    }),
    quadro(0.16, 0, {
      ...BRACO_ARMADO,
      UpperLegR: mix([B, 4], [F, 0.1]), LowerLegR: mix([B, 1.5], [T, 1.7]),
      UpperLegL: mix([B, 4], [F, 0.5]), LowerLegL: mix([B, 1.7], [T, 1.5]),
    }, PEITO_ABERTO),
    quadro(0.34, 0, {
      ...BRACO_ARMADO,
      Chest: mix([C, 5], [T, 1.1]),
      UpperLegR: mix([B, 3], [F, 0.1]), LowerLegR: mix([B, 1], [T, 2]),
      UpperLegL: mix([B, 3], [F, 0.4]), LowerLegL: mix([B, 1.2], [T, 1.8]),
    }, PEITO_ABERTO),
  ],
};

/**
 * TOCA AQUI — a mao direita vai no alto, ao encontro da do parceiro.
 *
 * Os dois ficam de frente, e a direita de um fica na frente da esquerda do outro:
 * por isso a mao puxa pro meio. Quem junta as duas no mesmo ponto e' `MaosNaBola`.
 */
const TOCA_AQUI: Receita = {
  nome: 'TocaAqui',
  duracao: 0.62,
  quadros: sobre({ abrir: 0.08, passo: -0.1 },
    quadro(0, 0.02, {
      UpperArmR: mix([D, 1], [C, 0.6], [T, 0.2]), LowerArmR: mix([C, 2], [F, 0.3]),
      UpperArmL: mix([B, 3], [E, 0.7]), LowerArmL: mix([B, 1.5], [F, 1]),
      Chest: mix([C, 9], [T, 0.5]),
    }),
    quadro(0.16, 0, {
      UpperArmR: mix([F, 1.6], [C, 0.9], [E, 0.3]), LowerArmR: mix([C, 1.5], [F, 1.2], [E, 0.3]),
      UpperArmL: mix([B, 3], [E, 0.8], [T, 0.4]), LowerArmL: mix([B, 1.6], [F, 1]),
      Chest: mix([C, 8], [F, 0.8]),
    }),
    quadro(0.27, 0, {
      UpperArmR: mix([F, 1.6], [C, 0.8], [E, 0.3]), LowerArmR: mix([C, 1.5], [F, 1.2], [E, 0.3]),
      UpperArmL: mix([B, 3], [E, 0.8], [T, 0.4]), LowerArmL: mix([B, 1.6], [F, 1]),
      Chest: mix([C, 8], [F, 0.8]),
    }),
    quadro(0.62, 0.02, {
      UpperArmR: mix([B, 3], [F, 0.7], [D, 0.3]), LowerArmR: mix([B, 2], [F, 1]),
      UpperArmL: mix([B, 3], [E, 0.4]), LowerArmL: mix([B, 2.4], [F, 0.8]),
      Chest: mix([C, 9], [F, 0.4]),
    }),
  ),
};

/** O mesmo quadro do comeco, no fim: e' o que fecha um ciclo sem tranco. */
function emCiclo(duracao: number, ...quadros: Quadro[]): Quadro[] {
  return [...quadros, { ...quadros[0]!, t: duracao }];
}

/**
 * PRONTO — quem espera a bola do outro lado.
 *
 * O `Idle` do pack e' de quem espera um onibus: com a bola em jogo, os tres que nao
 * iam nela pareciam estatuas. Aqui o corpo desce, pisa largo, poe as maos na frente
 * e troca o peso de um pe' pro outro. As maos ficam BAIXAS e separadas: juntas elas
 * diriam manchete antes da hora.
 */
const PRONTO: Receita = {
  nome: 'Pronto',
  duracao: 1.16,
  ciclo: true,
  quadros: emCiclo(1.16, ...balanco(1.16, 0.15, 0.03, { abrir: 0.2, passo: 0.06 }, 0.045, (alto) => ({
    UpperArmR: mix([B, 2], [F, 1], [D, 0.75]), LowerArmR: mix([F, 2], [B, 0.55 - alto * 0.2], [E, 0.35]),
    UpperArmL: mix([B, 2], [F, 1], [E, 0.75]), LowerArmL: mix([F, 2], [B, 0.55 - alto * 0.2], [D, 0.35]),
    Abdomen: mix([C, 1], [F, 0.42]),
    Chest: mix([C, 4], [F, 1]),
  }))),
};

/**
 * PRONTO NA REDE — quem espera pra bloquear: em pe', joelho solto, as maos na altura
 * do rosto. De longe e' a diferenca entre "vai defender" e "vai subir".
 */
const PRONTO_NA_REDE: Receita = {
  nome: 'ProntoNaRede',
  duracao: 1,
  ciclo: true,
  quadros: emCiclo(1, ...balanco(1, 0.09, 0.03, { abrir: 0.12 }, 0.035, (alto) => ({
    UpperArmR: mix([D, 1], [B, 0.6], [F, 1.2]), LowerArmR: mix([C, 2.4 + alto * 0.3], [F, 0.9]),
    UpperArmL: mix([E, 1], [B, 0.6], [F, 1.2]), LowerArmL: mix([C, 2.4 + alto * 0.3], [F, 0.9]),
    Abdomen: mix([C, 5], [F, 1]),
    Chest: mix([C, 8], [F, 1]),
  }))),
};

/** Andando devagar com a bola em jogo: as pernas do `Walk`, e o tronco de quem esta' pronto. */
const PRONTO_ANDANDO: Receita = {
  nome: 'ProntoAndando',
  duracao: 0.2,
  camada: true,
  quadros: [0, 0.2].map((t) => quadro(t, 0, PRONTO.quadros[0]!.pose)),
};

/** O peso indo de um pe' pro outro em quatro tempos: em cima deles o corpo sobe um palmo de nada. */
function balanco(
  duracao: number, descer: number, sobe: number, base: Base, peso: number, pose: (alto: number) => Pose,
): Quadro[] {
  return [1, 0, -1, 0].map((lado, i) => ({
    ...quadro((i * duracao) / 4, descer - (i % 2) * sobe, pose(i % 2)),
    base: { ...base, peso: [lado * peso, 0.02] as const },
  }));
}

/**
 * VIBRA — o soco no ar de quem fez o ponto.
 *
 * O punho comeca no alto, aberto pro LADO, e desce ate' a cintura com o joelho
 * dobrando junto. Pro lado porque a camera de jogo ve' de tras e de longe: na
 * frente do rosto ele some atras da cabeca, e de lado parece quem se protege do
 * sol. Um braco so', e e' isso que o separa da `Comemora`: o ponto comum vibra, o
 * ponto grande abre os bracos.
 */
const VIBRA: Receita = {
  nome: 'Vibra',
  duracao: 0.58,
  ciclo: true,
  punho: true,
  quadros: emCiclo(0.58, ...sobre({ abrir: 0.15, passo: 0.05 },
    quadro(0, 0.01, {
      UpperArmR: mix([D, 1.6], [C, 0.9], [F, 0.3]), LowerArmR: mix([C, 3], [D, 0.3], [F, 0.3]),
      UpperArmL: mix([B, 2], [E, 0.9], [T, 0.4]), LowerArmL: mix([F, 1.6], [B, 0.5], [D, 0.4]),
      Chest: mix([C, 8], [T, 0.7]),
    }),
    quadro(0.17, 0.13, {
      UpperArmR: mix([B, 2], [D, 0.8], [T, 0.9]), LowerArmR: mix([F, 2], [C, 1.1], [E, 0.4]),
      UpperArmL: mix([B, 2], [E, 1], [T, 0.8]), LowerArmL: mix([F, 1.8], [C, 0.3], [D, 0.4]),
      Abdomen: mix([C, 4], [F, 0.7]),
      Chest: mix([C, 5], [F, 1]),
    }),
    quadro(0.33, 0.07, {
      UpperArmR: mix([B, 1.2], [D, 1.2], [F, 0.2]), LowerArmR: mix([C, 2], [F, 1.4], [E, 0.4]),
      UpperArmL: mix([B, 2], [E, 1], [T, 0.6]), LowerArmL: mix([F, 1.7], [D, 0.4]),
      Chest: mix([C, 7], [F, 0.4]),
    }),
  )),
};

/**
 * COMEMORA — bracos abertos em V, no alto, e o corpo quicando.
 *
 * O V e' a silhueta inteira. Bracos no alto e JUNTOS e' o pulo e o bloqueio; no
 * alto e com o cotovelo dobrado e' o levantamento. Abertos, de longe, nao da'
 * pra confundir com nenhum dos tres.
 */
const COMEMORA: Receita = {
  nome: 'Comemora',
  duracao: 0.66,
  ciclo: true,
  quadros: emCiclo(0.66, ...sobre({ abrir: 0.13 },
    quadro(0, 0, {
      UpperArmR: mix([C, 2], [D, 1.7]), LowerArmR: mix([C, 2.6], [D, 1]),
      UpperArmL: mix([C, 2], [E, 1.7]), LowerArmL: mix([C, 2.6], [E, 1]),
      Chest: mix([C, 7], [T, 1]),
    }),
    quadro(0.3, 0.12, {
      UpperArmR: mix([C, 1.1], [D, 2]), LowerArmR: mix([C, 2.4], [D, 0.7], [F, 0.3]),
      UpperArmL: mix([C, 1.1], [E, 2]), LowerArmL: mix([C, 2.4], [E, 0.7], [F, 0.3]),
      Chest: mix([C, 8], [F, 0.6]),
    }),
  )),
};

/** SALTO DE FESTA — a mesma comemoracao no ar: o V se abre e os pes vao pra tras. */
const SALTO_DE_FESTA: Receita = {
  nome: 'SaltoDeFesta',
  duracao: 0.3,
  quadros: [
    quadro(0, 0, {
      UpperArmR: mix([C, 1.1], [D, 2]), LowerArmR: mix([C, 2.4], [D, 0.7]),
      UpperArmL: mix([C, 1.1], [E, 2]), LowerArmL: mix([C, 2.4], [E, 0.7]),
      Chest: mix([C, 8], [F, 0.3]),
      UpperLegR: mix([B, 6], [F, 0.3]), LowerLegR: mix([B, 6], [T, 0.8]),
      UpperLegL: mix([B, 6], [F, 0.2]), LowerLegL: mix([B, 6], [T, 0.9]),
    }),
    quadro(0.3, 0, {
      UpperArmR: mix([C, 2.4], [D, 1.5]), LowerArmR: mix([C, 3], [D, 0.9]),
      UpperArmL: mix([C, 2.4], [E, 1.5]), LowerArmL: mix([C, 3], [E, 0.9]),
      Chest: mix([C, 6], [T, 1]),
      UpperLegR: mix([B, 3], [F, 0.9]), LowerLegR: mix([B, 1], [T, 1.9]),
      UpperLegL: mix([B, 3], [F, 0.1]), LowerLegL: mix([B, 1], [T, 1.5]),
    }),
  ],
};

/**
 * LAMENTA — as maos na cabeca.
 *
 * O cotovelo sai pra fora na altura da orelha e o antebraco volta quase deitado
 * por cima da testa: a cabeca fica dentro do losango. O olhar no chao nao e'
 * daqui, e' do `Athlete` — a cabeca gira depois do clipe.
 */
const LAMENTA: Receita = {
  nome: 'Lamenta',
  duracao: 1.5,
  quadros: sobre({ abrir: 0.07 },
    quadro(0, 0.02, {
      UpperArmR: mix([C, 0.6], [D, 2], [F, 0.8]), LowerArmR: mix([C, 1.5], [E, 1.1]),
      UpperArmL: mix([C, 0.6], [E, 2], [F, 0.8]), LowerArmL: mix([C, 1.5], [D, 1.1]),
      Chest: mix([C, 8], [F, 0.6]),
    }),
    quadro(0.28, 0.04, {
      UpperArmR: mix([C, 1.9], [D, 1.5], [F, 0.5]), LowerArmR: mix([C, 0.7], [E, 2], [T, 0.3]),
      UpperArmL: mix([C, 1.9], [E, 1.5], [F, 0.5]), LowerArmL: mix([C, 0.7], [D, 2], [T, 0.3]),
      Chest: mix([C, 8], [T, 0.4]),
    }),
    // O peso vem depois: o tronco arria, e os cotovelos caem com ele.
    quadro(1.5, 0.09, {
      UpperArmR: mix([C, 1.6], [D, 1.3], [F, 1.1]), LowerArmR: mix([C, 0.8], [E, 2], [T, 0.3]),
      UpperArmL: mix([C, 1.6], [E, 1.3], [F, 1.1]), LowerArmL: mix([C, 0.8], [D, 2], [T, 0.3]),
      Abdomen: mix([C, 3], [F, 0.9]),
      Chest: mix([C, 4], [F, 1.2]),
    }),
  ),
};

export const RECEITAS: readonly Receita[] = [
  PULO, MERGULHO, ATAQUE, CORTADA, LARGADA, BLOQUEIO, MANCHETE, LEVANTAMENTO, SAQUE, ATERRISSAGEM, SALTO_DE_ATAQUE,
  ESPERA_DO_SAQUE, ARMA_O_SAQUE, ARMA_A_MANCHETE, ARMA_O_LEVANTAMENTO, ARMADA, PASSADA,
  PRONTO, PRONTO_NA_REDE, PRONTO_ANDANDO, TOCA_AQUI, VIBRA, COMEMORA, SALTO_DE_FESTA, LAMENTA,
];

/**
 * Os clipes que tocam UMA VEZ e param no ultimo quadro: os daqui, menos os de
 * `ciclo`, e nenhum do pack.
 *
 * Os gestos porque um acompanhamento em ciclo viraria tique; `Pulo` e
 * `Mergulho` porque o ultimo quadro DELES e' a pose de manter — voltar ao
 * inicio no meio do voo seria o corpo se recolhendo no ar.
 */
export const DE_UMA_VEZ: ReadonlySet<string> = new Set(RECEITAS.filter((r) => !r.ciclo).map((r) => r.nome));

/** Os clipes de camada: tocam por cima do corpo, so' nos ossos que escrevem. */
export const CAMADAS: ReadonlySet<string> = new Set(RECEITAS.filter((r) => r.camada).map((r) => r.nome));

/** Quanto o gesto segura o corpo, em segundos. Sai da propria receita. */
export function duracaoDoToque(acao: Acao): number {
  const nome = CLIPE_DO_TOQUE[acao];
  return RECEITAS.find((r) => r.nome === nome)?.duracao ?? 0;
}

// ---------------------------------------------------- de pose pra AnimationClip

const _alvo = new THREE.Vector3();
const _paiInv = new THREE.Quaternion();
const _local = new THREE.Quaternion();
const _torcao = new THREE.Quaternion();
const _paiEquivalente = new THREE.Quaternion();
const _desfazer = new THREE.Quaternion();

/**
 * Um osso do esqueleto de REFERENCIA (o do homem), visto do esqueleto que esta'
 * sendo posado.
 *
 * `giro` leva o repouso deste esqueleto pro da referencia, em mundo: e' a
 * diferenca de eixos entre os dois rigs. `eixo` e' pra onde a ponta do osso
 * aponta no espaco do osso da referencia.
 */
interface OssoDeReferencia {
  giro: THREE.Quaternion;
  eixo: THREE.Vector3;
}
type Referencia = ReadonlyMap<string, OssoDeReferencia>;

/**
 * O quaternion LOCAL que faz este osso apontar pra `direcao`, em espaco do corpo.
 *
 * `eixoLocal` e' pra onde a ponta do osso aponta no espaco DELE. A conta e':
 * leva a direcao desejada pro espaco do pai, e acha a rotacao que manda
 * `eixoLocal` pra la'.
 *
 * O giro em torno do proprio osso fica livre, e isso e' aceitavel: em braco e
 * perna ninguem ve' a torcao, e fixar ela exigiria escrever a pose em angulo
 * por eixo — que e' exatamente o que este arquivo existe pra evitar.
 *
 * Livre, mas herdado do PAI — e e' ai' que entra a `referencia`. O esqueleto
 * da mulher tem os mesmos ossos do homem, no mesmo lugar, mas o ombro dela vem
 * girado 87 graus em volta do proprio eixo (e o abdomen, 8). Posado com a
 * mesma conta, o braco dela herdava os 87 graus: a palma do saque, que no
 * homem fica pra cima, ficava de lado, e a pele do braco torcia. Com a
 * referencia, a conta e' feita no esqueleto do homem — o mesmo pai, o mesmo
 * eixo — e o resultado volta pro dela pela diferenca de repouso. As receitas
 * continuam escritas uma vez so', e as torcoes afinadas no homem valem nela.
 */
function apontar(
  osso: THREE.Bone, eixoLocal: THREE.Vector3, direcao: number[], out: THREE.Quaternion, referencia?: Referencia,
): void {
  _alvo.set(direcao[0]!, direcao[1]!, direcao[2]!).normalize();

  const pai = osso.parent;
  const doPai = pai ? referencia?.get(pai.name) : undefined;
  const doOsso = referencia?.get(osso.name);
  if (pai && doPai && doOsso) {
    // O pai como o pai da referencia estaria; a conta la'; e de volta.
    pai.getWorldQuaternion(_paiEquivalente).multiply(doPai.giro);
    _alvo.applyQuaternion(_paiInv.copy(_paiEquivalente).invert());
    out.setFromUnitVectors(doOsso.eixo, _alvo);
    out.premultiply(doPai.giro).multiply(_desfazer.copy(doOsso.giro).invert());
    return;
  }

  if (pai) {
    pai.getWorldQuaternion(_paiInv).invert();
    _alvo.applyQuaternion(_paiInv);
  }

  out.setFromUnitVectors(eixoLocal, _alvo);
}

/**
 * Mede a diferenca de repouso entre este esqueleto e o de referencia, osso a
 * osso. Os dois em repouso e com a raiz no lugar.
 */
function medirReferencia(ossos: ReadonlyMap<string, THREE.Bone>, referencia: THREE.Object3D): Referencia {
  referencia.updateMatrixWorld(true);
  const deles = new Map<string, THREE.Bone>();
  referencia.traverse((o) => { if ((o as THREE.Bone).isBone) deles.set(o.name, o as THREE.Bone); });
  const medida = new Map<string, OssoDeReferencia>();
  for (const [nome, osso] of ossos) {
    const outro = deles.get(nome);
    if (!outro) continue;
    medida.set(nome, {
      giro: osso.getWorldQuaternion(new THREE.Quaternion()).invert()
        .multiply(outro.getWorldQuaternion(new THREE.Quaternion())),
      eixo: eixoDoOsso(outro, new THREE.Vector3()),
    });
  }
  return medida;
}

/**
 * Neste rig todo osso guarda o filho em +Y local.
 *
 * Conferido osso a osso na sonda: ombro, cotovelo, joelho, pescoco, dedo, todos
 * com o filho em (0, +algo, 0). Isso da' um eixo pros ossos FOLHA, que existem e
 * sao usados: o joelho e' folha aqui, porque `FootL`/`FootR` e `PTL`/`PTR` sao
 * alvos de IK pendurados no `Root` — fora da corrente da perna — e nao os pes
 * da hierarquia. Sem este padrao o joelho ficaria sem pose.
 */
const EIXO_PADRAO = new THREE.Vector3(0, 1, 0);

/** Pra onde a ponta do osso aponta no espaco dele proprio. */
function eixoDoOsso(osso: THREE.Bone, out: THREE.Vector3): THREE.Vector3 {
  const filho = osso.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (!filho || filho.position.lengthSq() < 1e-8) return out.copy(EIXO_PADRAO);
  return out.copy(filho.position).normalize();
}

/**
 * Monta as clipes em cima do esqueleto carregado.
 *
 * Precisa do esqueleto porque a pose e' resolvida CONTRA ele: o eixo de cada
 * osso e a rotacao do pai saem do modelo, nao de uma tabela. E' o que faz as
 * receitas continuarem valendo se o pack for atualizado — e o que faz elas
 * falharem alto, e nao caladas, se um osso mudar de nome.
 *
 * Roda no molde recem-carregado e ANTES de qualquer copia: mexe nos ossos pra
 * medir e devolve tudo ao repouso no fim.
 *
 * `referencia` e' o esqueleto em que as receitas foram afinadas (o do homem),
 * pra posar um esqueleto de outros eixos (o da mulher) do mesmo jeito. Ver
 * `apontar`.
 */
export function montarClipes(
  raiz: THREE.Object3D, receitas: readonly Receita[] = RECEITAS, referencia?: THREE.Object3D,
): THREE.AnimationClip[] {
  const ossos = new Map<string, THREE.Bone>();
  raiz.traverse((o) => { if ((o as THREE.Bone).isBone) ossos.set(o.name, o as THREE.Bone); });

  const corpoRepouso = ossos.get('Body')?.position.clone() ?? new THREE.Vector3();
  raiz.updateMatrixWorld(true);
  const perna = medirPerna(ossos);
  const pes = medirPes(ossos, perna);
  const reto = medirQuadrilReto(ossos);
  const ref = referencia ? medirReferencia(ossos, referencia) : undefined;

  const repouso = new Map<string, THREE.Quaternion>();
  const eixos = new Map<string, THREE.Vector3>();
  for (const [nome, osso] of ossos) {
    repouso.set(nome, osso.quaternion.clone());
    eixos.set(nome, eixoDoOsso(osso, new THREE.Vector3()));
  }

  const corpo = ossos.get('Body');
  const torso = ossos.get('Torso');
  const voltarAoRepouso = (): void => {
    for (const [nome, osso] of ossos) osso.quaternion.copy(repouso.get(nome)!);
    corpo?.position.copy(corpoRepouso);
    raiz.updateMatrixWorld(true);
  };

  const clipes: THREE.AnimationClip[] = [];

  for (const receita of receitas) {
    const camada = receita.camada === true;
    if (camada && receita.quadros.some((q) => q.descer !== 0)) {
      throw new Error(`"${receita.nome}" e' camada e nao tem quadril: descer tem que ser 0`);
    }

    // Que ossos esta receita toca, em qualquer quadro. Os que ela nao toca ficam
    // de fora do clipe, e assim continuam vindo da animacao de baixo.
    const usados = new Set<string>(camada ? [] : PERNAS);
    for (const q of receita.quadros) {
      for (const nome of Object.keys(q.pose)) usados.add(nome);
      for (const nome of Object.keys(q.giros ?? {})) usados.add(nome);
    }

    for (const nome of usados) {
      if (!ossos.has(nome)) throw new Error(`pose de "${receita.nome}": osso "${nome}" nao existe no modelo`);
    }

    /**
     * Pai antes de filho, SEMPRE.
     *
     * A conta usa a rotacao do pai em mundo. Resolver o cotovelo antes do ombro
     * usaria a posicao velha do ombro, e o braco sairia torto de um jeito que so'
     * aparece quando as duas pecas se movem juntas.
     */
    const emOrdem = [...usados].sort((a, b) => profundidade(ossos.get(a)!) - profundidade(ossos.get(b)!));

    const tempos = receita.quadros.map((q) => q.t);
    const valores = new Map<string, number[]>();
    for (const nome of usados) valores.set(nome, []);

    // O quadril, que nao e' pose e sim altura. Ver `pernasDe`.
    const alturas: number[] = [];
    // Os pes: posicao e giro por quadro, pros dois. Ver `PES`.
    const pesPos = pes.map(() => [] as number[]);
    const pesGiro = pes.map(() => [] as number[]);

    for (const quadro of receita.quadros) {
      voltarAoRepouso();

      /**
       * O quadril desce AQUI, antes de posar, e nao so' na trilha do clipe.
       *
       * Os pes sao medidos a partir da canela, e a canela pendura no `Body`:
       * com o quadril ainda na altura de repouso, a perna dobrada de
       * `pernasDe` sobe o tornozelo, e o pe' era gravado `descer` metros acima
       * da areia — 12 cm no fim do ataque. O teste da sola pegou.
       */
      const [pesoX, pesoZ] = quadro.base?.peso ?? [0, 0];
      const quadrilX = corpoRepouso.x + pesoX;
      const quadrilZ = corpoRepouso.z + pesoZ;
      corpo?.position.set(quadrilX, corpoRepouso.y - quadro.descer, quadrilZ);
      // Quadril reto e tronco compensado, como a caminhada do pack. A camada
      // nao: ela toca por cima do Idle, que mantem o quadril virado.
      if (!camada) {
        corpo?.quaternion.copy(reto.corpo);
        torso?.quaternion.copy(reto.torso);
      }
      raiz.updateMatrixWorld(true);

      // As pernas por baixo, o que a receita escreveu por cima.
      const pernas = pernasDe(quadro.descer, perna, quadro.base);
      const pose: Pose = camada ? quadro.pose : { ...pernas.pose, ...quadro.pose };

      for (const nome of emOrdem) {
        const direcao = pose[nome];
        const giro = quadro.giros?.[nome];
        if (!direcao && !giro) continue;   // nada neste quadro: fica no repouso

        const osso = ossos.get(nome)!;
        if (direcao && ehPerna(nome)) {
          orientarPerna(osso, perna.lateral.get(nome)!, direcao, nome in quadro.pose ? E : pernas.joelho[nome]!, _local);
        }
        else if (direcao) apontar(osso, eixos.get(nome)!, direcao, _local, ref);
        else _local.copy(osso.quaternion);
        if (giro) _local.multiply(_torcao.setFromAxisAngle(eixos.get(nome)!, giro));
        osso.quaternion.copy(_local);
        raiz.updateMatrixWorld(true);
      }

      for (const nome of usados) {
        const q = ossos.get(nome)!.quaternion;
        valores.get(nome)!.push(q.x, q.y, q.z, q.w);
      }

      alturas.push(quadrilX, corpoRepouso.y - quadro.descer, quadrilZ);

      const noAr = PERNAS.some((n) => n in quadro.pose);
      pes.forEach((pe, i) => {
        pesDoQuadro(pe, noAr, _pePos, _peGiro);
        pesPos[i]!.push(_pePos.x, _pePos.y, _pePos.z);
        pesGiro[i]!.push(_peGiro.x, _peGiro.y, _peGiro.z, _peGiro.w);
      });
    }

    voltarAoRepouso();

    const trilhas: THREE.KeyframeTrack[] = [...usados].map((nome) =>
      new THREE.QuaternionKeyframeTrack(`${nome}.quaternion`, tempos, valores.get(nome)!));

    if (camada) {
      clipes.push(new THREE.AnimationClip(receita.nome, receita.duracao, trilhas));
      continue;
    }

    /**
     * O `Body` entra em TODO clipe, e e' ele quem agacha: as pernas penduram
     * nele, entao dobrar joelho levanta o pe' e quem abaixa o corpo e' este
     * osso descendo.
     *
     * E a rotacao vai RETA, com o `Torso` junto. O modelo foi desenhado com o
     * `Body` girado +27 graus e o `Torso` -27 de volta — o quadril virado de
     * uma base de luta, que e' o Idle do pack. Essas poses herdavam o quadril
     * virado, e as pernas saiam do quadril torto. A caminhada e a corrida do
     * pack fazem o que se faz aqui: `Body` a 0 e o `Torso` compensado. Mexer so'
     * num dos dois torce o tronco — a mao esquerda ia 12 cm mais funda que a
     * direita — e por isso os dois vao sempre juntos (`medirQuadrilReto`).
     */
    const bq = reto.corpo;
    const tq = reto.torso;
    trilhas.push(new THREE.VectorKeyframeTrack('Body.position', tempos, alturas));
    trilhas.push(new THREE.QuaternionKeyframeTrack('Body.quaternion', tempos,
      tempos.flatMap(() => [bq.x, bq.y, bq.z, bq.w])));
    if (torso && !usados.has('Torso')) {
      trilhas.push(new THREE.QuaternionKeyframeTrack('Torso.quaternion', tempos,
        tempos.flatMap(() => [tq.x, tq.y, tq.z, tq.w])));
    }

    pes.forEach((pe, i) => {
      trilhas.push(new THREE.VectorKeyframeTrack(`${pe.pe.name}.position`, tempos, pesPos[i]!));
      trilhas.push(new THREE.QuaternionKeyframeTrack(`${pe.pe.name}.quaternion`, tempos, pesGiro[i]!));
    });

    clipes.push(new THREE.AnimationClip(receita.nome, receita.duracao, trilhas));
  }

  return clipes;
}

/** De onde sai a mao fechada: a corrida do pack e' de punho fechado, nos dois esqueletos. */
const CLIPE_DO_PUNHO = 'Run';
const DEDO = /^(Index|Middle|Ring|Pinky|Thumb)\d/;

/**
 * Fecha a mao nas receitas de `punho`, com os dedos que o PACK ja' tem.
 *
 * Sem trilha de dedo a mao fica no repouso do rig, que e' aberto — e um braco
 * que sobe de mao aberta e' um tchau, e nao um soco no ar. Sao quase vinte ossos
 * por mao: escritos aqui seriam vinte angulos chutados, por esqueleto.
 */
export function fecharPunhos(
  clipes: THREE.AnimationClip[], doPack: readonly THREE.AnimationClip[], receitas: readonly Receita[] = RECEITAS,
): THREE.AnimationClip[] {
  const corrida = doPack.find((c) => c.name === CLIPE_DO_PUNHO);
  const dedos = (corrida?.tracks ?? []).filter((t) => DEDO.test(t.name) && t.name.endsWith('.quaternion'));
  for (const { nome, punho } of receitas) {
    if (!punho) continue;
    clipes.find((c) => c.name === nome)?.tracks.push(
      ...dedos.map((t) => new THREE.QuaternionKeyframeTrack(t.name, [0], [...t.values.subarray(0, 4)])),
    );
  }
  return clipes;
}

/**
 * A TORCAO da perna: o que `apontar` nao sabe.
 *
 * `apontar` diz pra onde o osso aponta e deixa livre o giro em volta dele. No
 * braco ninguem ve'; na perna ve' todo mundo. O repouso deste modelo tem a
 * perna esquerda virada ~50 graus pra fora (a passada do rig), e as poses
 * dobravam o joelho pra frente com a rotula virada pro lado: a perna parecia
 * torcida, e o pe', preso na canela, ia junto — no pulo os dois pes apontavam
 * pro mesmo lado.
 *
 * Com o osso apontado (+Y local) e o eixo do joelho fixo de lado, a rotacao
 * inteira esta' decidida — sem torcao sobrando pra escolher errado. O eixo do
 * joelho e' o +X local da canela, nos dois esqueletos (medido na caminhada do
 * pack, que esta' certa). Na coxa ele MUDA: no homem e' o Z local (-Z na
 * esquerda, +Z na direita), na mulher e' o +X. Por isso sai do proprio
 * esqueleto (`medirPerna`), e nao de uma tabela.
 */
function ehPerna(nome: string): boolean {
  return nome.startsWith('UpperLeg') || nome.startsWith('LowerLeg');
}

/** O eixo do joelho, no espaco da canela. */
const JOELHO_NA_CANELA = new THREE.Vector3(1, 0, 0);

const _bx = new THREE.Vector3();
const _by = new THREE.Vector3();
const _bz = new THREE.Vector3();
const _base = new THREE.Matrix4();
const _giroMundo = new THREE.Quaternion();
const _giroOsso = new THREE.Quaternion();

/** Tira de `v` a parte ao longo de `eixo` (unitario) e normaliza. */
function ortogonal(v: THREE.Vector3, eixo: THREE.Vector3): THREE.Vector3 {
  return v.addScaledVector(eixo, -v.dot(eixo)).normalize();
}

/**
 * O quaternion LOCAL da coxa ou da canela, apontada pra `direcao` e sem torcao.
 *
 * Duas bases: a do mundo (`joelho`, a direcao, e o que sobra) e a do osso (o eixo
 * do joelho, o +Y, e o que sobra). O giro leva uma na outra.
 */
function orientarPerna(
  osso: THREE.Bone, lateral: THREE.Vector3, direcao: number[], joelho: number[], out: THREE.Quaternion,
): void {
  _by.set(direcao[0]!, direcao[1]!, direcao[2]!).normalize();
  ortogonal(_bx.set(joelho[0]!, joelho[1]!, joelho[2]!), _by);
  _bz.crossVectors(_bx, _by);
  _giroMundo.setFromRotationMatrix(_base.makeBasis(_bx, _by, _bz));

  _bz.crossVectors(lateral, EIXO_PADRAO);
  _giroOsso.setFromRotationMatrix(_base.makeBasis(lateral, EIXO_PADRAO, _bz));
  _giroMundo.multiply(_giroOsso.invert());

  const pai = osso.parent;
  if (pai) out.copy(pai.getWorldQuaternion(_paiInv).invert()).multiply(_giroMundo);
  else out.copy(_giroMundo);
}

/**
 * Mede a perna no repouso. Chamar com o esqueleto em repouso e atualizado.
 *
 * O eixo do joelho da coxa sai da canela: o joelho e' uma dobradica perfeita
 * neste rig (conferido nos dois esqueletos, no repouso e na caminhada), entao
 * o +X da canela, levado pro espaco da coxa, E' o eixo do joelho na coxa.
 */
export function medirPerna(ossos: ReadonlyMap<string, THREE.Bone>): MedidaDaPerna {
  const lateral = new Map<string, THREE.Vector3>();
  let osso = 0;
  let quadril = 0;
  let tornozelo = 0;
  const giro = new THREE.Quaternion();
  for (const lado of ['L', 'R']) {
    const coxa = ossos.get(`UpperLeg${lado}`);
    const canela = ossos.get(`LowerLeg${lado}`);
    if (!coxa || !canela) throw new Error(`o modelo nao tem UpperLeg${lado}/LowerLeg${lado}`);
    const juncao = coxa.getWorldPosition(new THREE.Vector3());
    const comprimento = juncao.distanceTo(canela.getWorldPosition(new THREE.Vector3()));
    osso += comprimento / 2;
    quadril += juncao.y / 2;
    tornozelo += canela.localToWorld(new THREE.Vector3(0, comprimento, 0)).y / 2;

    const joelho = JOELHO_NA_CANELA.clone().applyQuaternion(canela.getWorldQuaternion(giro));
    lateral.set(`UpperLeg${lado}`, ortogonal(joelho.applyQuaternion(coxa.getWorldQuaternion(giro).invert()), EIXO_PADRAO));
    lateral.set(`LowerLeg${lado}`, JOELHO_NA_CANELA);
  }
  return { osso, quadril, tornozelo, lateral };
}

/**
 * O `Body` sem os 27 graus, e o `Torso` que mantem o tronco de frente com ele.
 *
 * As duas medidas saem juntas porque uma so' vale com a outra: o `Torso`
 * compensa o giro do `Body`, e trocar um sem o outro vira o peito de lado.
 */
function medirQuadrilReto(ossos: Map<string, THREE.Bone>): { corpo: THREE.Quaternion; torso: THREE.Quaternion } {
  const corpo = ossos.get('Body');
  const torso = ossos.get('Torso');
  if (!corpo?.parent || !torso?.parent) {
    return { corpo: corpo?.quaternion.clone() ?? new THREE.Quaternion(), torso: torso?.quaternion.clone() ?? new THREE.Quaternion() };
  }
  const corpoMundo = corpo.getWorldQuaternion(new THREE.Quaternion());
  const torsoMundo = torso.getWorldQuaternion(new THREE.Quaternion());
  const frente = new THREE.Vector3(0, 0, 1).applyQuaternion(corpoMundo);
  const retoMundo = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(frente.x, frente.z))
    .multiply(corpoMundo);
  const corpoLocal = corpo.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(retoMundo);

  // O Torso e' medido com o Body ja' reto, e o repouso volta no fim.
  const antes = corpo.quaternion.clone();
  corpo.quaternion.copy(corpoLocal);
  corpo.updateMatrixWorld(true);
  const torsoLocal = torso.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(torsoMundo);
  corpo.quaternion.copy(antes);
  corpo.updateMatrixWorld(true);
  return { corpo: corpoLocal, torso: torsoLocal };
}

/** Um pe' e a canela dele, medidos no repouso. */
interface MedidaDoPe {
  pe: THREE.Bone;
  canela: THREE.Bone;
  /** A ponta da canela, no espaco dela. */
  ponta: THREE.Vector3;
  /**
   * Do tornozelo (ponta da canela) ate' a origem do pe', no espaco DO PE'.
   *
   * Preso ao pe', e nao ao mundo: o pe' gira em volta do tornozelo, e a
   * distancia entre os dois ossos que seguram o sapato nunca muda — e' o que
   * impede o sapato de esticar.
   */
  doTornozelo: THREE.Vector3;
}

/** Mede os dois pes no repouso. Chamar com o esqueleto em repouso e atualizado. */
function medirPes(ossos: Map<string, THREE.Bone>, perna: MedidaDaPerna): MedidaDoPe[] {
  return PES.map(([nomeDoPe, nomeDaCanela]) => {
    const pe = ossos.get(nomeDoPe);
    const canela = ossos.get(nomeDaCanela);
    if (!pe || !canela) throw new Error(`o modelo nao tem ${nomeDoPe}/${nomeDaCanela}`);
    const ponta = new THREE.Vector3(0, perna.osso, 0);
    const tornozelo = canela.localToWorld(ponta.clone());
    const giro = pe.getWorldQuaternion(new THREE.Quaternion());
    return {
      pe,
      canela,
      ponta,
      doTornozelo: pe.getWorldPosition(new THREE.Vector3()).sub(tornozelo).applyQuaternion(giro.invert()),
    };
  });
}

/**
 * O pe' plano e de frente: bico (+Y local) pra frente, +Z saindo da sola pra baixo, e o
 * +X de lado. E' o pe' plantado da caminhada do pack. O do repouso NAO serve:
 * o esquerdo vem virado ~60 graus pra fora.
 */
const PE_PLANO = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)));

/** No ar, o bico desce ALEM da canela: pe' esticado de quem saltou. */
const PONTA_DO_PE = 0.35;

const _mundo = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _pePos = new THREE.Vector3();
const _peGiro = new THREE.Quaternion();
const _peMundo = new THREE.Vector3();
const _escala = new THREE.Vector3(1, 1, 1);
const _tornozelo = new THREE.Vector3();
const _joelho = new THREE.Vector3();
const _canela = new THREE.Vector3();
const _eixoX = new THREE.Vector3(1, 0, 0);
const _inclinar = new THREE.Quaternion();

/**
 * Onde o pe' vai neste quadro, em espaco do pai dele (o `Root`).
 *
 * Dois jeitos, e quem decide e' a receita escrever perna ou nao:
 *
 * - NO CHAO (perna de `pernasDe`): sola plana, de frente, embaixo do
 *   tornozelo. A canela inclina e o pe' nao: o sapato dobra no tornozelo, que
 *   e' o que um tornozelo faz.
 * - NO AR (perna escrita): o pe' inclina com a canela em volta do eixo do
 *   lado — sempre de frente, nunca virado — e o bico desce mais
 *   `PONTA_DO_PE`, o pe' esticado de quem salta.
 *
 * Nos dois, a origem do pe' fica a' mesma distancia do tornozelo que no
 * repouso, medida no espaco do pe': o sapato nao estica.
 */
function pesDoQuadro(m: MedidaDoPe, noAr: boolean, pos: THREE.Vector3, giro: THREE.Quaternion): void {
  m.canela.localToWorld(_tornozelo.copy(m.ponta));
  _giroMundo.copy(PE_PLANO);
  if (noAr) {
    m.canela.getWorldPosition(_joelho);
    _canela.subVectors(_tornozelo, _joelho).normalize();
    // O angulo em volta do eixo do lado que leva "pra baixo" ate' a canela.
    const inclinacao = Math.atan2(-_canela.z, -_canela.y);
    _giroMundo.premultiply(_inclinar.setFromAxisAngle(_eixoX, inclinacao + PONTA_DO_PE));
  }
  _peMundo.copy(m.doTornozelo).applyQuaternion(_giroMundo).add(_tornozelo);
  _mundo.compose(_peMundo, _giroMundo, _escala.set(1, 1, 1));
  const pai = m.pe.parent;
  if (pai) _mundo.premultiply(_inv.copy(pai.matrixWorld).invert());
  _mundo.decompose(pos, giro, _escala);
}

/**
 * O pe' PRESO a' canela, quadro a quadro, depois do mixer.
 *
 * Cada clipe sozinho ja' guarda o pe' a' distancia certa da canela — os do pack
 * de fabrica, os daqui por `pesDoQuadro`. A MISTURA entre dois clipes, nao: o
 * mixer mistura o giro da canela (esferico) e a posicao do pe' (reta) por
 * caminhos diferentes, e no meio do caminho os dois se separam. Medido: da
 * corrida pra esquerda pra corrida pra direita, o sapato esticava 37 cm; da
 * corrida pro pulo, 12. Como o jogo troca de clipe toda vez que o atleta muda
 * de direcao, quem aperta varias teclas juntas vivia no meio de uma mistura.
 *
 * Aqui o pe' volta pra ponta da canela com o giro que a mistura deu — o
 * mesmo vinculo de `pesDoQuadro`, valendo pra tudo. Nos clipes sozinhos mexe
 * no maximo uns 2 cm (o quanto o proprio pack folga); nas misturas, e' o que
 * impede o sapato de virar prancha.
 */
export class PesNaCanela {
  readonly medidas: readonly MedidaDoPe[];

  /** Medir com o corpo em repouso e atualizado, antes do primeiro clipe. */
  constructor(raiz: THREE.Object3D) {
    const ossos = new Map<string, THREE.Bone>();
    raiz.traverse((o) => { if ((o as THREE.Bone).isBone) ossos.set(o.name, o as THREE.Bone); });
    raiz.updateMatrixWorld(true);
    this.medidas = medirPes(ossos, medirPerna(ossos));
  }

  aplicar(): void {
    for (const m of this.medidas) {
      m.canela.updateWorldMatrix(true, false);
      m.pe.updateWorldMatrix(true, false);
      m.canela.localToWorld(_tornozelo.copy(m.ponta));
      m.pe.getWorldQuaternion(_peGiro);
      _peMundo.copy(m.doTornozelo).applyQuaternion(_peGiro).add(_tornozelo);
      const pai = m.pe.parent;
      if (pai) pai.worldToLocal(_peMundo);
      m.pe.position.copy(_peMundo);
    }
  }
}

function profundidade(osso: THREE.Object3D): number {
  let n = 0;
  for (let o: THREE.Object3D | null = osso; o; o = o.parent) n++;
  return n;
}

/** Os eixos do corpo, pro teste conferir que a sonda continua valendo. */
export const DIRECOES = { F, T, C, B, D, E } as const;
