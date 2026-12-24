import * as THREE from 'three';
import { HORA } from '../config';
import { PRAIA } from './praia';

/**
 * A POCA DE LUZ: de noite, o refletor so' alcanca a quadra.
 *
 * A cena tem uma luz direcional so', e sempre a mesma (entrar ou sair luz
 * recompila tudo). De dia ela e' o sol e vale em todo lugar; de noite ela e' o
 * refletor, e refletor ilumina um pedaco de areia. Em vez de mais luzes, os
 * materiais grandes (areia, orla, corpos) apagam a luz DIRETA fora de um
 * retangulo em volta de cada quadra — o que sobra la' e' a luz do ceu, azul e
 * fraca. E' o que faz a quadra virar uma ilha clara no meio da praia escura.
 *
 * Um objeto so' de uniformes: quem muda a hora mexe aqui e vale pra todos, sem
 * recompilar nada.
 */
export const LUZ_DA_HORA = {
  /** 0 e' dia: a luz vale em todo lugar. 1 e' noite: so' dentro das pocas. */
  escuro: { value: 0 },
  /** (x, z, meia largura, meio comprimento) de cada poca, no MUNDO. */
  pocas: { value: PRAIA.map(() => new THREE.Vector4()) },
  /** Quanto os refletores e as lampadas estao acesos, de 0 a 1. */
  refletores: { value: 0 },
  /**
   * A luz da hora ja' como cor que chega numa superficie qualquer: a do sol (ou
   * do refletor) e a do ceu. Pro que nao usa material iluminado do three.
   */
  direta: { value: new THREE.Color() },
  emVolta: { value: new THREE.Color() },
};

/** Longe assim, a poca nao encosta em nada: e' como uma quadra apagada. */
const APAGADA = 1e5;

/** Acende uma poca em cada quadra viva. As outras posicoes da lista se apagam. */
export function porPocas(centros: ReadonlyArray<{ x: number; z: number }>): void {
  LUZ_DA_HORA.pocas.value.forEach((p, i) => {
    const c = centros[i];
    p.set(c ? c.x : APAGADA, c ? c.z : APAGADA, HORA.poca.meiaLargura, HORA.poca.meioComprimento);
  });
}
porPocas(PRAIA.map((l) => l.posicao));

export const GLSL_DA_POCA = `
  uniform float escuroDaHora;
  uniform vec4 pocasDeLuz[${PRAIA.length}];
  vec3 claroDaPoca(vec2 noMundo) {
    float claro = 0.0;
    for (int i = 0; i < ${PRAIA.length}; i++) {
      vec2 q = abs(noMundo - pocasDeLuz[i].xy) - pocasDeLuz[i].zw;
      // Distancia ate' a borda, negativa dentro.
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      claro = max(claro, 1.0 - smoothstep(${(-HORA.poca.deDentro).toFixed(1)}, ${HORA.poca.morre.toFixed(1)}, d));
    }
    // Fora dela sobra o luar: pouco, e azul. Sem ele a areia entre a quadra e
    // o mar virava uma tarja preta.
    return mix(vec3(1.0), max(vec3(claro * 1.12), vec3(0.07, 0.11, 0.2)), escuroDaHora);
  }`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * Liga a poca num material iluminado do three (`onBeforeCompile`).
 *
 * `varying` diz se o shader ja' tem a posicao no mundo (o chao tem a dele):
 * dois varyings com a mesma conta seriam dois envios por vertice.
 */
export function porPocaDeLuz(shader: Shader, varying: string | null = null): void {
  shader.uniforms.escuroDaHora = LUZ_DA_HORA.escuro;
  shader.uniforms.pocasDeLuz = LUZ_DA_HORA.pocas;
  if (!varying) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNaPoca;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vNaPoca = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
        #else
          vNaPoca = (modelMatrix * vec4(transformed, 1.0)).xz;
        #endif`);
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${varying ? '' : 'varying vec2 vNaPoca;'}${GLSL_DA_POCA}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 naPoca = claroDaPoca(${varying ?? 'vNaPoca'});
      reflectedLight.directDiffuse *= naPoca;
      reflectedLight.directSpecular *= naPoca;`);
}
