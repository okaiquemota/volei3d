import * as THREE from 'three';
import { HORA } from '../config';
import type { Imagem } from '../core/Imagem';
import { ACABAMENTO_DO_CORPO } from '../players/montarCorpo';
import {
  ambienteNaHora, andarAHora, caberNaSombra, direcaoNoCeu, lerReceita, novoAmbiente, type CaixaDeSombra,
} from './ambiente';
import type { OrlaConstruida } from './buildOrla';
import { construirCeu, type CeuConstruido } from './buildSky';
import { LUZ_DA_HORA } from './luzDaHora';

/**
 * A hora do dia APLICADA: um lugar so' escreve a cor da luz, do ceu, da nevoa,
 * do mar, do contorno dos corpos e do acabamento da imagem.
 *
 * Sao DUAS luzes, e continuam sendo duas pra sempre. No three, entrar ou sair
 * uma luz da cena — inclusive com `visible = false` — invalida os programas de
 * shader de todos os materiais, e a recompilacao trava o quadro. A mesma luz
 * direcional e' o sol de dia e o refletor de noite: o que muda e' cor, forca e
 * direcao, que sao uniformes.
 */
export class Iluminacao {
  readonly ceu: CeuConstruido;
  /** De onde vem a luz que faz sombra (unitario). O criador fotografa a favor dela. */
  readonly paraALuz = new THREE.Vector3(0, 1, 0);

  private readonly ambiente = novoAmbiente();
  private readonly doCeu = new THREE.HemisphereLight();
  private readonly luz = new THREE.DirectionalLight();
  private readonly nevoa = new THREE.Fog(0xffffff, 22, 150);
  private readonly fundo = new THREE.Color();
  private caixa: CaixaDeSombra = { centro: new THREE.Vector3(), meia: new THREE.Vector3(36, 2, 16) };

  private hora = 1;
  private alvo = 1;
  private fechado = false;
  private mudou = true;

  constructor(scene: THREE.Scene, private readonly orla: OrlaConstruida, private readonly imagem: Imagem, raioDoCeu: number, mapaDeSombra: number) {
    /**
     * Fundo e nevoa tem a MESMA cor: a do ceu rente ao horizonte. Se destoar do
     * que esta' atras, a borda da areia recorta como adesivo.
     */
    scene.background = this.fundo;
    scene.fog = this.nevoa;

    this.ceu = construirCeu(raioDoCeu);
    scene.add(this.ceu.malha);

    // Pouco preenchimento e muito sol: luz igual de todo lado e' a definicao de
    // chapado. O contraste entre os dois e' o que desenha o volume.
    scene.add(this.doCeu);

    const sombra = this.luz.shadow;
    this.luz.castShadow = true;
    sombra.mapSize.set(mapaDeSombra, mapaDeSombra);
    /**
     * `radius` e' em TEXELS do mapa, e o disco do PCF tem cinco amostras: ate'
     * 4 a borda fica lisa; em 7 ja' aparece o granulado do giro por pixel.
     * `bias` e' o -0,0008 de sempre do PCF, que tapa o acne na areia. O quanto
     * ela escurece (`intensity`) e' da hora: sol de praia tem o ceu inteiro
     * fazendo preenchimento, e nenhuma sombra ao ar livre chega a 100%.
     */
    sombra.bias = -0.0008;
    sombra.radius = 4;
    sombra.camera.up.set(0, 0, 1);
    scene.add(this.luz);
    scene.add(this.luz.target);
  }

  /** Pra que hora ir. `jaAgora` pula direto: troca de cenario, comeco de partida. */
  irPara(hora: number, jaAgora = false): void {
    this.alvo = hora;
    if (jaAgora && this.hora !== hora) {
      this.hora = hora;
      this.mudou = true;
    }
  }

  /** Lugar fechado nao tem hora: vale a receita do ginasio. */
  fechar(fechado: boolean): void {
    if (fechado === this.fechado) return;
    this.fechado = fechado;
    this.mudou = true;
  }

  /** O pedaco do mundo que tem sombra. Quanto menor, mais nitida. */
  cobrir(centro: THREE.Vector3, meiaX: number, meiaZ: number, altura = 3): void {
    this.caixa.centro.copy(centro);
    this.caixa.meia.set(meiaX, altura / 2, meiaZ);
    this.mudou = true;
  }

  /** `dt` do RELOGIO: camera lenta nao segura o por do sol. */
  atualizar(dt: number): void {
    this.ceu.atualizar(dt);
    if (this.hora !== this.alvo) {
      this.hora = andarAHora(this.hora, this.alvo, dt);
      this.mudou = true;
    }
    if (this.mudou) this.aplicar();
  }

  /** Escreve a hora no mundo inteiro. Publica: o aquecimento precisa dela antes do primeiro quadro. */
  aplicar(): void {
    this.mudou = false;
    const a = this.fechado ? lerReceita('ginasio', this.ambiente) : ambienteNaHora(this.hora, this.ambiente);
    const { cores, valores } = a;

    this.doCeu.color.copy(cores.doCeu);
    this.doCeu.groundColor.copy(cores.doChao);
    this.doCeu.intensity = valores.preenchimento;

    direcaoNoCeu(valores.luzAzimute, valores.luzAltura, this.paraALuz);
    this.luz.color.copy(cores.luz);
    this.luz.intensity = valores.forcaDaLuz;
    this.luz.shadow.intensity = valores.sombra;
    this.luz.target.position.copy(this.caixa.centro);
    this.luz.position.copy(this.caixa.centro).addScaledVector(this.paraALuz, HORA.distanciaDaLuz);
    Object.assign(this.luz.shadow.camera, caberNaSombra(this.paraALuz, this.caixa, HORA.distanciaDaLuz));
    this.luz.shadow.camera.updateProjectionMatrix();

    this.fundo.copy(cores.horizonte);
    this.nevoa.color.copy(cores.horizonte);
    this.nevoa.near = valores.nevoaPerto;
    this.nevoa.far = valores.nevoaLonge;

    LUZ_DA_HORA.escuro.value = valores.escuro;
    LUZ_DA_HORA.refletores.value = valores.refletores;
    // Dividido por PI, como o material iluminado do three faz com a cor dele.
    // O 0,7 e' o angulo medio de quem esta' virado pra todo lado.
    LUZ_DA_HORA.direta.value.copy(cores.luz).multiplyScalar((valores.forcaDaLuz * 0.7) / Math.PI);
    LUZ_DA_HORA.emVolta.value.copy(cores.doChao).lerp(cores.doCeu, 0.65).multiplyScalar(valores.preenchimento / Math.PI);
    ACABAMENTO_DO_CORPO.piso.value = valores.pisoDeLuz;
    ACABAMENTO_DO_CORPO.contorno.value.copy(cores.contorno);

    this.ceu.aplicar(a);
    this.orla.aplicar(a);
    this.imagem.aplicar(a);
  }

  dispose(): void {
    for (const d of this.ceu.descartaveis) d.dispose();
    this.doCeu.dispose();
    this.luz.dispose();
  }
}
