import * as THREE from 'three';
import { direcaoNoCeu, type Ambiente } from './ambiente';

/**
 * O ceu: degrade, sol (ou lua), faixas de nuvem e estrelas, num shader so'.
 *
 * E' uma CUPULA e nao um fundo de tela. Fundo de tela e' desenhado colado no
 * quadro: nao gira com a camera, entao trocar o enquadramento faria o horizonte
 * deslizar e o degrade ficar parado — os dois descolam, e o erro aparece
 * exatamente quando se mexe na roda. A cupula gira junto porque esta' no mundo.
 *
 * O degrade e' pela ALTURA acima do horizonte. Ele ja' foi uma textura esticada
 * da ponta de baixo da esfera ate' a de cima, e ali o horizonte caia bem no
 * meio dela: na linha do mar o ceu ja' estava azul cheio, a cor de horizonte so'
 * existia embaixo do chao, e o mar terminava numa linha dura contra o ceu.
 *
 * Nao recebe nevoa nem escreve profundidade: ela e' o fundo de tudo. A cor
 * rente ao horizonte e' a MESMA da nevoa, que e' onde o chao se dissolve.
 */
export interface CeuConstruido {
  malha: THREE.Mesh;
  descartaveis: Array<{ dispose(): void }>;
  /** Pinta a hora: as cores, onde esta' o astro, quantas estrelas. */
  aplicar(ambiente: Ambiente): void;
  /** O ceu anda: as faixas de nuvem e o piscar das estrelas. */
  atualizar(dt: number): void;
}

/**
 * `raio` vem do `far` da camera: a cupula tem que caber dentro do alcance de
 * visao, ou ela e' recortada e o ceu vira preto.
 */
export function construirCeu(raio: number): CeuConstruido {
  const uniformes = {
    horizonte: { value: new THREE.Color() },
    meio: { value: new THREE.Color() },
    zenite: { value: new THREE.Color() },
    corDoAstro: { value: new THREE.Color() },
    corDaNuvem: { value: new THREE.Color() },
    paraOAstro: { value: new THREE.Vector3(0, 1, 0) },
    halo: { value: 0 },
    disco: { value: 0 },
    estrelas: { value: 0 },
    tempo: { value: 0 },
  };

  const geo = new THREE.SphereGeometry(raio, 32, 20);
  const material = new THREE.ShaderMaterial({
    uniforms: uniformes,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
    vertexShader: `
      varying vec3 vPraOnde;
      void main() {
        vPraOnde = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPraOnde;
      uniform vec3 horizonte, meio, zenite, corDoAstro, corDaNuvem, paraOAstro;
      uniform float halo, disco, estrelas, tempo;

      float sorte(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float ruido(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(sorte(i), sorte(i + vec2(1.0, 0.0)), f.x),
                   mix(sorte(i + vec2(0.0, 1.0)), sorte(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      float nuvens(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * ruido(p);
          p = p * 2.03 + vec2(17.1, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vPraOnde);
        float alto = max(d.y, 0.0);

        // Rente ao mar a cor muda depressa; dali pra cima, devagar.
        vec3 cor = mix(horizonte, meio, 1.0 - exp(-alto * 9.0));
        cor = mix(cor, zenite, smoothstep(0.1, 0.8, alto));

        // O clarao em volta do astro: um largo, que pinta aquele lado do ceu, e
        // um fechado, que e' o ar brilhando em volta do disco.
        float junto = max(dot(d, paraOAstro), 0.0);
        float largo = pow(junto, 5.0) * (0.35 + 0.65 * exp(-alto * 4.0));
        float fechado = pow(junto, 90.0);
        cor += corDoAstro * halo * (largo * 0.38 + fechado * 0.7);

        // Nuvens num teto plano la' em cima: dividir pela altura e' a
        // perspectiva dele, e por isso elas se achatam e se juntam no horizonte.
        // A mesma nuvem lida um passo na direcao do astro diz que lado dela
        // esta' aceso.
        float azimute = atan(d.x, d.z);
        vec2 noTeto = d.xz / (alto + 0.09) * 0.75 + vec2(tempo * 0.005, tempo * 0.002);
        float denso = nuvens(noTeto);
        float faixa = smoothstep(0.5, 0.68, denso) * smoothstep(0.012, 0.09, alto);
        float acesa = clamp((denso - nuvens(noTeto + normalize(paraOAstro.xz + vec2(1e-4)) * 0.22)) * 2.6 + 0.6, 0.0, 1.0);
        vec3 daNuvem = mix(mix(meio, corDaNuvem, 0.5) * 0.82, corDaNuvem, acesa) + corDoAstro * largo * halo * (0.25 + 0.35 * acesa);
        cor = mix(cor, daNuvem, faixa * 0.85);

        // Estrelas numa grade de direcoes: uma por celula, com brilho sorteado.
        if (estrelas > 0.0) {
          vec2 g = vec2(azimute * 46.0, asin(clamp(d.y, -1.0, 1.0)) * 46.0);
          vec2 celula = floor(g);
          float s = sorte(celula);
          vec2 centro = vec2(0.25) + 0.5 * vec2(sorte(celula + 3.1), sorte(celula + 9.7));
          float tamanho = 0.035 + 0.06 * pow(fract(s * 37.3), 6.0);
          float ponto = smoothstep(tamanho, tamanho * 0.25, length(fract(g) - centro)) * step(0.6, s);
          float pisca = 0.75 + 0.25 * sin(tempo * (1.0 + 3.0 * s) + s * 40.0);
          cor += vec3(0.8, 0.88, 1.0) * ponto * pisca * estrelas * (0.25 + 1.5 * pow(fract(s * 91.7), 3.0))
            * smoothstep(0.02, 0.25, alto) * (1.0 - faixa);
        }

        // O disco, por cima de tudo menos das nuvens. Ele passa de 1 de
        // proposito: e' o que transborda em brilho no grafico ALTO.
        float angulo = acos(clamp(dot(d, paraOAstro), -1.0, 1.0));
        float raioDoDisco = 0.021;
        float noDisco = 1.0 - smoothstep(raioDoDisco * 0.88, raioDoDisco, angulo);
        cor = mix(cor, corDoAstro * disco, noDisco * (1.0 - faixa * 0.55) * step(0.001, disco) * smoothstep(-0.004, 0.002, d.y));

        gl_FragColor = vec4(cor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const malha = new THREE.Mesh(geo, material);
  malha.name = 'ceu';
  // Fundo de tudo: desenha primeiro e nao disputa profundidade com nada.
  malha.renderOrder = -1;

  return {
    malha,
    descartaveis: [geo, material],
    aplicar({ cores, valores }: Ambiente): void {
      uniformes.horizonte.value.copy(cores.horizonte);
      uniformes.meio.value.copy(cores.meio);
      uniformes.zenite.value.copy(cores.zenite);
      uniformes.corDoAstro.value.copy(cores.astro);
      uniformes.corDaNuvem.value.copy(cores.nuvem);
      uniformes.halo.value = valores.halo;
      uniformes.disco.value = valores.disco;
      uniformes.estrelas.value = valores.estrelas;
      direcaoNoCeu(valores.astroAzimute, valores.astroAltura, uniformes.paraOAstro.value);
    },
    atualizar(dt: number): void {
      // Volta a zero de hora em hora, como o mar: o float do shader perde casas.
      uniformes.tempo.value = (uniformes.tempo.value + dt) % 3600;
    },
  };
}
