import { AI, ANEL, BALL, HIT, CONTATO, TOQUE } from '../config';
import { clamp01 } from './math';

/**
 * O anel em volta da bola: QUANDO bater. Logica pura, com teste.
 *
 * A barra TOQUE morava no alto da tela e so' existia com a bola JA' no alcance
 * — 0,18 s, menos que o tempo de um olho ir ate' ela e voltar. Quem joga olha
 * pra bola. Entao a leitura foi pra bola, e comeca ANTES: o anel aparece aberto
 * um pouco antes de a bola chegar no braco, fecha enquanto ela vem, e fechado
 * (dourado) e' a hora. E' o mesmo numero que o `Hitter` usa no toque de
 * verdade; aqui so' se decide quao aberto ele aparece.
 */

/**
 * Segundos ate' a bola entrar no alcance, se ela e o atleta seguirem como
 * estao. Zero: ja' da' pra tocar. Null: por este caminho ela nao chega.
 *
 * Tudo RELATIVO ao atleta: (x, y, z) e' a bola medida a partir dos pes dele, e
 * (vx, vy, vz) a velocidade dela descontada a dele — quem corre pra bola ve' o
 * anel fechar mais cedo, que e' o que acontece de fato.
 *
 * Sem o arrasto do ar, que em meio segundo nao muda nada que se veja. Isto e'
 * desenho: quem decide o toque continua sendo `Hitter.alcanca`.
 */
export function tempoAteOAlcance(
  x: number, y: number, z: number, vx: number, vy: number, vz: number,
): number | null {
  const raio2 = HIT.reachRadius * HIT.reachRadius;
  const g = BALL.gravity;

  // De lado: quando a distancia no chao cai pro raio do braco.
  let deLado = 0;
  const longe = x * x + z * z - raio2;
  if (longe > 0) {
    const a = vx * vx + vz * vz;
    const b = x * vx + z * vz;
    const delta = b * b - a * longe;
    // Parada, se afastando, ou passando ao largo.
    if (a < 1e-6 || b >= 0 || delta < 0) return null;
    deLado = (-b - Math.sqrt(delta)) / a;
  }

  // De cima: quando ela desce ate' a ponta dos dedos. A que ainda sobe, e vai passar
  // deles, conta na VOLTA: pegar a bola na subida e' estragar o passe do parceiro.
  const acima = y - HIT.verticalReach;
  const volta = vy * vy + 2 * g * acima;
  const deCima = acima > 0 || (vy > 0 && volta > 0) ? (vy + Math.sqrt(volta)) / g : 0;

  const t = Math.max(deLado, deCima);
  if (t === 0) return y >= -HIT.lowReach ? 0 : null;

  // As duas coisas tem que valer JUNTAS: a bola que desce longe do corpo, ou
  // que chega no corpo ja' rente ao chao, nao e' desta vez.
  const px = x + vx * t;
  const pz = z + vz * t;
  if (px * px + pz * pz > raio2 * 1.02) return null;
  return y + vy * t - (g * t * t) / 2 >= -HIT.lowReach ? t : null;
}

/** Uma faixa de altura, em metros a partir dos pes. */
export type Faixa = readonly [number, number];

/** O toque que vem: daqui a quantos segundos, e onde a bola vai estar, medida dos pes. */
export interface Hora { em: number; x: number; y: number; z: number }

/** Quanto o braco estica, de 0 (na zona limpa) a 1 (a ponta do alcance). */
export function estica(distancia: number, alcance: number = HIT.reachRadius): number {
  const limpa = HIT.reachRadius * TOQUE.zonaLimpa;
  return clamp01((distancia - limpa) / Math.max(0.01, alcance - limpa));
}

/** Quao dura e' a bola a esta velocidade, de 0 (um passe) a 1 (a cortada mais forte). */
export function dureza(velocidade: number): number {
  return clamp01((velocidade - TOQUE.velocidadeFacil) / (TOQUE.velocidadeDificil - TOQUE.velocidadeFacil));
}

