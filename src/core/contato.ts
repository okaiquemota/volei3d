import { AI, ANEL, BALL, HIT } from '../config';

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

  // De cima: quando ela desce ate' a ponta dos dedos.
  const acima = y - HIT.verticalReach;
  const deCima = acima > 0 ? (vy + Math.sqrt(vy * vy + 2 * g * acima)) / g : 0;

  const t = Math.max(deLado, deCima);
  if (t === 0) return y >= -HIT.lowReach ? 0 : null;

  // As duas coisas tem que valer JUNTAS: a bola que desce longe do corpo, ou
  // que chega no corpo ja' rente ao chao, nao e' desta vez.
  const px = x + vx * t;
  const pz = z + vz * t;
  if (px * px + pz * pz > raio2 * 1.02) return null;
  return y + vy * t - (g * t * t) / 2 >= -HIT.lowReach ? t : null;
}

/**
 * Quao aberto o anel aparece, de 1 (acabou de surgir) a 0 (fechado: bata). Null
 * esconde.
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
