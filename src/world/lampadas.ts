import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LUZ_DA_HORA } from './luzDaHora';

/** Tudo que ACENDE no cenario: varal, refletor, fita de luz do ginasio. Uma malha por lugar. */

/**
 * Uma lampada: a geometria pronta, da cor da luz — que pode passar de 1, e e'
 * isso que transborda em brilho. `centro` e' por onde o shader a encolhe quando
 * a camera chega perto: a camera do menu passeia no meio do varal.
 */
export function lampada(geo: THREE.BufferGeometry, m: THREE.Matrix4, luz: THREE.Color): THREE.BufferGeometry {
  const solta = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m);
  solta.deleteAttribute('uv');
  solta.deleteAttribute('normal');
  solta.computeBoundingSphere();
  const n = (solta.getAttribute('position') as THREE.BufferAttribute).count;
  const cores = new Float32Array(n * 3);
  const centros = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    luz.toArray(cores, i * 3);
    solta.boundingSphere!.center.toArray(centros, i * 3);
  }
  solta.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  solta.setAttribute('centro', new THREE.BufferAttribute(centros, 3));
  return solta;
}

/** Junta as lampadas. Elas nao recebem luz: apagadas sao vidro, acesas passam de 1. */
export function construirLampadas(partes: THREE.BufferGeometry[]): { malha: THREE.Mesh; dispose(): void } {
  const geo = mergeGeometries(partes)!;
  for (const g of partes) g.dispose();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.refletoresDaHora = LUZ_DA_HORA.refletores;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 centro;')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(centro, position, smoothstep(3.0, 9.0, distance(cameraPosition, (modelMatrix * vec4(centro, 1.0)).xyz)));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float refletoresDaHora;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(0.8, 0.78, 0.7), vColor.rgb, refletoresDaHora);');
  };
  material.customProgramCacheKey = () => 'lampadas';
  const malha = new THREE.Mesh(geo, material);
  malha.name = 'lampadas';
  return {
    malha,
    dispose(): void {
      geo.dispose();
      material.dispose();
    },
  };
}
