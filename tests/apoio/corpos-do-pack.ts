import fs from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import { CATALOGO, FAMILIAS, type Familia } from '../../src/players/corpos';
import { Corpos, type ArquivoDeCorpo } from '../../src/players/montarCorpo';

/** Os corpos de verdade, lidos do disco: o jogo carrega por URL, e isso so' o Vite resolve. */
const lerArquivo = async (arquivo: string): Promise<ArquivoDeCorpo> => {
  const buf = fs.readFileSync(new URL(`../../src/assets/corpos/${arquivo}.glb`, import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((ok, err) => loader.parse(ab, '', (g) => ok({ scene: g.scene, animations: g.animations }), err));
};

/** Os arquivos como o loader entrega, antes de virarem peca. Cheio depois de `corposDoPack`. */
export const lidos = {} as Record<Familia, Record<string, ArquivoDeCorpo>>;

let pronto: Promise<Corpos> | null = null;
export const corposDoPack = (): Promise<Corpos> => {
  pronto ??= (async () => {
    for (const familia of FAMILIAS) {
      lidos[familia] = {};
      for (const [id, fonte] of Object.entries(CATALOGO[familia].fontes)) lidos[familia][id] = await lerArquivo(fonte.arquivo);
    }
    return Corpos.deArquivos(lidos);
  })();
  return pronto;
};