const foraDa = (y: number, [de, ate]: Faixa): number => (y < de ? de - y : y > ate ? y - ate : 0);

/**
 * A hora do toque de quem esta' com os pes no chao: o melhor contato que esta bola
 * ainda vai dar. Null: por este caminho ela nao chega.
 *
 * Bater assim que "da' pra bater" era pegar toda bola longe do corpo: o levantamento
 * saia 60 cm acima das maos, e a manchete a 90 cm dos bracos. Aqui a bola desce ate'
 * a mao (na testa, ou na plataforma da manchete) e chega no corpo, e e' ESTE instante
 * que o anel promete, que a CPU espera, e pra onde os bracos vao.
 *
 * As medidas sao a partir dos pes. (ax, az) e' a corrida do atleta: quem corre pra
 * bola para embaixo dela, e nao passa reto. `alta` e' a faixa boa por cima da
 * cabeca, que muda com o que ele quer (`CONTATO.levantar` ou `CONTATO.atacar`).
 */
export function horaDoToque(
  x: number, y: number, z: number, vx: number, vy: number, vz: number, ax: number, az: number, alta: Faixa, out: Hora,
): Hora | null {
  const entra = tempoAteOAlcance(x, y, z, vx - ax, vy, vz - az);
  if (entra === null) return null;
  const a2 = ax * ax + az * az;
  let melhor = -Infinity;
  for (let t = entra; t <= entra + CONTATO.espera; t += PASSO_DA_HORA) {
    const altura = y + vy * t - (BALL.gravity * t * t) / 2;
    if (altura < BALL.radius) break;
    let px = x + vx * t;
    let pz = z + vz * t;
    const encontro = a2 > 1e-6 ? (px * ax + pz * az) / a2 : 0;
    const corre = encontro > 0 ? Math.min(t, encontro) : t;
    px -= ax * corre;
    pz -= az * corre;
    const longe = Math.hypot(px, pz);
    // Bola mansa se pega por cima; a que vem dura e' que pede a manchete.
    const mansa = 1 - dureza(Math.hypot(vx, vy - BALL.gravity * t, vz));
    const porCima = CONTATO.foraDaMao * foraDa(altura, alta);
    const porBaixo = CONTATO.foraDaMao * foraDa(altura, CONTATO.manchete) + CONTATO.mansaPorCima * mansa;
    const nota = -estica(longe) - CONTATO.longe * longe - Math.min(porCima, porBaixo);
    // So' o que melhora de verdade vale esperar: entre dois iguais, o primeiro.
    if (nota <= melhor + 1e-3) continue;
    melhor = nota;
    out.em = t;
    out.x = px;
    out.y = altura;
    out.z = pz;
  }
  return melhor === -Infinity ? null : out;
}

/** De quanto em quanto tempo a bola e' olhada em `horaDoToque`. Menos que um quadro. */
const PASSO_DA_HORA = 0.01;

/** Quao aberto o anel aparece faltando `em` segundos pro toque: 1 surgindo, 0 e' AGORA. Null esconde. */
export function anelDaHora(em: number): number | null {
  if (em > ANEL.antecedencia) return null;
  return clamp01((em - ANEL.agora) / (ANEL.antecedencia - ANEL.agora));
}

/**
 * O anel de quem esta' no AR (ou deitado): sem chao, a hora sai do contato que ha'.
 *
 * `qualidade` e' a do contato agora, ou negativa fora do alcance; `tempo`, o de
 * `tempoAteOAlcance`. Os dois trechos se encontram em `ANEL.naBorda`: e' o anel
 * no instante em que a bola toca a ponta do braco, onde a qualidade e' zero.
 */
export function aberturaDoAnel(qualidade: number, tempo: number | null): number | null {
  if (qualidade >= 0) {
    return ANEL.naBorda * (1 - Math.min(1, qualidade / AI.qualidadeParaBater));
  }
  if (tempo === null || tempo > ANEL.antecedencia) return null;
  return ANEL.naBorda + (1 - ANEL.naBorda) * (tempo / ANEL.antecedencia);
}
