# Notas para o Claude Code

Vôlei de praia 3D em TypeScript + Three.js + Vite. Projeto pessoal, sem
framework de jogo — tudo escrito à mão. Irmão do `rpk.fps`, e a fundação veio
de lá.

## Comandos

- `npm run dev` — servidor de desenvolvimento
- `npm run typecheck` — `tsc --noEmit`, roda em segundos
- `npm test` — typecheck + os testes da lógica pura
- `npm run build` — typecheck + bundle

**Sempre rode `npm test` antes de considerar uma mudança pronta.** O `strict`
está ligado, junto com `noUnusedLocals` e `noUnusedParameters`.

## Convenções

- Comentários e textos de UI em **português, sem acento no código-fonte**. O HUD
  diz `VOCE VENCEU`, `PLACAR FINAL`, `BOLA NO CHAO`. Entidade HTML só para
  símbolo. Este arquivo tem acento porque é markdown; o código não tem.
- Números de balanceamento vão em `src/config.ts`, com um comentário dizendo
  **por que** o valor é aquele. Não espalhe constante mágica no meio da lógica.
- Nenhum asset externo. Textura é canvas 2D, geometria é primitiva do Three.
  É por isso que `build:single` funciona inteiro aqui, diferente do rpk.fps.
- Nada de alocar no laço: vetores temporários ficam no escopo do módulo
  (`_pos`, `_vel`, `_alvo`), geometrias são compartilhadas entre os atletas.
- Vindo do rpk.fps sem mudança: `gpu.ts`, `PerfMeter.ts`, `vite.config.ts`,
  `tsconfig.json`, os scripts de build e o workflow. `math.ts` veio podado e
  `Input.ts` veio sem o pointer lock.

## Onde mexer em cada coisa

- Medidas da quadra, física da bola, força dos toques, dificuldade da IA,
  regras da partida: **tudo** em `src/config.ts`.
- Geometria e colisores da quadra: `world/buildCourt.ts` — os dois saem dos
  mesmos números, de propósito.
- Como a bola se move: `world/Physics.ts`. Leia o aviso antes de mexer.
- Os adversários do circuito, as notas, a cor e o corpo deles:
  `match/personagens.ts` (a lista `ELENCO`). O que cada nota vira em número:
  `match/habilidade.ts`.
- Montar personagem (peças, encaixe, sorteio da CPU, o seu salvo):
  `players/corpos.ts`, lógica pura. As peças em si: `players/catalogoDeCorpos.ts`,
  GERADO por `scripts/preparar-corpos.mjs` — não editar à mão. A montagem em
  three: `players/montarCorpo.ts`. A tela: `ui/TelaJogador.ts`; as fotos das
  cartas: `ui/retratos.ts`.
- Como um toque é resolvido: `players/Hitter.ts`. As jogadas (bloqueio, largada,
  saque viagem, SUPER) e o nome que um ponto merece: `match/jogadas.ts`, puro; os
  números em `BLOQUEIO`, `LARGADA`, `VIAGEM` e `SUPER`.
- O que se sente num golpe (tremor, congelada, poeira, risco da bola):
  `core/impacto.ts` (puro), `world/Particulas.ts` e `world/CaudaDaBola.ts`.
- Regras: `match/Match.ts`. É lógica pura, tem teste, mexa com teste.
- "Lógica pura" aqui quer dizer **sem nada de render** — sem `Mesh`,
  `Material`, `Scene` ou geometria. O `Vector3` do Three entra à vontade: é
  biblioteca de vetores e roda no Node. Confundir os dois leva a reimplementar
  matemática de vetor à mão por nada.
- HUD: markup em `index.html`, setters em `ui/HUD.ts`, estilo em `ui/hud.css`.
  Quando bater (o anel na bola): `core/contato.ts`. A palavra que sai do toque:
  `ui/avisoDoToque.ts`.
- O fim do set: a câmera e os tempos em `core/festa.ts` (puro) e `FESTA`, os
  números da partida em `match/estatisticas.ts`, a tela em `ui/TelaDoFim.ts` e
  `ui/fim.css`. Quem conduz é o `Game`.
- Celular em pé: a lente em `core/lente.ts`, o pedido de tela deitada em
  `ui/telaDeitada.ts`, os menus em TELAS PEQUENAS, no fim do `ui/style.css`.
- Menu, pausa e fim de jogo: `ui/Screens.ts`. Ele é o único dono da classe
  `body.tela-aberta` — é ela que apaga o HUD atrás das telas e que decide
  quando soltar o foco do botão clicado.
- Uma partida numa quadra num lugar do mundo: `world/Arena.ts`. Onde ficam as
  quadras da praia: `world/praia.ts` — é só dado, mexer ali não mexe em código.
- O chão da praia: `world/buildBeach.ts`. Um só, pro mundo inteiro.
- O mar, os coqueiros, guarda-sóis, barracas, morros e ilha: ONDE cada um fica em
  `world/orla.ts` (puro, com teste), o desenho em `world/buildOrla.ts`, os
  números em `ORLA` no config. Só no cenário AREIA. O campeonato em volta das
  quadras (arquibancada, bandeiras, varal): `world/evento.ts` e `buildEvento.ts`.
- O ginásio: `world/ginasio.ts` (puro) e `world/buildGinasio.ts`. Dos três
  cenários: placas em `buildPlacas.ts`, torcida em `buildTorcida.ts`, o que
  acende em `lampadas.ts`, peça parada com cor por triângulo em `pecas.ts`.
- A hora do dia: as receitas em `AMBIENTES` no config, a conta em
  `world/ambiente.ts` (pura). `world/Iluminacao.ts` é o ÚNICO que escreve cor de
  luz, céu, névoa e mar. A poça do refletor, de noite: `world/luzDaHora.ts`.
  Brilho, curva de cor e vinheta: `core/Imagem.ts`.
- Quem anda pela areia: `players/Banhista.ts`. **Não** é um `Athlete`, e não
  deve virar um: `Athlete` nasce preso a um `Court` e a um `Side`, e quem passeia
  não tem nenhum dos dois. Entrar numa quadra cria um `Human`; sair descarta ele
  e devolve o bot (`Arena.ocupar` / `Arena.liberar`).
- Quem olha pra qual quadra: `core/Game.ts` (`assistir`, `arenaEmFoco`).
- A resolução AUTO (quando desce, quando sobe): `core/ResolucaoAutomatica.ts`,
  lógica pura. O `Game` só entrega o intervalo e o trabalho de cada quadro.
- Controle de toque: o dedo na quadra mora no `Input` (é o mouse); joystick e
  botões em `ui/ControleDeToque.ts`, a conta do joystick em `core/joystick.ts`
  (pura, com teste). Os números em `CONTROLE_DE_TOQUE` e `CELULAR` no config.
- App Android: `capacitor.config.ts`, a pasta `android/` e `src/android.ts`
  (o botão voltar). Ícone, splash e imagens da loja: `scripts/gerar-icones.mjs`.
  O que falta pra Play Store: `loja/ficha-da-loja.md`.
- Som: `audio/Som.ts` (as receitas, em Web Audio) e `audio/mixagem.ts` (as
  contas, puras e com teste). Os números em `SOM` e `VIBRACAO` no config.
- Dicas da primeira partida: `core/dicas.ts` (qual e quando, pura e com
  teste); o `Game` lê o lance e desenha. Controle de videogame:
  `core/controleDeJogo.ts` (puro) e `Input.atualizarControle`. Troca de
  teclas: `core/teclas.ts` (puro) e a tradução no `Input`; a tela em
  `Screens.montarTeclas`. Rastro do lance: `core/rastro.ts` e
  `world/RastroDoLance.ts`.
- Online: o protocolo em `online/protocolo.ts` (puro, com teste), a conversão
  pro fio em `online/sincronia.ts`, o comando do outro em
  `online/EntradaRemota.ts`; o relógio e a bola adiantada do visitante em
  `online/relogio.ts` e `online/previsao.ts`; anfitrião e visitante no `Game` (`comecarComo...`,
  `atualizar...`); a tela em `Screens.montarOnline`; o servidor de salas em
  `servidor/`. Os números em `ONLINE` no config.

## A regra que sustenta o projeto inteiro

**`passoDaBola` e `preverQueda` são a mesma integração.**

A IA prevê onde a bola vai cair simulando o voo. Se a previsão divergir da
simulação, nada quebra de forma visível — a IA só passa a jogar mal, e leva
horas para descobrir por quê.

Por isso a bola roda em passo FIXO (1/100 s) enquanto o resto do jogo roda em
`dt` variável, e por isso `preverQueda` chama `passoDaBola` em vez de reimplementar
a conta. No protótipo em Unity as duas usavam passos diferentes (0,02 contra
0,01) e a IA mirava um ponto que a bola não visitava.

Se você mexer numa, mexa na outra. O teste `a previsao de queda bate com a
simulacao real` existe exatamente para pegar isso.

## Espaço local da quadra

Limites, lados, rede, spawns e mira são calculados em espaço LOCAL e convertidos
para mundo. Nenhum módulo de bola, jogador ou IA conhece coordenada absoluta.

Isso não é preciosismo: é o que vai permitir várias quadras numa praia sem
refatorar. E tem uma armadilha concreta:

**Velocidade se converte entre espaços por ROTAÇÃO (`applyQuaternion`), nunca
por `transformDirection`.** Aquele normaliza o resultado — uma bola a 20 m/s
viraria uma bola a 1 m/s, sem nenhum erro de tipo para avisar. Por isso o
`Court` expõe `quaternion` e `quaternionInv` separados da matriz.

## Câmera: a altura é uma conta

A linha de visão que raspa o topo da rede (2,24 m), a partir de uma câmera a
altura `h` e distância `D` da rede, toca o chão do outro lado a:

```
x = 2.24 * D / (h - 2.24)
```

O campo adversário tem 8 m. Se `x >= 8`, **o campo inteiro do adversário fica
escondido atrás da rede** — e este é um jogo em que se mira nele com o mouse.

O protótipo usava `h = 6`, `D = 9,5`, o que dá `x = 8,5`. Estava quebrado, e só
deu para ver isso com o jogo na tela. Hoje são `h = 10,5` e `D = 13`, que dão
`x = 4,8` — sobram 3,2 m de campo adversário visíveis por cima da fita.

Subir a câmera afasta tudo, então a lente fechou junto: FOV 62 → 45. **As duas
mudanças são a mesma decisão**; mexer numa sem a outra desenquadra.

## Movimento é relativo à CÂMERA, e o sinal já mordeu

`cross(frente, cima)` **já é a direita da tela** — não inverta.

Com a câmera olhando para −Z (o caso canônico) a conta devolve +X, que é a
direita. Com a nossa câmera, que fica atrás do jogador Home e olha para +Z, ela
devolve −X — e −X é mesmo a direita de quem olha naquela direção.

Um `negate()` ali troca o `A` com o `D`. E como o `D` passa a andar para a
esquerda, o sintoma parece "o controle está espelhado" em vez de "a conta está
errada" — o que manda você procurar no lugar errado.

**Conferir isso no olho não funciona**, porque as duas leituras parecem
plausíveis. O jeito é projetar o atleta na TELA e ver para que lado o pixel foi:

```js
const v = __VOLEI.player.objeto.position.clone();
v.project(__VOLEI.rig.camera);   // v.x > 0 e' a metade direita da tela
```

Lembre que o deslocamento na tela é menor que no mundo: a câmera acompanha 55%
do movimento lateral (`CAMERA.lateralFollow`), então o que importa é o SINAL,
não a magnitude.

## Armadilhas do Three (herdadas do rpk.fps, valem igual aqui)

- **NUNCA mude a quantidade de luzes durante o jogo.** Entrar ou sair uma luz —
  inclusive `visible = false`, ou esconder o pai dela — invalida os programas de
  shader de TODOS os materiais, e a recompilação trava o quadro por centenas de
  milissegundos. As duas luzes daqui nascem na inicialização. Para apagar, use
  `intensity = 0`.
- **`Game.aquecerShaders()` compila tudo antes da partida.** Ele renderiza um
  quadro de verdade: `renderer.compile` sozinho não cobre shader de sombra nem o
  envio das geometrias para a GPU. Material ou geometria novos precisam estar na
  cena nesse ponto.
- **`setMaxAnisotropy` antes de criar as texturas** — elas nascem no construtor
  da quadra, que roda no construtor do `Game`.
- **`PCFSoftShadowMap` é deprecado no r185** e cai em `PCFShadowMap` sozinho,
  poluindo o log. Não troque achando que amacia.
- **Textura é medida em METROS, não em repetições por peça** (`escalarUVsDaCaixa`).
  Sem isso, a areia de 400 m e a linha de 0,06 m mostram uma repetição cada, e o
  grão sai milhares de vezes maior numa que na outra.
- **A névoa usa a MESMA cor do céu.** Destoando, a borda da areia recorta do céu
  como adesivo.

## A areia é maior que a quadra, de propósito

A laje do protótipo era quadra + zona livre + 2 m: 18 por 26 metros. Da câmera em
terceira pessoa a areia acabava a treze metros e virava céu — a quadra lia como
um tapete voador, não como uma praia.

**A medida certa para o jogo não é a medida certa para a imagem.** A areia
desenhada vai a 400 m e a névoa come o fim dela. Os limites de corrida e de bola
dentro/fora continuam saindo do `Court`, com a zona livre de 4 m intacta.

## Ataque: a geometria da rede é quem manda, não o número

A carga do ataque escala a velocidade pedida (`ATAQUE`), mas quem decide o que
sai é o laço de folga da rede: se a trajetória não cruza a fita com folga, ele
alonga o tempo de voo até cruzar — e isso **desfaz** a força.

A conta que explica tudo: um ataque com contato a `h`, a `D` metros da rede,
mirando `z`, cruza a fita a

```
altura = h + vy*t_rede - g*t_rede²/2,   t_rede = D / vz
```

Com contato a 2,5 m (de pé, braço esticado) e a folga de 0,35 m do passe,
**nenhuma velocidade passa** — nem 10, nem 24 m/s. Toda carga convergia para o
mesmo balão, e a queixa "o ataque parece toque normal" era literalmente isso.

Duas coisas resolveram, e as duas são geometria, não balanceamento:

- a folga exigida de um ATAQUE caiu para 0,15 m (`ATAQUE.folgaDaRede`); passe,
  levantamento e saque seguem com 0,35;
- o ataque forçado passou a usar o solver de TEMPO. Antes, com os pés no chão,
  `escolherAcao` devolvia "levantamento" — solver de ápice, arco de 6 m.

O resultado medido (m/s, com carga 0,3 / 0,7 / 1), e é a forma que o jogo deve ter:

| de onde | 0,3 | 0,7 | 1 |
|---|---|---|---|
| de pé, fundo | 13,2 | 14,0 | 14,1 |
| de pé, na rede | 11,0 | 11,4 | 11,4 |
| pulando, a 4 m da rede | 14,6 | 15,0 | 14,9 |
| **pulando, na rede** | **18,3** | **22,9** | **26,3** |

A folga sobre a fita se mede SIMULANDO o voo com o arrasto (`folgaSobreARede`).
A fórmula ali de cima não tem arrasto: ela jurava que passava, e 97% dos ataques
de pé, do fundo, raspavam a fita.

De pé a carga quase não faz nada, e isso é **correto**: não se crava uma bola com os
pés no chão. Se alguém "consertar" isso um dia, vai estar lutando contra a
altura da rede, não contra um número.

## Marcadores: medir isso é mais escorregadio do que parece

O anel branco sai de `preverPouso`, a mesma previsão da IA. Ele mira
`floorY + BALL.radius`, não `floorY`: a bola toca a areia com o CENTRO a um raio
de altura, e prever até o chão erra uns dez centímetros sempre para o mesmo
lado. Se mexer nisso, mexa nos dois — marcador e IA — ou eles passam a discordar
sobre onde a bola cai.

Três maneiras de medir errado que já me pegaram, todas acusando metros de erro
num marcador que estava certo:

- **a CPU intercepta.** Mandando o lance para o campo adversário, ela devolve no
  meio do voo e o ponto de queda muda. O marcador acertou a trajetória que
  existia. Meça com o lance ficando no próprio campo.
- **a partida teleporta a bola.** Entre lances, o `Match` cobra o ponto e,
  passado o intervalo, `iniciarSaque` PRENDE a bola na mão do sacador — no meio
  do voo seguinte. Congele com `g.match.update = () => {}`.
- **ler o marcador depois do `update` no quadro do toque.** A bola já quicou, e
  o marcador passou a mostrar a queda SEGUINTE. Leia antes.

Com as três corrigidas: 0,9 cm de erro médio, 1,8 cm no pior caso.

## Medir o input é onde eu mais me enganei

Uma queixa de "o clique direito não ataca" custou QUATRO medições erradas antes
de virar diagnóstico, e nenhuma delas apontava para o lugar certo. A ordem em
que elas mentiram, porque o padrão se repete:

1. **a bola continua presa.** `Ball.teleportar` não solta a âncora, e a partida
   prende a bola na mão do sacador no início. `alcanca()` recusa bola presa,
   então nenhum clique fazia nada — nem o esquerdo.
2. **a partida cobra o ponto.** Deixando o `Match` ver a queda do primeiro
   caso, ele entra em "intervalo", `rallyVivo` vira falso, e todos os casos
   seguintes falham em silêncio.
3. **a CPU devolve.** O espião registrava QUALQUER `ball.bater`, então o que se
   media era a devolução da IA — uma velocidade apontando para trás, que parecia
   bug de balística.
4. **`ultimaAcao` vaza entre casos.** Um lance que não aconteceu aparece como se
   tivesse acontecido, porque o campo guarda o anterior.

5. **congelar a partida quebra a contagem de toques.** `match.update` é quem
   zera os toques no cruzamento da rede; com ele parado, o quarto lance seguido
   dispara "QUATRO TOQUES", a partida sai do rally e todos os casos seguintes
   falham calados. Chame `match.comecar()` + `registrarToque(quemSaca)` a cada
   caso.
6. **a bola cai enquanto se carrega.** Medindo carga de 800 ms com a bola solta,
   ela já está na areia na hora da soltada. Congele a bola durante a carga.
7. **a câmera volta sozinha.** Com a partida em `playing`, `rig.update` a
   reposiciona todo quadro e qualquer câmera de depuração é desfeita. Solte o
   alvo (`g.rig.alvo = null`) antes de enquadrar à mão.
8. **espiar dentro do `bater` não diz por que ele não foi chamado.** Se um
   portão anterior (`alcanca`, `rallyVivo`, buffer) barrou, o espião nem roda —
   e a ausência de dado parece "não bateu" em vez de "nem tentou".

O padrão: **o jogo é um sistema vivo, e uma bancada que não o congela mede
outra coisa — mas congelar demais cria problemas novos.** Antes de medir input,
desligue o que se move (`g.match.update`, `g.opponent.update`, `g.ball.soltar()`),
zere o que guarda estado entre casos, e instrumente o portão que barra, não o
que está depois dele.

E registre só o PRIMEIRO evento de cada tipo. Foi o que separou "a balística
manda a bola para trás" de "a CPU devolveu".

## Como testar de verdade

**Não dá para medir fps neste ambiente.** Sob renderização por software o jogo
roda a uns 2 fps por melhor que esteja, e qualquer conclusão tirada dali mede o
SwiftShader. O que vale medir aqui: `renderer.info.render.calls`, `.triangles`,
`info.programs.length` e `memory.geometries` — todos independentes de GPU. E o
tempo de quadro COMPARADO entre duas configurações, que pega o que a contagem
não pega (preenchimento, passes de tela cheia) — ver "Como medir o quadro".

**Não espere o relógio.** O `dt` é limitado a 1/20 por quadro, então a 2 fps um
minuto real vira um segundo de jogo. Avance o tempo de JOGO chamando o `update`:

```js
for (let t = 0; t < segundos; t += 1 / 60) __VOLEI.update(1 / 60);
```

Uma partida inteira de 15 pontos roda em segundos assim. Foi como se verificou a
rotação de saque e o fim de jogo.

**Duas armadilhas que já custaram medição errada aqui:**

- `g.player.motor.moverPara(...)` não funciona num teste: o `Human.update`
  sobrescreve a direção com o input a cada quadro. Ou aperte as teclas de
  verdade (`page.keyboard.down('d')`), ou zere `g.player.input` para o
  `atualizarMovimento` sair cedo e deixar o comando externo valer.
- `page.keyboard.press('Space')` não vira pulo num laço de `update` manual: o
  `wasPressed` é consumido pelo `endFrame` do laço de render antes do seu laço
  rodar. Chame `motor.pular()` direto.

## Erro que se repete não é erro: é ruído

A IA sorteava o erro de posição (`positionError`) dentro de
`atualizarAlvoDeCorrida`, que roda a cada `AI.decisionCooldown` — 0,08 s, doze
vezes por segundo. O comentário dizia "uma vez por decisão, senão vira tremor",
e a intenção estava certa; o efeito era o contrário do escrito. Doze desvios
aleatórios em torno do ponto certo **se cancelam**: a IA convergia pra queda
exata por mais alto que fosse o número, e `positionError` não defendia nada.

Foi o que deixou dois bots no `dificil` rebatendo por 87 segundos de média sem
ninguém errar. Sorteado uma vez **por bola lida** (`erroDeLeitura`), o mesmo
número vira leitura errada de verdade, que se paga.

Vale como regra: todo erro aleatório que a IA comete tem que durar o tempo da
decisão que ele estraga. Sorteado por quadro, ele não existe.

## Dois bots não jogam vôlei sozinhos por acidente

A IA devolvia toda bola de primeira, num balão alto mirado no fundo do campo
adversário. Contra um humano isso passa despercebido — quem termina o ponto é o
humano, que ataca. Entre dois bots, não: o balão sempre chega, sempre é
alcançado e sempre volta. Medido, dava **0 a 0 depois de dois minutos**, e uma
praia inteira de quadras congeladas.

O conserto não foi deixar a IA errar mais, foi fazer ela **armar**: primeiro
toque fica em casa, perto da rede (`chanceDeArmar`), segundo é ataque de
verdade. O `dificil` ainda esticava (dois bots quase perfeitos: 18 pontos em 10
minutos); quem destravou ele foram as jogadas que ACABAM o ponto — bloqueio,
largada e SUPER. E a quadra reinicia sozinha quando alguém chega a 15
(`Arena.recomecarSeAcabou`), que é o que impede uma quadra de virar cenário
depois do primeiro set.

Se for mexer nisso de novo: o sintoma "placar parado" tem três causas
diferentes e elas se parecem no relatório. Instrumente `match.estadoAtual` ao
longo do tempo antes de supor. `rallies: 0` com toques acontecendo é rally
eterno; `rallies: 0` sem toque nenhum é partida que nunca saiu de `parada`.

## `Matrix4.lookAt` é convenção de CÂMERA, e mordeu

`Matrix4.lookAt(olho, alvo, cima)` coloca o **+Z apontando do alvo pro olho** —
pra trás do que se olha. É certo pra câmera e errado pra corpo. O `Motor`
chamava `lookAt(origem, frente, ...)`, então o +Z do atleta apontava pro lado
oposto ao que ele encarava.

Nada quebra visivelmente: a cápsula é simétrica. O que quebra é **tudo que mora
no +Z do corpo**, e moram duas coisas:

- O marcador branco de frente, cujo único trabalho é dizer pra onde o atleta
  está virado. Virou marcador de costas.
- A **âncora do saque**, que segura a bola. O sacador segurava a bola atrás do
  próprio corpo, meio metro atrás da linha de fundo em vez de meio metro à
  frente dela — e era dali que o solver do saque partia.

Invertidos os dois argumentos, o +Z vira a frente de verdade. E aí aparece o
segundo efeito: com a bola de fato à frente, ela some atrás do tronco na linha
de visão da câmera. A âncora saiu do eixo (`-0.42, altura, 0.42`), que também é
como se segura uma bola pra sacar.

Pra conferir isto não olhe a tela: leia `objeto.getWorldDirection()` e compare
com a direção do movimento. A cápsula parece igual dos dois lados.

## Encarar a bola presa é perseguir o próprio braço

O `Human` encarava a bola sempre que ela estava do lado dele — inclusive quando
ela estava **na mão dele**. A bola presa fica na âncora, a âncora é filha do
corpo, o corpo gira pra encarar a bola, a âncora gira junto: o sacador rodava em
torno de si mesmo o saque inteiro, e a direção do corpo nunca assentava.

Com o +Z invertido o laço oscilava; com ele certo, assentaria em qualquer
direção — inclusive de costas pra rede. Os dois casos são errados pelo mesmo
motivo. `ball.presa` sai da conta: bola na própria mão não é alvo.

## Ida e volta pra espaço local não devolve o mesmo número

`Court.desviarDaRede` empurra quem anda pra fora da rede. A primeira versão
convertia pra local, empurrava (ou não) e convertia de volta — sempre. Numa
quadra transladada em 26 m, a volta `x + 26 - 26` **não devolve x**: com x na
casa dos milésimos, 26 come os bits de baixo.

Isso seria ruído inofensivo se alguém não comparasse por igualdade exata. O
`Motor` compara: `if (_limitado.x !== this.posicao.x) velocidade.x = 0` é como
ele sabe que bateu numa parede. Com o erro da volta, ele achava que batia na
parede **todo quadro** — quem andava pelo eixo X fazia dois metros e parava.

A regra que fica: função de limite que não mexeu em nada devolve o vetor
**intocado**, sem passar por transformação nenhuma. Vale pra qualquer `LimitarArea`
que venha depois.

## O chão é do mundo, não da quadra

`construirQuadra` desenhava a laje de areia junto com as linhas. Com uma quadra
estava certo; com três virou **três lajes de 400 m coplanares**, empilhadas no
mesmo y. A contagem de desenhos não acusa — são três meshes como sempre — mas a
GPU pinta a tela inteira de areia três vezes por quadro, com textura e normal
map, e guarda três cópias das texturas.

O sintoma é medível só em `renderer.info.memory.textures` (13 caiu pra 9) e em
triângulos. Se for acrescentar cenário, pergunte antes de que ele é: do mundo ou
da quadra.

## A câmera gira fora da quadra, e só lá

Dentro da quadra ela é presa à quadra de propósito: a leitura do campo — onde
está a rede, onde está a linha de fundo — se perde se o mundo girar a cada bola
lateral. Fora não há campo pra ler, há um lugar pra olhar, e travar o ângulo só
esconde metade dele.

Isso **não** reintroduz a realimentação que a câmera presa ao corpo tinha. O
perigo lá era: corpo gira → câmera gira → movimento é relativo à câmera → o
corpo gira mais. Aqui o ângulo é **input do jogador**, não consequência da
rotação do corpo — e o corpo é que segue a câmera. Sem ciclo.

**O pointer lock vale fora da quadra, e só lá.** Foi a divisão que o `Input`
não tinha: dentro da quadra a mira é um ponto no CHÃO, resolvido pela posição
**absoluta** do cursor, e capturar ali só atrapalharia. Fora não há mira, a
câmera gira pelo movimento **relativo**, e sem captura o cursor para de andar na
borda da tela — o giro morre no meio. Por isso `pointerX/Y` e `arrasteX/Y`
convivem: são duas perguntas, não duas versões da mesma.

Com o cursor travado, `clientX/Y` **congelam** e só `movementX/Y` reporta. Sair
cedo do `mousemove` nesse caso também preserva `pointerX/Y` onde o cursor
estava, que é pra onde ele reaparece ao destravar — e é de lá que a mira parte
ao entrar numa quadra.

A captura falha o tempo todo, e falhar é normal: o navegador só concede depois
de um gesto do usuário, recusa por ~1 s depois de um `Esc`, e o `Esc` a desfaz
sem avisar a página. Então **tem que funcionar sem ela**: com o cursor solto, o
arrasto com botão segurado ainda gira. Exigir botão nesse caso não é teimosia —
sem captura o cursor tem uma posição que importa, e uma câmera que girasse com
o cursor solto giraria também quando a mão só atravessa a tela.

Outros dois cuidados:

- `wheel` chega em unidades diferentes por navegador (`deltaMode` 0 = pixels,
  1 = linhas, 2 = páginas). Sem converter, o mesmo gesto zooma 16× menos no
  Firefox. E contar `Math.sign` por evento trata igual o clique seco de um mouse
  e o deslize contínuo de um trackpad — o trackpad dispara dezenas de eventos por
  segundo e atravessaria a faixa inteira num gesto.

**Órbita não se suaviza como câmera de perseguição.** Esta foi a que custou: a
de passeio nasceu reusando o `update` das outras, que amacia posição e rotação
**em separado**. Numa câmera que persegue um atleta isso é certo — o alvo
escorregar um pouco do centro é o que dá peso a ela. Numa órbita é defeito: a
posição era calculada em volta da posição **crua** do alvo enquanto a câmera
olhava pro foco **suavizado** (dois pontos diferentes), e a rotação ainda
chegava atrasada em relação à posição. Girando rápido, a câmera já tinha dado a
volta e a mira ainda vinha vindo — o personagem escorregava pro canto e voltava
sozinho.

O conserto é um ponto só: o foco amacia o ANDAR, a órbita é montada em volta
desse mesmo ponto, e o `lookAt` é **exato**. Medido: girando rápido, o desvio do
personagem em relação ao centro da tela é **zero**; andando a 6,5 m/s é 0,025 em
NDC (uns 16 px), que é o atraso de seguir — velocidade dividida pela constante.

Pra medir isto, projete o alvo com `.project(camera)` e veja o quanto ele sai de
(0,0). A olho, "escorregou e voltou" some no meio do movimento.

A constante de suavização também é outra, e pelo mesmo motivo: nas câmeras de
jogo ela amacia o movimento de OUTRA coisa, e 7 é o que impede o tranco. Esta
amacia só o andar do personagem, e ali 7 viraria meio metro de atraso.

## A câmera de quem assiste não é a de quem joga

Apontar a câmera pra bola de verdade inclina ela pro céu toda vez que a bola
sobe, e a quadra escorrega pro pé da tela. Quem assiste segue a bola **de lado**
(um quarto do deslocamento) e mira sempre na rede, na altura de um jogador.

A altura e a distância também mudam, e por conta, não por gosto: da posição de
jogo (10,5 m / 13 m) a linha de fundo mais perto cai a 79° abaixo do horizonte e
a mais longe a 30° — 49° de campo pra uma lente de 45°. Quem joga está no fundo,
então não sente falta; quem assiste quer as duas metades. A 13 m / 11 m a conta
dá 50° e 26°: cabe.

## No harness não há antialiasing — não conserte o que é do SwiftShader

Os screenshots do Playwright rodam com `--use-gl=swiftshader`, e `gpu.ts`
desliga o antialiasing quando detecta renderização por software. Medido:
`gl.getParameter(gl.SAMPLES)` devolve **0** ali, e `antialias: true` numa GPU de
verdade.

Consequência prática: com a câmera de passeio num ângulo rasante, as linhas da
quadra aparecem **tracejadas** nos screenshots. Parece z-fighting entre a fita
da linha e a laje de areia, e leva direto a mexer em `polygonOffset`, na altura
da linha ou em `camera.near`. Não é: é uma fita de 6 cm ocupando meio pixel a
40 m, sem amostra nenhuma pra resolver.

Antes de consertar artefato visual visto em screenshot, leia `SAMPLES` e o
`UNMASKED_RENDERER_WEBGL`.

## O toque tem qualidade, e o primeiro quadro é o pior

A dificuldade do jogo vem daqui, e a ideia é do Volleyball Unbound: lá o miolo é
acertar o **tempo** do contato, e bola alta ou rápida é mais difícil de acertar.
Aqui o tempo vira **geometria** — o quanto o contato foi centrado, e o quanto a
bola vinha rápido — que é o que este jogo já sabe medir. Mesma função e mesmos
números pro humano e pra IA (`Hitter.qualidadeDoContato`).

A armadilha está em `alcanca`. Ela responde "dá pra tocar", e o **primeiro
quadro em que ela diz sim é o pior de todos**: a bola acabou de entrar no
cilindro de 1,3 m, na ponta do braço. Quem bate ali bate mal, sempre.

Isso queimou as duas pontas de uma vez:

- A IA batia no primeiro quadro. Medido: **metade dos toques queimava**, e o
  motivo campeão de ponto virou "quatro toques" — porque bola queimada fica em
  casa e consome os toques do lado.
- O humano tem o buffer de toque, que existe pra não perder um clique
  adiantado. Um buffer que dispara no pior quadro da janela não está perdoando
  nada: está escolhendo o pior momento por você.

Os dois esperam a bola chegar (`Athlete.esperarPelaBola`), e no ar ninguém
espera — quem pulou pra cortar bate no alto e na frente do corpo.

**Meça a janela antes de escolher o tamanho da zona limpa.** A bola fica ao
alcance por **0,18 s no total**. Com a zona limpa em 45% do raio sobravam 0,05 s
— três quadros — e 14% das bolas não tinham quadro limpo nenhum. Isso não é
habilidade, é sorteio. Em 0,7 a parte limpa vai a 0,07 s e o "sem janela nenhuma"
cai pra 4%; com o buffer esperando, o jogador clica na janela inteira e o toque
sai no momento bom.

Onde a ladeira de dificuldade parou, medido em 20 min de bots:

  fácil    95 pontos, rally 9,3 s, 11% queimados
  normal   97 pontos, rally 9,4 s, 5,6% queimados
  difícil  92 pontos, rally 10,2 s, 2,3% queimados

O `defesa` da IA desconta a dificuldade da bola que chega, e o teto é baixo de
propósito: em 0,6 a cortada de 24 m/s custava só 0,22 de qualidade, dois bots
difíceis defendiam tudo e o rally médio voltou pra 58 s com nove pontos em dez
minutos — a quadra congelada de novo, por outro caminho.

## A barra de força é um QTE, e o solver precisou ser consertado pra ela valer

A barra era um **acumulador que saturava**: enchia em 0,6 s e parava. Segurar
mais não mudava uma linha, e a queixa ("sinto que ela não muda nada") estava
certa. Agora ela varre até `cargaMaxima`, tem uma zona perto do topo, e passar
dela custa força e mira. No teto o golpe **sai sozinho** — sem isso, segurar
para sempre viraria estratégia e o castigo de ter passado nunca chegaria.

A leitura é pura e tem teste (`players/carga.ts`): a zona é a única coisa no
jogo que o jogador controla com o tempo do dedo, e se ela escorregar meio quadro
ninguém percebe olhando.

**O solver da cortada quebrava a promessa da zona.** `resolverCortada` subia o
tempo de voo em passos fixos de 0,07 s e parava no primeiro que passava da fita
— e esse múltiplo pode cair bem acima do mínimo. Medido: carga cheia saía a
**18,8 m/s** e carga 0,7 saía a **19,9**. Carga maior chegando mais devagar, numa
barra que promete "aqui é o ponto mais forte". Com bissecção depois do passo
fixo, a força voltou a ser monótona (16,6 de pé, 20,1 no ar, teto em ambos).

Isso também deixou os ataques da IA mais rasos, e a ladeira melhorou junto:
`difícil` foi de 14 pra 20 pontos em 10 min, com o rally médio caindo de 36 s
pra 27.

**Ao medir um golpe, faça só a BOLA avançar.** `g.update(dt)` também move os
atletas, e o bot devolve o ataque antes de ele cair: a primeira medição deu
desvio de 8,5 m em todos os casos porque estava medindo onde a devolução caiu,
não o ataque. `a.ball.update(dt)` num laço mede o que se quis medir. É a mesma
armadilha do espião que capturava qualquer `ball.bater`, de outra roupa.

**Screenshot de barra que anda sai errado.** O laço de render continua rodando
entre o `evaluate` que confirma o estado e o `screenshot` que o fotografa — e
com uma barra que varre em 0,75 s, 150 ms já mudam o que está na tela. Confie na
asserção do DOM pra provar o estado; a foto serve pra ver o desenho, não pra
provar o valor.

**E a `cortada` só é cortada se o ATLETA estiver no alto.** Pôr a bola a 2,6 m
com o atleta no chão mede um ataque de pé com nome errado — a altura do contato
vem do pulo. Com `motor.posicao.y = 0.85` a faixa de velocidade aparece.

## Jogada nova não ganha botão: ela sai do que o corpo já está fazendo

Bloqueio, largada, saque viagem e SUPER entraram sem tecla nenhuma. O teclado já
tem o que um dedo alcança, e o celular menos ainda:

- **bloqueio** é estar no ar, na rede, na frente da bola. Quem lê é a `Arena`,
  todo quadro e ANTES de a bola andar (`lerBloqueio`, pura): depois, a 24 m/s, ela
  já estaria do outro lado;
- **largada** é LEVANTAR no ar, perto da rede;
- **viagem** é soltar o saque com os pés acima de `VIAGEM.alturaMinima`;
- **SUPER** é a próxima cortada solta DENTRO da zona com o medidor cheio. Soltou
  fora da zona, foi uma cortada comum e o medidor continua cheio.

Cada uma responde a outra, e é isso que faz a rede ter jogo: o bloqueio pega a
cortada, a largada é lenta demais pra ele (`BLOQUEIO.velocidadeMinima`), e o
peixinho busca a largada. Mexer num número desses mexe nas três.

Três cuidados:

- **O bloqueio zera os toques dos dois lados.** Ele não conta como toque de
  ninguém: a bola que volta, ou que espirra pra trás, tem três toques de novo.
- **`Hitter.soltar` anota tudo ANTES do `ball.bater`.** Quem escuta o toque
  (partida, som, tremor, HUD) roda dentro dele, e lê a ação dali. Anotado depois,
  todos liam a jogada anterior.
- **A pose sai da ação de verdade.** O `Acao` do `Hitter` é a chave do clipe, e uma
  ação nova sem clipe não compila.

## O peso do golpe roda no RELÓGIO, e fica fora do online

`core/impacto.ts` congela o mundo por até 8 centésimos no contato (14 na SUPER),
sacode a câmera e fecha a lente num soco. Em tempo de jogo, a congelada congelaria a si mesma. No
visitante e no anfitrião ela não mexe no tempo: o mundo é dos dois, e congelar um
lado desencontra o outro. O tremor e o som continuam.

- O tremor é o QUADRADO do trauma. Numa reta todo ataque treme um pouco, e tremor
  que está sempre lá deixa de dizer "este foi forte".
- Ele é aplicado só em volta do DESENHO (`Impacto` devolve, o `Game` soma e
  desfaz). Somado à câmera de verdade, a mira — um raio do cursor até o chão —
  tremeria junto.
- Quem pede menos movimento no sistema nasce com o tremor desligado, e a câmera do
  menu e as viagens de câmera viram corte (`poucoMovimento`, `ui/dom.ts`).
- Tudo que só aparece no lance (poeira, risco, anel, chama) tem que existir no
  `aquecerShaders`. O padrão é `prepararAquecimento()`: cada um põe UMA instância
  embaixo da areia e o jogo limpa depois.

## `preverPouso` diz ONDE a bola cai, não se aquilo é dentro

A IA salvava tudo. Corria atrás de bola que ia morrer um metro depois da linha
de fundo, devolvia, e dava de presente um ponto que já era dela — porque
ninguém nunca perguntou se a queda prevista estava **dentro das linhas**.

O conserto tem duas partes, e a segunda é a que não é óbvia:

- `Court.distanciaParaFora` responde em METROS, e não sim/não. Quem julga
  precisa saber por quanto, porque a margem de erro de quem julga é uma
  distância. O julgamento usa a queda prevista **mais o mesmo `erroDeLeitura`**
  que a IA já usa pra correr — julgar pela previsão exata daria um juiz de linha
  perfeito, que é pior que um que salva tudo.
- **A decisão precisava de outro gatilho.** `decidirAJogada` disparava quando a
  contagem de toques do lado mudava — e essa contagem vale 0 durante a posse
  inteira do adversário E no começo da minha. A jogada era resolvida com a bola
  ainda do outro lado, onde a queda prevista aponta pra quadra ADVERSÁRIA: a
  resposta era sempre "está dentro", e `julgouFora` ficava em **zero** em dez
  minutos de jogo. O gatilho certo é o toque (`Ball.toques`, um contador que só
  cresce), que é o instante em que a bola passa a ser legível.

Medido depois: mirando 1,12 do meio-campo (0,82 m fora) o bot julga e não toca;
mirando dentro, joga normal. Em jogo de bots o julgamento é raro (3 a 7 vezes em
dez minutos) porque bot mira dentro — quem faz a bola sair é o humano, e é pra
ele que a regra existe.

## A mira do jogador estava grampeada dentro da quadra

`Court.limitarMira` prende o alvo DENTRO das linhas com um recuo, e o `Human`
usava ela com 40 cm. O efeito era o oposto de dificuldade: mirar na linha não
era arriscado, era **impossível**. Nenhuma bola saía por escolha — só por erro
aleatório, e partindo de 40 cm dentro. Sem risco na mira, atacar no canto custa
o mesmo que atacar no meio, e o jogo inteiro fica morno.

`limitarMiraDoJogador` alcança a zona livre inteira (recuo negativo). A que
prende dentro continua existindo e continua certa **pra IA**: um bot que mira em
cima da linha erra pra fora metade das vezes e vira um adversário burro.

E um detalhe que parece pedante e não é: com tempo perfeito e contato perfeito,
o erro somava **zero** e a bola caía no centímetro mirado. Mirar na linha virava
tiro certo. `ATAQUE.espalhamentoDaBatida` (35 cm) é o piso que nenhuma batida
escapa — pequeno demais pra atrapalhar quem mira no meio, grande o bastante pra
que a linha seja cara-ou-coroa.

O além-da-linha fica no alto da tela, no meio. É por isso que o placar mora no
canto: nada do HUD tapa o tiro mais arriscado que existe.

## O HUD é reescrito a cada quadro: forçar estado nele não sobrevive à foto

O laço chama `hud.carga(...)` e companhia **todo quadro**, com o estado real do
jogador. Acender uma barra num `page.evaluate` e fotografar
no `evaluate` seguinte devolve retângulo zero: entre os dois, o rAF rodou e
escondeu a barra de novo. Dá na mesma armadilha da bola — o laço não para entre
uma chamada e outra.

Dois jeitos que funcionam:

- **Medir no MESMO `evaluate`** que acende. A geometria sai certa e é síncrona.
- **Fotografar com o jogo acendendo**: `page.mouse.down()` e esperar. Aí quem
  mantém a barra viva é o próprio laço, que é o que se queria testar.

## O jogo engolia o teclado do menu inteiro

`Input.onKeyDown` fazia `preventDefault` em `Space`, setas e `Tab` **em qualquer
estado**. O custo não aparecia enquanto as opções eram um `<select>` (que também
abre no clique), mas era real: nunca deu pra navegar o menu sem mouse, e na
pausa não havia como chegar em "CONTINUAR".

A regra agora tem duas metades, e as duas são necessárias:

1. **Foco num controle → a tecla é do controle.** `focoEmControle()` em
   `Input.ts`, mesmo critério do `onMouseDown` ("só conta clique no canvas").
2. **Fechou a última tela → solta o foco.** `Screens.sincronizarVeu` dá `blur()`
   no que estiver focado. Sem isto a primeira metade quebraria o jogo: o botão
   JOGAR continua focado depois do clique, e todo `Space` de salto viraria um
   clique nele.

O `Tab` é o único que depende do estado (`input.menuAberto`, escrito uma vez por
quadro pelo `Game`): do navegador com tela aberta, do jogo em quadra.

## Centralizar corta o topo, e `margin: auto` não

`place-content: center` num container com `overflow` centra pelo container: se o
conteúdo é mais alto que a tela, ele transborda **pros dois lados** e a rolagem
só alcança o de baixo. O topo do cartão fica inalcançável.

`display: flex` no `.tela` + `margin: auto` no `.cartao` centra enquanto cabe e
encosta no topo quando não cabe. A medida que prova: o topo do cartão dá 32px
(a padding) em 1280×720, 1280×560 e 430×860 — nunca negativo.

E o cartão do menu tem `max-height: 100%` com `grid-template-rows: auto
minmax(0, 1fr) auto auto`: quem encolhe é o miolo (COMO JOGAR, que rola por
dentro), nunca o botão JOGAR. Sem isso, numa janela de 1366×768 — metade dos
notebooks — a ação principal do jogo cai abaixo da dobra. O `minmax(0, 1fr)` é
obrigatório: um item de grid não encolhe abaixo do próprio conteúdo sem
`min-height: 0`, e aí o `1fr` não serve pra nada.

A interface nova não tem mais cartão, e a regra continua valendo em dois
lugares: o fim de jogo centra com `align-content: safe center` (centro puro
transbordaria pros dois lados e a faixa do resultado sumiria pro alto), e a
linha do mosaico do menu é `minmax(auto, 1fr)` — ali o piso tem que ser o
conteúdo, e não zero, senão o mosaico, que tem altura mínima, passa por cima do
rodapé em vez de a tela rolar.

## A câmera de jogo tem DOIS enquadramentos, e não um zoom

A roda mexia num multiplicador que escalava altura e distância **juntas**, de
propósito: assim o ângulo não mudava. Isso mantinha a conta da fita válida em
todo o alcance, e mantinha também a única coisa que a câmera sabia fazer.

Agora `CAMERA.jogoPerto` e `CAMERA.jogoLonge` são dois enquadramentos inteiros e
a roda interpola entre eles (`CameraRig.enquadramento`, 0 a 1) — altura,
distância, quanto o foco puxa pra bola e quanto ela acompanha de lado. O ângulo
muda junto, que é o que separa uma câmera de ombro de uma tática: a de ombro não
é a tática de perto, é outra coisa.

Medido em 1280×720, o jogador na linha de fundo, com `camera.project`:

| | corpo do atleta | campo adversário |
|---|---|---|
| ombro (3,8 m / 6,5 m) | 27% da altura do quadro | 78 px |
| tática (10,5 m / 13 m) | 12% | 101 px |

O número que importa é o segundo: a mira é um ponto no chão resolvido por
raycast do cursor, então a altura em pixels do campo adversário **é** a
resolução da mira. O ombro custa um quarto dela — não é de graça, e não é
proibitivo.

Ao medir isto: o `home` fica em **z negativo** no espaço local da quadra. Projetar
`(0, 0, -8)` achando que é a linha de fundo adversária devolve a sua própria, e o
resultado parece dizer que o campo de lá está *abaixo* da rede na tela. O sinal
sai de `sinalDe(side)`.

## O tempo do jogo e o tempo do relógio se separam num lugar só

`Game.update` calcula `dtJogo = dt * tempo.passo(dt, ...)` e passa `dtJogo` pra
tudo que é mundo: arenas, banhista, `rig.update`. O que continua no relógio é o
que é leitura do jogador — o aviso do ponto (`hud.update`, lá no laço) e a
própria barra do poder, que senão demoraria a recarregar dentro da sua própria
câmera lenta.

`Tempo` gasta em segundos de **relógio**, e isso é a decisão inteira: em tempo
de jogo, 2,5 segundos a 35% seriam sete segundos vividos — três vezes o que a
barra promete, e ninguém descobre isso olhando. Tem teste justamente por isso.

Duas armadilhas que o teste protege e a tela não mostra:

- **O mínimo vale pra LIGAR, não pra manter.** Os dois no mesmo teste fazem o
  poder desligar sozinho a um quinto da barra, no meio de um toque.
- **Esvaziou, só volta depois de soltar.** Sem essa trava, segurar o botão
  depois do fim faz a barra recarregar, cruzar o mínimo e religar sozinha por
  meio segundo, em ciclos.

**Poder de percurso não mora em tecla de letra.** O poder nasceu no `F` e durou
um teste de jogo: ele se segura enquanto se corre atrás da bola, e chegar no `F`
pede tirar o indicador do `D`, que é o passo que o poder existe pra dar. Foi pro
`Shift`. O modificador que força o ataque com carga baixa, que morava lá, foi pro
`F` — esse é de **instante**, segurado junto com o clique no momento do contato,
com o atleta já posicionado, e ali a troca não custa nada. A pergunta que separa
os dois não é "qual tecla sobrou", é **se a mão precisa continuar andando**.

## O que se lê no meio do lance mora no lance

O HUD antigo tinha três barras no alto, o placar no meio e uma parede de teclas no
rodapé. O veredito foi "horrível", e o defeito não era a cor: a barra TOQUE
valia por 0,18 s, menos que o tempo de um olho ir até ela e voltar. Quem joga olha
pra BOLA. Então:

- QUANDO bater é um anel em volta da bola (`core/contato.ts`, `Markers`): abre
  antes de ela chegar no braço, fecha com ela, e dourado é a hora. É o número que
  o `Hitter` usa no toque de verdade.
- A força e a câmera lenta são dois arcos em volta do atleta
  (`Game.posicionarHud`, depois da câmera e da lente, antes do desenho).
- Como saiu o toque é UMA palavra do lado de quem tocou. Eram duas etiquetas, e
  as duas chegavam juntas no golpe que mais importa.
- Nos cantos só fica o que se consulta entre um ponto e outro. A lista de teclas
  nasce fechada (`H`): quem ensina é a dica na hora do lance e o COMO JOGAR.

Uma cor, um sentido, no jogo inteiro: dourado é AGORA, ciano é o tempo lento, rosa
é a SUPER. Não reuse nenhuma delas de enfeite.

E ele flutua sobre areia clara, mar, torcida e ginásio escuro: ou tem cartão
branco embaixo, ou tem contorno de tinta cheia (`--contorno`). Sombra borrada e
vidro translúcido só leem no fundo pra que foram ajustados.

## O mergulho é uma troca, e metade dele é o custo

`C` joga o corpo. O que se ganha está no `Hitter` (`estendido`): +1,1 m de
alcance horizontal, +45 cm pra baixo, e um bônus de `defesa`. O que se paga está
no `Motor`: no voo o teclado não manda, e depois vêm 0,85 s caído sem correr nem
pular.

As duas metades são a mesma decisão. Um mergulho corrigível no meio do voo é só
uma corrida mais rápida; um mergulho sem tempo de levantar é uma corrida mais
rápida que também alcança mais. Qualquer vazamento no custo transforma o gesto
de último recurso no jeito normal de andar — e nada na tela denuncia isso, por
isso tem teste.

Três decisões que parecem detalhe e não são:

- **O arranco SUBSTITUI a velocidade, não soma.** Somando, quem já corria a toda
  mergulharia mais longe, e o alcance do gesto viraria função da corrida
  anterior em vez de um número que dá pra aprender.
- **A zona limpa do contato continua medindo pelo alcance BASE.** Se ela
  crescesse junto com o alcance estendido, deitar deixaria o toque perto do corpo
  *mais limpo* do que ficar em pé. O que o mergulho estica é só o denominador: o
  metro a mais é todo na faixa cara.
- **Deitado amortece velocidade (`defesaExtra`).** Sem isso o mergulho seria
  inútil contra o que existe pra salvar: numa cortada a 22 m/s o custo de
  velocidade sozinho já derruba a qualidade, e somado ao estica de uma bola na
  ponta do alcance *todo* mergulho queimaria.

**O voo tem gravidade própria** (`MERGULHO.gravidade`, 45% da do pulo). Com a
gravidade do pulo, 0,42 s de voo pediriam subir 40 cm e o peixinho sairia
parecendo um pulinho; com ela baixa, o mesmo tempo cabe em 19 cm. Tempo de voo e
altura são a mesma conta — não dá pra pedir um longo e raso sem mexer no `g`.

**E o voo é a janela que a câmera lenta estica.** 0,42 s é tempo de ver que deu
certo, não de escolher o lado; a 35% viram mais de um segundo vivido, e aí a
decisão existe. Os dois foram desenhados juntos, e é por isso que o tempo de voo
tem teste: se ele encolher, o poder para de servir pro que foi feito.

**O pivô do corpo está nos pés**, então o tombo (`aplicarRotacao`) varre a cabeça
pra frente e pra baixo e a 1,35 rad o corpo fica deitado rente ao chão — a pose
sai de graça, sem osso nenhum. O tombo multiplica *à direita* do olhar, pra girar
em torno do X do próprio corpo: à esquerda, o peixinho tombaria sempre pro mesmo
lado do mundo.

**Ao testar isto no navegador:** mergulhar durante o saque é proibido de
propósito (`!this.sacando`). Um teste que entra no jogo e aperta `C` sem sacar
antes mede o guarda, não o mergulho, e o sintoma é `mergulhando` nunca virar
`true` — sem erro nenhum no console.

**A IA mergulha também**, pelo mesmo `motor.mergulhar`, quando a queda prevista cai
fora do alcance e dentro do estendido (`AI.mergulho`). E no voo o toque ESPERA: só
sai com o contato em `MERGULHO.qualidadeParaBater`, ou com a bola a `ultimaChance`
da areia. No primeiro quadro do alcance esticado todo contato queima, e o
peixinho salvava a bola só pra estragar a jogada.

## O cenário GINASIO é uma PELE, e essa palavra é o desenho inteiro

(No código e nos ajustes salvos ele ainda se chama `quadra`.)

`Arena.usarModelo` esconde o `desenhoDaQuadra` e põe um clone do modelo no lugar.
Os **colisores não são tocados** — eles saem de `construirQuadra` uma vez, no
construtor, e continuam sendo os mesmos objetos nos dois cenários (medido:
`JSON.stringify(colisores)` idêntico antes e depois da troca). Se algum dia essa
linha se romper, o jogo não quebra: ele passa a *mentir*, e é muito pior.

Três coisas que o encaixe (`encaixarQuadra.ts`) resolve, e que custaram um
sintoma cada:

- **Duas escalas, não uma.** XZ por `8/9` (o modelo é indoor 9 × 18, o campo é
  praia 8 × 16, e os dois são 1:2, então as linhas caem em cima das certas). Y
  por `netHeight / topoDaRede`, porque a fita do modelo está a 2,10 e o colisor
  a 2,24 — com escala única ela cairia pra 1,87, e a bola passaria por cima do
  desenho pra bater no nada.
- **Recentrar.** O modelo nasce a 136 m da origem no X. Sem isso ele sai do
  tamanho certo e no lugar errado — e "no lugar errado" a 136 m é fácil de ler
  como "o modelo não carregou".
- **`POUSO_NA_AREIA`.** Vive em `chao.ts` porque as linhas desenhadas e a pele de
  modelo têm que pousar no MESMO milímetro. Na primeira tentativa o piso foi pro
  `y = 0` exato e sumiu inteiro: a areia ganhou a briga de z e a quadra apareceu
  sem chão, só rede, postes e bancos.

## Quem desenha no chão disputa a mesma altura, e a ordem mora em `chao.ts`

Quatro coisas são praticamente coplanares: a areia do mundo, as linhas
desenhadas por código, a pele de modelo e os marcadores de queda e de mira. O
z-buffer não tem precisão pra decidir entre elas, e quem ganha muda com a
câmera, com o enquadramento e com a distância.

Isso já custou **dois** sintomas, e os dois pareciam "não carregou":

1. O piso do modelo brigou com a areia e sumiu — a quadra apareceu só com rede,
   postes e bancos.
2. Resolvido o primeiro com `polygonOffset`, os **marcadores** passaram a brigar
   com o piso do modelo e sumiram. Os anéis estão a 2 cm e a placa do modelo
   ocupa de 0,1 a 2,1 cm: eles caem *dentro* da espessura dela, e o empurrão que
   eu tinha escolhido só pra pele terminou de decidir a briga do lado errado.

A lição é que **um `polygonOffset` escolhido sozinho não existe** — ele é uma
posição numa ordem, e a ordem precisa de um lugar. `chao.ts` diz qual é
(marcadores > pele > linhas e areia), e os três módulos importam de lá. Marcador
é decalque: se ele perde, o jogo fica injogável na hora, então vem antes de
qualquer decoração.

**E o z-fighting voltou pela distância.** Com o piso a 1 mm, a laje azul aparecia
de perto e sumia de longe — não é posição, é a precisão do z-buffer, que cai com
a distância. Subir a geometria resolveria a briga e criaria outra (o chão da
física é `y = 0`, então levantar o desenho afunda a bola nele ao quicar).
`polygonOffset` nos materiais do modelo empurra tudo na direção da câmera só no
teste de profundidade, sem mover um milímetro, e a ordem interna do modelo não
muda porque o empurrão é o mesmo pra todas as peças.

**O encaixe tem teste, e o carregador não pode ter.** `buildQuadraModelo.ts`
importa o `.glb` por `?url`, que o Vite resolve e o Node não — um `import` desses
no topo fecha a porta do teste pro arquivo inteiro (`ERR_UNKNOWN_FILE_EXTENSION`).
Por isso a geometria pura mora em `encaixarQuadra.ts`, sem asset nenhum, e é ela
que os quatro testes cobrem.

**O `.glb` mora em `src/assets/`, não em `public/`.** Em `public/` o arquivo não
passa pelo pipeline do Vite — e o build de arquivo único depende exatamente disso
pra embutir o modelo em base64. Precisou de `assetsInclude: ['**/*.glb']` no
`vite.config.ts` (o Vite não reconhece `.glb` sozinho) e de uma declaração de
módulo pro TypeScript aceitar `import ... from '*.glb?url'`.

**Bug de borda que apareceu junto:** `scripts/build-single.mjs` escrevia em
`dist/` sem criar o diretório. Num clone novo, rodar `build:single` antes de
`build` morria num ENOENT no fim de tudo, depois do build inteiro. Um `mkdir`.

**Do modelo sai só o que COMPETE com o jogo.** `ENFEITES_FORA` tem um nome: a
bola de enfeite. Duas bolas em campo, uma parada na areia, não é decoração — é o
jogador procurando qual das duas está em jogo. Os cones, os bancos e a laje
ficam, porque não disputam leitura com nada.

**O que fica pendente**, e é decisão de arte: os bancos ficam dentro da zona livre
e os atletas atravessam eles, e as linhas de ataque do indoor aparecem (o vôlei
de praia não as tem).

## A câmera de jogo é presa à QUADRA, não ao atleta

Isto custou duas tentativas erradas, e as duas erraram a mesma coisa: eu tratei
"a quadra centrada na tela" como um NÚMERO a acertar no instante do saque, e o
pedido era a quadra **parada**.

A câmera seguia o atleta em profundidade e de lado (`lateral`), e a mira ainda
puxava para a bola (`foco`). Com isso "centrada" só valia no saque — o único
momento em que o atleta está no meio da linha de fundo. Um passo para o lado e o
campo inteiro deslizava junto.

Agora a posição é court-local `(0, altura, (halfLength + distancia) · sinal)` e a
mira é um ponto fixo do CHÃO. `lateral` e `foco` não existem mais: os dois só
serviam para perseguir, e perseguir era o defeito. `minDepthMargin` foi junto —
ele existia só para impedir que a câmera perseguidora entrasse na quadra.

**A mira é uma PROFUNDIDADE, não uma altura.** Mirando na linha da rede a quadra
caía a 75% do quadro, e para trazê-la ao meio uma "altura de mira" teria que
ficar negativa — a câmera olhando para um ponto abaixo do chão. O número existe e
não quer dizer nada. Medida do chão e em metros, ela diz o que faz: a câmera olha
para um ponto a tantos metros da rede, do seu lado; aproximá-lo da câmera a
inclina para baixo e a quadra sobe no quadro.

Duas propriedades que essa mudança comprou, e valem mais que o enquadramento:

- **A medida virou estável.** 49,9% no ombro e 49,8% na tática, e *idêntico* com
  o atleta deslocado 3 m para o lado e 5 m para a frente. Antes toda medição
  dependia de onde o atleta estava, e era por isso que os números não paravam de
  pé.
- **A mira do jogador virou aprendível.** O alvo é um ponto do chão resolvido por
  raycast do cursor. Com a câmera parada, o mesmo pixel é sempre o mesmo metro de
  quadra; com ela andando, o jogador reaprendia a mira a cada passo.

**O número não muda com a largura da janela** — a lente do `PerspectiveCamera` é
vertical. Se uma medida de enquadramento variar com a largura, o erro está na
medição.

## Projetar com a matriz velha mede outro quadro

`camera.lookAt()` mexe no quaternion e **não** em `matrixWorld`. `Vector3.project`
usa `matrixWorldInverse`, que só é recalculada em `updateMatrixWorld`. Medir logo
depois de um `rig.encaixar()` — sem render entre os dois — projeta com a matriz
do quadro anterior.

Isso custou uma conclusão inteira aqui: a primeira medição disse que a tática
punha a quadra a 70% da altura, a captura de tela mostrava 40%, e eu quase fui
"consertar" na direção errada. A regra: **`cam.updateMatrixWorld(true)` antes de
qualquer `project` em teste**, ou medir depois de um quadro renderizado.

## A página é um jogo: nada aqui é texto para copiar

O `SHIFT` tinha dois donos. No jogo ele é a câmera lenta; no navegador ele
estende seleção de texto. Segurar SHIFT e clicar pintava o HUD inteiro de azul —
placar, aviso do ponto, a faixa de teclas — e a partir dali o teclado estava
dividido entre uma partida e um bloco de texto selecionado.

`user-select: none` no `html, body` resolve a classe toda, e não custa nada:
seleção numa página de jogo não serve para nada e cobra um atalho. Os controles
do menu continuam funcionando (seleção é uma coisa, interação é outra) — isso foi
conferido, porque é o risco óbvio da mudança.

## Evento de soltar não chega, e o estado fica preso

É a mesma família de defeito, duas vezes:

- **`keyup` engolido.** Basta o atalho pertencer ao navegador ou ao sistema. O
  jogo viu o keydown, nunca vê o keyup, e segue achando que o dedo está lá — com
  o SHIFT isso é câmera lenta que não desliga.
- **`mouseup` fora da janela.** Soltar sobre a barra de abas ou sobre a moldura
  do navegador não manda evento nenhum para a página, e o ataque fica carregando
  para sempre. O `blur` não cobre: soltar sobre a moldura não tira o foco.

A cura é a mesma nos dois: **todo evento carrega a verdade do momento**.
`KeyboardEvent.shiftKey/ctrlKey/altKey` e `MouseEvent.buttons` dizem o que está
pressionado *agora*, então reconciliar a cada evento faz a próxima tecla ou o
próximo movimento de mouse consertar o estado — sem precisar adivinhar qual
atalho comeu o evento.

Uma armadilha dentro da cura: os bits de `MouseEvent.buttons` **não** seguem a
numeração de `MouseEvent.button`. Primário é bit 1, secundário é 2, do meio é 4;
`button` numera 0, 2 e 1. Trocar os dois faz o botão direito "soltar" o esquerdo.

## Os dois botões do mouse têm gesto nativo, e os dois foram bloqueados

O botão esquerdo é carregar um ataque; o direito é levantar. O navegador tem um
gesto próprio para cada um, e os dois apareceram como bug:

- **`contextmenu`** no direito, que abre o menu do navegador no meio do rally.
- **`dragstart`** no esquerdo. Segurar e mover faz o navegador tratar o canvas
  como conteúdo arrastável: ele começa um drag-and-drop e desenha uma miniatura
  semitransparente da tela inteira grudada no cursor. O jogo continua rodando
  por trás dela, e o que se vê é a partida com um fantasma de si mesma por cima
  — parece corrupção de render e é só o feedback de arraste.

Os dois morrem na **janela em captura**, e não no canvas: o alvo pode ser
qualquer pedaço do HUD. O `dragstart` leva ainda `draggable="false"` no canvas e
`-webkit-user-drag: none` no CSS, porque cada motor decide de um jeito quando
canvas é arrastável.

Verificação honesta: o Chromium não inicia arraste nativo em canvas, então não deu
para ver o fantasma sumir no harness. O que dá para medir — e foi medido — é que
o `dragstart` sai cancelado em canvas, faixa de teclas e placar, e que segurar e
arrastar continua carregando o ataque normalmente.

## O `SHIFT + botão direito` do Firefox não tem como ser bloqueado

O botão direito é uma ação do jogo (levantar), e o `contextmenu` é bloqueado —
agora na **janela**, em captura, e não só no canvas: a faixa de teclas e o placar
também são alvos válidos.

Mas o Firefox trata `SHIFT + botão direito` como **escotilha do usuário** e
ignora o `preventDefault` da página de propósito. Não há API para desligar isso,
e não deveria haver. O problema aqui é que o SHIFT é a câmera lenta: a combinação
acontece sozinha no meio de um lance, sem o jogador pedir nada.

A saída não foi lutar com o navegador, foi **dar um segundo caminho**: `R`
também levanta. Nada foi removido, e a combinação que o Firefox sequestra deixou
de ser a única forma de fazer aquela jogada.

## Trocar o `map` de um material exige `needsUpdate`

O chão do mundo é um material só nos três cenários (`praia.usarPiso`): areia com
mapa, ou cor lisa no ginásio e na arena. Tirar ou pôr um mapa muda o PROGRAMA do
shader, e sem `material.needsUpdate = true` o three reaproveita o anterior: nada
quebra, nada avisa, o chão só não muda. O que muda por número (manchas, taco,
relevo) é uniforme e não pede nada.

## "Só existe esta quadra" é parar de simular, não esconder

No GINASIO e no ESTADIO sobra uma arena. `arenasVivas` é a lista que o laço percorre, e
as outras duas saem dela — não só de `visible`. Escondidas e ainda atualizando,
elas continuariam gastando quadro e **mudando placar pelas costas**: o jogador
voltaria para a areia e encontraria dois sets decididos que ele nunca viu.
Medido: 90 s de simulação, o placar da sua vira 1×15 e os outros dois ficam em
0×0.

Duas armadilhas de ordem em `aplicarCenario`:

- **Quem está na areia tem que voltar para dentro ANTES** de escolher a arena
  viva. `minhaArena` é derivada de quem tem humano; trocando de cenário com o
  jogador andando na praia, ela é `null`, nenhuma arena seria a viva e o cenário
  abriria num mundo vazio.
- **Fundo e névoa andam juntos.** A névoa que destoa do fundo recorta a borda do
  chão como adesivo. Por isso só a `Iluminacao` escreve as duas cores.

As quatro teclas de lugar (`Q`, `E`, `[`, `]`, `Tab`) morrem num `if` só. Deixar
cada uma falhar em silêncio dentro do próprio método seriam quatro jeitos
diferentes de não acontecer nada, e nenhum deles apareceria na tela.

## Cor morre no CLARO, e o culpado era o tone mapping

O padrão do `WebGLRenderer` é `NoToneMapping`: o valor linear vai direto para a
tela e o que passa de 1 é **cortado**. Com sol em 2.6 e hemisférico em 1.1, tudo
que é iluminado batia no teto e dois tons diferentes chegavam como a mesma cor —
a saturação morria exatamente onde há mais luz. É a diferença entre "claro" e
"sem cor", e era o que fazia a praia parecer papelão.

`ACESFilmicToneMapping` curva os altos em vez de cortá-los. Medido nos pixels do
framebuffer, a saturação subiu em tudo: céu 0,51 → 0,67, areia 0,57 → 0,67,
atleta 0,75 → 0,82. ACES escurece os médios, então a exposição sobe junto — **os
dois números são um ajuste só**, nunca dois.

Hoje a curva mora em dois lugares. Com GRAFICOS ALTO quem aplica é o passe final do
`Imagem`: a cena é desenhada em HDR, e o que passa de 1 (sol, refletor, chama)
transborda em volta em vez de ser cortado. No BAIXO, é cada material. Ligar e
desligar troca o programa de TODO material, e por isso só muda no menu. Se duas
superfícies têm que casar de cor, as duas precisam da mesma regra.

## Luz igual de todo lado é a definição de chapado

O sol era quase branco e a luz de céu um cinza-azulado morno e forte. Com as duas
quase da mesma cor, a face iluminada e a face na sombra saíam do mesmo tom: não
faltava luz, faltava **diferença** entre as duas.

Os números moram nas receitas de `AMBIENTES` (`luz`, `doCeu`, `forcaDaLuz`,
`preenchimento`), uma por hora do dia, e a regra é a mesma em todas: a luz é
quente, o céu que preenche é azul, e o preenchimento é a parte menor. A sombra
deixa de ser "o mesmo, mais escuro" e vira outra cor, que é de onde vem o volume.

De tarde o sol do CÉU fica em cima do mar, na frente da câmera, e a LUZ vem do
lado. Vindo de onde o sol está, o adversário inteiro ficava na sombra.

## Uma cor chapada não é céu, e o teste é a distância

A medida que denunciou tudo: a areia rente aos pés dava 172,133,74 e a vinte
metros dava 173,134,75 — **idênticas**. Não havia nenhuma pista de profundidade
no quadro inteiro. A névoa começava a 60 m, ou seja, depois de toda a área de
jogo.

Duas correções, e as duas são sobre distância:

- **Névoa perto** (`nevoaPerto`, uns 30 m), não a 60. Ela não existe para simular bruma numa praia ao
  sol; existe para o chão ter gradiente.
- **Cúpula de céu** com degradê em três paradas (horizonte, meio, zênite), no
  lugar de `scene.background` chapado. É uma cúpula e **não** um fundo de tela:
  fundo de tela não gira com a câmera, então trocar o enquadramento faria o
  horizonte deslizar com o degradê parado — e o erro apareceria justo quando se
  mexe na roda.

A cor do horizonte é **a mesma** da névoa. É nela que o chão se dissolve, e
névoa que destoa do que está atrás recorta a borda do chão como adesivo.

## Somar cor sobre areia clara dá branco

O risco da SUPER, a chama e o anel dela nasceram aditivos e saíam BRANCOS de dia: a
areia e o céu já estão perto do teto, e somar estoura os três canais juntos. De
noite ficavam lindos, que é o que atrasou descobrir. Cobrir mais do que se soma
(mistura própria, `CustomBlending`) dá a cor certa nos dois. Confira também com
GRAFICOS BAIXO: sem HDR o branco chega antes.

## A orla: cinco coisas que só apareceram na tela

A praia não tinha mar nem nada em volta, e a areia era laranja. O mar, a
vegetação e o resto moram em `buildOrla.ts`; o plano (onde fica cada peça e a
linha da água) em `orla.ts`, puro. Cada item abaixo custou uma rodada de foto.

**A areia laranja era cor contada duas vezes.** A textura era bege e o material
também — a cor que chega é o PRODUTO das duas, e bege vezes bege dá laranja. A
textura agora é quase branca e só carrega o grão; a cor mora no `COLORS.sand`.
Vale pra qualquer superfície: a cor fica num lugar só. A ondulação do vento
está só no `normalMap` (o `relevo`), e as manchas largas de tom são no shader,
em coordenada de MUNDO — numa textura que repete a cada poucos metros, mancha
de dez metros não cabe.

**A linha da água é escrita duas vezes e gerada uma.** O shader do mar precisa
dela pra desenhar a beira; o plantio, pra não pôr guarda-sol com o pé na onda.
`linhaDaAguaGlsl()` gera o GLSL da MESMA tabela (`ONDULACOES`), e o teste traduz
o GLSL de volta e compara ponto a ponto. Ajustar uma à mão e esquecer a outra
não acusa nada — o guarda-sol só aparece molhado.

**Névoa cheia apaga o mar e faz a ilha virar nuvem.** O mar começa onde a névoa
já comeu parte da cor: a faixa de água saía branca no alto da
câmera de jogo. O mar e as peças da orla usam a MESMA névoa reduzida
(`NEVOA_DA_ORLA`, 62%). Reduzida só no mar, a ilha ficava mais pálida que a água
em volta dela e lia como nuvem pousada.

**Face na sombra sai preta, de novo.** Barraca e tronco de coqueiro do lado
oposto ao sol caíam a quase zero — a mesma armadilha da arquibancada (*O preto
não era cor, era luz*), e a mesma saída: 20% da própria cor no emissivo, só
nesse material. Mexer na luz da cena lavaria os atletas.

**Marola de perto é moiré de longe.** A perturbação da normal do mar tem
período curto; a 100 m ela vira listras. Ela some com a distância à câmera
(`marolaPerto`), e o fresnel (o céu refletido) é que dá vida à água longe.

Custo: dois desenhos (peças e mar) mais as sombras das peças; o campeonato em volta
soma quatro (painéis, torcida, lâmpadas e fios), e as nuvens são pintadas no céu. Os
discos de sombra de contato são um quarto, e existem porque a sombra de
verdade só cobre ±42 m: fora dela, um coqueiro sem sombra nenhuma boia na
areia. No tempo de quadro (bancada de *Como medir o quadro*), a diferença com e
sem a orla ficou dentro do ruído. O programa do mar e o das peças são
compilados no `aquecerShaders` — a orla é posta visível só pra esse quadro, e
o sol do céu é filho da cúpula, que some junto com ela no estúdio.

## O atleta é uma pele, montada peça por peça num esqueleto próprio

`Athlete.usarModelo(corpos)` e `Athlete.vestir(visual)` (e os mesmos no
`Banhista`) trocam a cápsula por um corpo de modelo dentro da **mesma raiz** — a
raiz é o que o `Motor` posiciona e gira, e é por isso que o tombo do mergulho, o
giro do corpo e o limite de área continuam funcionando sem saber que o desenho
mudou. Os dois só guardam o que pediram e chamam `remontar`, que não faz nada se
a combinação (`chaveDoVisual`) é a mesma.

**Cada corpo tem esqueleto próprio.** `Corpos.montar` copia a base da família
(só ossos, sem malha). Dois atletas com o mesmo esqueleto fariam exatamente a
mesma pose, o tempo todo — o sintoma não parece bug de montagem, parece a IA
copiando o jogador. (Era por isso que, com um modelo só, a cópia tinha que ser
`SkeletonUtils.clone`.)

**O corpo montado é UMA malha, com um esqueleto e um material.** As peças vêm
do arquivo como uma malha por material — uma dúzia por corpo, cada uma com o
esqueleto da sua peça — e cada malha era desenhada duas vezes por quadro (a
imagem e a sombra). Na praia eram 82 malhas de pele, 28 esqueletos (28 texturas
de osso enviadas por quadro) e mais de 150 dos 167 desenhos. Juntas: 7 malhas,
7 esqueletos, 37 desenhos. Ver "Juntar as peças" abaixo — a conta do espaço
dos vértices é o que tem cuidado ali.

A cor de cada material vira **cor de vértice** (16 bits por canal, linear: em 8
bits o cabelo preto e a pele escura perdem tom). O material é UM, de todos os
corpos — um programa de shader só. Trocar a roupa é montar de novo
(`remontar`), nunca material novo. `Corpos.descartar` solta só o que é do corpo
(geometria e esqueleto); o material e as peças convertidas são do `Corpos`.

`Arena` guarda qual é a pele porque `ocupar`/`liberar` **descartam** o atleta e
criam outro: sem lembrar, entrar numa quadra devolveria uma cápsula no meio de
dois bonecos.

## O sinal do passo lateral errou, e o teste que existia não pegava

`clipeDoCorpo` é pura e tinha teste, com ângulos escritos à mão. Passava. E
mesmo assim apertar `D` tocava `Run_Left`: o contrato estava certo e quem
traduzia o `Motor` para ele é que estava invertido.

O produto vetorial em Y de dois vetores horizontais (`f.z*v.x - f.x*v.z`) dá
positivo para a **esquerda** de quem olha, não para a direita. Confere: com o
corpo virado para +Z, a direita dele é -X (a mesma conta do `controle.ts`), e a
fórmula devolve -1 nesse caso.

A lição é sobre onde o teste começa: **um teste que parte do tipo intermediário
não cobre o adaptador.** O de agora parte de um `Motor` de verdade, manda ele
andar para a direita e exige `Run_Right` — e é o único que pegaria isso.
Sintoma de passo cruzado lê como "meio estranho", nunca como "errado".

## O corpo anda no tempo do JOGO, não no do relógio

`Animador.update` recebe o `dt` que já passou pelo `Tempo`. Em câmera lenta o
mundo anda a 35% e o boneco tem que andar junto — com o `dt` do relógio ele
correria no lugar enquanto tudo em volta arrasta.

## As poses escritas à mão: medir o rig antes, não depois

O pack não tinha nenhuma animação de vôlei. As que faltavam (`Pulo`,
`Mergulho`, `Ataque`, `Cortada`, `Manchete`, `Levantamento`, `Saque`,
`Aterrissagem` e a camada `EsperaDoSaque`) estão em `poses.ts`,
escritas como direção — "para onde o osso aponta" — e resolvidas **contra o
esqueleto carregado**, em `montarClipes`.

O formato foi escolhido depois de sondar o rig, e por causa do que a sonda
achou: **os eixos locais do braço esquerdo e do direito não são espelhados.**
Ângulo por eixo exigiria decorar osso por osso e erraria calado ao espelhar.

Quatro fatos que só a sonda revelou, e que nenhum deles quebra alto:

- **O filho de todo osso fica em +Y local.** É o que dá eixo às folhas. O joelho
  é folha: `FootL`/`FootR` e `PTL`/`PTR` são alvos de IK pendurados no `Root`,
  fora da corrente da perna. Sem esse padrão o joelho ficaria sem pose.
- **As pernas penduram no `Body`, não sustentam ele.** Dobrar joelho levanta o
  pé. Quem agacha é o `Body` descendo, e o joelho tem que dobrar o tanto exato
  (`pernasDe`) para a sola continuar na areia. Foi o primeiro defeito a aparecer:
  uma manchete sem agachamento lê como zumbi, e agachar sem a conta enterra o pé.
- **O `Body` vem com +27° em Y e o `Torso` desfaz com -27,7°.** Fixar o `Body` na
  identidade SOZINHO torcia o tronco inteiro. Hoje ele vai reto com o `Torso`
  compensado junto (`medirQuadrilReto`), que é o que a caminhada do pack faz — e
  a pose tem que ser resolvida contra o mesmo valor que a trilha escreve, senão a
  conta sai medida num corpo torto e tocada num corpo reto. Ver *A torção*
  abaixo.
- **`LoopRepeat` esconde o último quadro.** Amostrar em `t == duração` volta para
  o zero. Por isso todo clipe escrito à mão é `LoopOnce` + `clampWhenFinished` —
  e em `Pulo`/`Mergulho` isso não é detalhe: o último quadro **é** a pose de
  manter, e voltar ao início no meio do voo seria o corpo se recolhendo sozinho.

O gesto começa na pose do **contato**, não numa armada, porque não há aviso
prévio: o `Hitter` resolve o toque num quadro só e a bola sai nele. A armada é a
mistura entre clipes, e ela é curta (0,06 s contra os 0,18 s normais)
justamente porque é o atraso entre a bola sair e a mão chegar.

E o gesto precisa de um relógio no `Athlete`: o `Hitter` some depois do toque, e
sem esse relógio a pose apareceria por 1/60 de segundo. A contagem `hitter.toques`
serve de marca para reiniciar o clipe em dois toques **iguais** seguidos —
sem ela a segunda manchete do rally sairia de um corpo imóvel, porque o nome do
clipe não mudou.

## Pose certa, gesto irreconhecível: o teste tem que ser na distância de jogo

Primeira versão das seis poses: cada uma **certa** isolada — braço no lugar,
cotovelo no ângulo, pé na areia, tudo medido por sonda e conferido em imagem de
perto. E o veredito de quem jogou foi *"parece que todas as animações só levanta
os dois braços"*.

Estava certo. Quatro dos seis gestos (`Pulo`, `Ataque`, `Levantamento`, `Saque`)
começavam com o braço já no alto, e a oito metros de câmera viravam a mesma
silhueta. O erro **não estava em nenhuma pose**: estava na falta de contraste
entre elas, que é uma propriedade do conjunto e não de nenhum membro.

O conserto foi desenhar por silhueta, não por anatomia:

| gesto | mão mais alta | desnível entre as mãos |
|---|---|---|
| `Manchete` | 0,88 | 0,00 — plataforma |
| `Levantamento` | 1,53 — na testa | 0,00 — dois braços |
| `Pulo` | 1,81 — acima da cabeça | 0,00 — dois braços |
| `Saque` | 1,80 | 0,31 — um braço |
| `Ataque` | 1,81 | 0,78 — um braço |

Duas coisas fizeram o trabalho: o braço livre da cortada foi para o **quadril**
(e não para o peito), e a mão do levantamento passou a parar **na testa**, nunca
acima da cabeça.

A lição sobre teste é a mesma do sinal do passo lateral, num nível acima:
**um teste por peça não cobre a propriedade do conjunto.** Os testes que já
existiam — pé na areia, simetria, cotovelo dobrado — passavam todos. O que pega
isso mede a silhueta (altura da mão, desnível, separação) e exige que os gestos
fiquem **distantes uns dos outros**, porque é isso que o olho usa quando o boneco
tem 90 pixels de altura.

## O sapato esticava, e o teste do pé media o osso errado

O pulo *"deforma totalmente o pé"*: o sapato virava uma prancha de meio metro
no chão. E havia teste de pé — `em todo quadro de pe, a sola continua na areia`
— passando.

O teste conferia a **ponta da canela**. Ela estava certa. Quem estava errado era
outro osso: `FootL`/`FootR` são alvos de IK pendurados no `Root`, **fora** da
corrente da perna, e a pele do sapato é presa neles *e* na `LowerLeg`. Os clipes
escritos à mão dobravam a canela e nunca gravavam o pé, então o pé ficava no
repouso (a passada do rig) e a pele entre os dois esticava. Os clipes do pack
não têm o defeito porque animam `Foot` em posição e giro.

O conserto é gravar os pés em todo clipe (`pesDoQuadro`): no chão, sola plana
embaixo do tornozelo; no ar (quadro que escreve perna), o pé amarrado na canela
exatamente como no repouso — os dois ossos que seguram o sapato andam juntos e
nada deforma. O teste novo mede o que a pele sente: **a distância do tornozelo
até o osso do pé tem que ser a do repouso**, em todo quadro de todo clipe.

Dois tropeços no caminho, os dois de ordem:

- O pé era medido com o quadril ainda no repouso, e a perna dobrada de
  `pernasDe` sobe o tornozelo: o pé saía gravado `descer` metros acima da areia
  (12 cm no ataque). O `Body` tem que descer **antes** de posar e medir.
- "O pé fora do chão no pulo" não serve de teste: quem sobe é o `Motor`, o clipe
  fica no chão. O que prova o pé de quem salta é o **giro** dele (apontado com a
  canela), não a altura.

A lição é a do sinal do passo lateral, de novo: **o teste tem que medir o que o
defeito estraga**, e aqui o defeito é pele esticando entre dois ossos. Medir um
dos dois ossos, por mais certo que ele esteja, não mede nada.

## A torção: apontar um osso não diz como ele gira em volta de si

Depois do conserto do sapato, o pulo continuava *"a perna contorce e os pés
ficam pra mesma direção"*. E todo teste de posição passava: joelho no lugar,
tornozelo no lugar, distância do tornozelo ao pé igual à do repouso.

O defeito não era de posição. `apontar` resolve PRA ONDE o osso aponta e deixa
livre o giro em volta dele — no braço ninguém vê. Na perna, esse giro é pra
onde a rótula olha. O repouso deste modelo é torto de propósito: o `Body` virado
27° (a base de luta do `Idle`) e a perna esquerda virada ~50° pra fora, com o pé
esquerdo ~60° pra fora. As poses dobravam o joelho pra frente com a rótula
virada pro lado, e o pé, preso à canela, ia junto: no ar os dois pés apontavam
pro mesmo lado (a sonda mediu -80° e -35°).

O conserto não foi chutar ângulos. A convenção certa estava no próprio pack: na
caminhada, a coxa tem o +Z local de lado (-X na esquerda, +X na direita), a
canela e o pé têm o +X local pra +X, o bico do pé é o +Y local e o +Z sai da
sola pro chão. Com a direção do osso e esse eixo do lado, a rotação inteira está
decidida — `orientarPerna` e `PE_PLANO` montam a base direto, sem torção
sobrando pra sair errada. E o quadril reto (`Body` a 0, `Torso` compensado) é
também o que a caminhada faz.

Três lições:

- **Um teste de posição não enxerga giro.** O teste novo mede EIXOS: coxa, canela
  e pé com o eixo do lado de lado, em todo quadro de todo clipe, e o bico do pé
  nunca pra trás. É a medida do que o jogador viu.
- **A sonda relativa ao repouso mente num repouso torto.** A primeira medida
  dizia "pé a 0°" no chão porque comparava com o repouso — que já estava 60°
  virado. A referência tem que ser absoluta: os eixos do osso no mundo.
- **Quando o pack já resolve o problema, copiar a convenção dele vence
  qualquer ângulo escrito à mão.** Os clipes do pack são a medida do que este
  rig espera.

## Três armadilhas do mixer: camada, bola na mão e cabeça

**Não há máscara por osso.** A espera do saque tinha que ser só dos braços — o
sacador anda pela linha de fundo, e um clipe de corpo inteiro faria o boneco
deslizar de pé parado. O `AnimationMixer` do three faz a média **ponderada** de
todo clipe ativo em cada osso. Então a camada é um clipe sem trilha de perna,
quadril ou pé (`camada: true` em `montarClipes`) tocando com peso 10 por cima do
clipe de baixo: nos braços dá 91% camada; nas pernas o de baixo está sozinho e
fica com 100%. Peso 1 contra 1 faria média meio a meio nos braços.

**A pose medida não é a pose tocada.** A bola do saque foi posta num ponto
medido na palma da `EsperaDoSaque` — e no jogo ela boiava 5 cm acima da mão. O
teste posava o clipe **sozinho**; no jogo ele toca por cima do `Idle`, que curva
o tronco e desce a mão. Andando, a mão ainda sobe e desce outros 5 cm. Em vez de
caçar o número, a âncora passou a **seguir o osso da palma** a cada quadro
(`Athlete.levarABola`), e o teste confere o que importa para isso: com o
`Idle` por baixo, ao longo do ciclo inteiro, a palma continua virada para cima.
O saque sai de onde a bola estiver (`Hitter.sacar` lê a posição), então a mira
não muda.

A palma para cima, aliás, `apontar` não dá: ele resolve a direção do osso e deixa
livre o giro em torno dele, e o repouso do rig tem a mão de lado, polegar para
cima. O quadro ganhou `giros` (torção em torno do próprio eixo), dividida entre
antebraço e punho — um quarto de volta num osso só estrangula a pele do pulso.

**O mixer só escreve osso que algum clipe ativo anima.** A cabeça gira para a
bola **depois** do mixer (`olhar.ts`). Os clipes do pack animam `Neck`/`Head`;
os escritos à mão, não. Durante um gesto, então, o mixer não toca na cabeça, e o
giro deste quadro somaria com o do anterior até a cabeça sair rodando. O `Olhar`
guarda o que o clipe deixou e devolve os ossos a isso **antes** do mixer rodar.
O limite do giro é contado da frente do **corpo** (a raiz que o `Motor` gira),
não da cabeça: bola nas costas para no ombro em vez de virar o rosto 180°.

## O peso de um asset não está onde a intuição diz

Diante de um estádio de 45 MB marcado como "low poly", o palpite foi textura —
malha barata, imagem cara. Errado: `scene.bin` tinha **36,8 MB** contra 8,5 MB
de imagem. E medindo peça a peça, o peso não era nem "o modelo é detalhado":
**73% dos triângulos eram a rede dos gols e a tela dos alambrados, modeladas em
geometria**, e as arquibancadas — a única coisa que o jogo queria — custavam 500
triângulos cada.

A lição é de método: **medir antes de otimizar**, e medir *por peça*, não no
agregado. "Comprimir o modelo" teria rendido talvez 3×; jogar fora o futebol
rendeu 4× antes de qualquer compressão, e as duas juntas deram 30×.

O segundo achado foi de escala, e mudou o plano inteiro: o gramado tem
**20,3 × 33,4 m**, não os 105 × 68 de um campo oficial. A quadra com zona livre
é 16 × 24. Cabe em 1:1 — e todo o plano de "achatar a arquibancada no
comprimento pra trazer perto", que era a ideia de partida, virou desnecessário.
Duas medidas mataram um projeto inteiro de cirurgia de geometria.

## Cenário deixou de ser um booleano, e isso quase passou batido

Com dois cenários, "é uma quadra só" e "é piso branco sem céu" eram a mesma
pergunta, e o código lia os dois de um `quadraUnica` só. O ESTÁDIO quebrou isso:
ele é **partida de uma quadra só, como o QUADRA, mas ao ar livre e sobre areia,
como a AREIA**.

Hoje são duas perguntas separadas (`quadraUnica` e `noGinasio`), porque eram duas
desde sempre e só um terceiro caso revelou. O chão sofreu do mesmo mal: recebia um
booleano, e o estádio saiu primeiro sobre areia e depois sobre branco chapado.
Hoje é `usarPiso(tipo)`, com os três nomeados: `areia`, `ginasio` e `arena`.

## Sombra "dura" são duas coisas, e só uma é a borda

O veredito foi "a sombra está muito dura". Eram dois defeitos somados, e
consertar um só não resolveria:

- **A borda.** O `PCFShadowMap` estava com `radius` 1, e com raio 1 ele desenha
  sombra de recorte. No r185 o PCF **usa** o `radius`: são cinco amostras num
  disco de Vogel, giradas por pixel (`interleavedGradientNoise`), e o raio é em
  texels do mapa. Com 4, a borda fica igual à de um VSM borrado na câmera de
  jogo; com 7 já aparece o granulado do giro. `PCFSoftShadowMap` não é saída:
  no r185 está depreciado e cai em PCF sozinho, avisando no console.
- **A escuridão.** A sombra também era preta demais. Sol de praia tem o céu
  inteiro fazendo preenchimento, e nenhuma sombra ao ar livre chega a 100%.
  `shadow.intensity = 0.72` é a outra metade do conserto.

`bias` é o `-0,0008` de sempre do PCF, que tapa o acne na areia.

## O VSM custava 90% do quadro, e nenhum número de desenho acusava

A primeira resposta ao "sombra dura" foi `VSMShadowMap` com `radius` 6 e
`blurSamples` 16, na crença (errada, ver acima) de que o PCF ignorava o raio. A
borda ficou boa e o jogo ficou "extremamente mal otimizado", nas palavras de
quem joga: o VSM **borra o mapa inteiro** — 2048 x 2048, em dois passes de 16
amostras — a cada quadro, tenha sombra na tela ou não.

Medido com o quadro terminado de verdade, no renderizador por software:

| cenário | VSM 2048 r6 b16 | PCF 2048 r4 | sem sombra |
|---|---|---|---|
| praia | 1010 ms | 127 ms | 107 ms |
| ginásio | 956 ms | 117 ms | 81 ms |
| estádio | 1015 ms | 234 ms | 174 ms |

O número absoluto é do SwiftShader; a **proporção** é o que vale, e ela diz que
a sombra comia nove décimos do tempo. O que torna este defeito traiçoeiro: com
VSM ou PCF, `renderer.info` mostra os MESMOS 184 desenhos e os mesmos 66 mil
triângulos. O custo do VSM é de preenchimento (passes de tela cheia no mapa de
sombra), e contagem de desenho não enxerga preenchimento.

Regra que fica: **efeito de pós-processo ou de sombra se mede em tempo de
quadro, nunca em contagem de desenho.** Ver "Como medir o quadro" abaixo.

## Como medir o quadro, já que fps aqui não significa nada

O fps deste ambiente é do SwiftShader, mas a comparação entre DUAS
configurações da mesma cena, no mesmo ambiente, vale. A bancada:

1. Pare o laço do jogo: `__VOLEI.loop = () => {}`. O `loop` se reagenda lendo
   `this.loop`, então o quadro seguinte já agenda o vazio.
2. Avance a lógica à mão (`g.update(1/60)`) e desenhe à mão (`g.render()`).
3. **Force o quadro a terminar com `gl.readPixels` de um pixel.** `gl.finish()`
   NÃO espera no Chrome: com ele o VSM "custava" 2 ms, o mesmo que sem sombra.
   Só a leitura de volta obriga a GPU a acabar o que tem na fila.
4. Mediana de quatro quadros, depois de um de aquecimento (o primeiro compila).

**Mudança que não devia mexer na imagem se confere com a imagem.** Dois
builds (o de antes num diretório à parte), o mesmo `Math.random` com semente,
todo mundo vestido, o laço parado, a mesma sequência de `update` — e o canvas
lido com `toDataURL` logo depois do `render`, no mesmo instante (a interface por
cima tem transição de CSS, e uma captura da página pega o véu no meio dela).
Diferença de pixel a pixel, e onde ela cai. Não pare o
`requestAnimationFrame` inteiro pra isso: o jogo veste uma arena por quadro, e
sem quadro ninguém se veste.

Trocar o tipo de sombra no meio da bancada pede `shadow.map.dispose()`,
`shadow.map = null` e `material.needsUpdate = true` em tudo — senão o mapa
antigo, no formato do tipo anterior, continua sendo usado.

O aviso `GPU stall due to ReadPixels` no console do navegador de teste **não é
do jogo**: uma página que só pinta a tela de uma cor dá o mesmo aviso. Sem
placa de vídeo, o Chrome lê o canvas de volta para montar a tela.

## Textura não conserta UV

As placas de propaganda do estádio vinham com o modelo, e a primeira tentativa
foi só trocar a imagem por uma desenhada em canvas. O resultado: num trecho da
volta o texto saía **espelhado**, e noutro **esticado até virar cor chapada**.

O defeito não era da imagem. As UVs daquele anel são inconsistentes de face para
face, e nenhuma textura corrige mapeamento — só o mapeamento corrige mapeamento.
A saída foi apagar o anel do asset e **construir o próprio em código**, quatro
planos em volta da quadra, com as UVs escritas à mão.

O ganho que não estava no pedido: o anel do modelo encolhia junto com o estádio,
e por isso era ele quem limitava o quanto o estádio podia diminuir. O anel novo
é medido a partir da QUADRA e não encolhe junto — o piso da escala caiu de 0,60
para 0,49, e o estádio pôde chegar bem mais perto.

## A torcida é descoberta, não escrita

Os lugares da arquibancada saem de um *raycast* contra os próprios degraus, e
não de uma tabela de fileiras. O custo é um laço de mil raios no carregamento; o
que se compra é independência de duas coisas que já mudaram: a arquibancada
deste modelo não é regular, e `ESTADIO.escala` mudou três vezes numa conversa só.
Qualquer tabela teria errado em algum trecho — gente boiando ou enterrada — e
teria que ser reescrita a cada ajuste de escala.

O raio é barato porque não bate no estádio inteiro: só nas duas malhas de
degrau, 1.400 triângulos contra 124 mil. E o sorteio de densidade vem **antes**
do raio, que é a ordem certa entre um filtro barato e um caro.

Duas decisões que só aparecem na tela:

- **Uma malha só, com quatro cores e DUAS poses.** `instanceColor` é uma cor por
  instância, e a primeira versão eram dois `InstancedMesh` (corpo e cabeça) pra
  ter duas. Agora cada vértice diz de que PARTE ele é (camisa, pele, cabelo,
  bermuda) e carrega a posição sentada e a de braços pro alto; o shader escolhe
  a cor e mistura. Mil pessoas se levantam sem o processador mexer em nenhuma.
- **A altura é proporcional ao degrau, não a uma pessoa real.** Com o estádio
  em 0,55 o degrau sobe 30 cm; um corpo de 1,05 m cobria a fileira inteira de
  trás e as fileiras viravam uma parede. Em 0,78 cada fila ainda tapa parte da
  seguinte, que é o que arquibancada faz.

E a falha dela é silenciosa: se os nomes de material não baterem, o raycast não
acha banco nenhum e a arquibancada fica **vazia**, sem erro. Por isso o teste
verifica que os nomes existem no `.glb` e que a arquibancada enche.

## Um evento com dono não serve de gancho

A torcida comemora quando o placar muda, e a primeira tentativa foi o caminho
óbvio: envolver `pontoFeito` no construtor da Arena, chamando a torcida e
repassando ao handler original.

Não para de pé. Os campos de `match.eventos` **são do `Game`**, que os
sobrescreve direto ao focar uma quadra (`arena.match.eventos.pontoFeito = ...`).
O gancho existia no construtor e morria no primeiro foco — a torcida ficava muda
e nada acusava, porque **um evento que ninguém chama não dá erro**.

Hoje a Arena lê o placar no próprio `update` e compara com o quadro anterior.
Dois inteiros por quadro, sem dono, e a regra fica dita do jeito que ela é: quem
comemora, comemora porque o placar andou.

A lição de depuração também vale: o sintoma era "comemorar() não é chamado", e
eu passei três medições atrás dele. O que resolveu foi imprimir a **função que
estava lá** (`String(eventos.pontoFeito)`) em vez de continuar verificando se o
meu código estava certo — ele estava, e tinha sido substituído.

## Duas superfícies coplanares da mesma cor ainda brigam

Com o piso do estádio pintado do mesmo azul da quadra, apareceu um retângulo
**tracejado** no meio do azul, em volta da quadra. Cor igual dos dois lados e
mesmo assim uma linha — porque o problema nunca foi cor: a laje azul do modelo é
uma caixa cujo topo fica praticamente na altura do chão do mundo, e a essa
distância o z-buffer não tem precisão para decidir qual das duas ganha. Sai
tracejado justamente porque a decisão muda pixel a pixel.

O `polygonOffset` que `chao.ts` já aplica resolve a disputa no MIOLO, onde há
diferença de cor para mascarar o que sobra. Na borda não há o que mascarar.

O conserto não foi empurrar mais: foi notar que **a laje virou redundante**. No
cenário ESTÁDIO ela não desenha nada que o chão já não desenhe, então some — e
a emenda some junto.

E os nomes de malha que o código procura no `.glb` mudaram de arquivo por causa
disso: foram parar em `encaixarQuadra.ts`, que é o módulo puro. O carregador
importa o `.glb` por URL do Vite, e **um `import` desses no topo do arquivo
fecha a porta do teste para o arquivo inteiro** — a regra já estava escrita lá,
e o teste novo esbarrou nela na primeira tentativa.

## O preto não era cor, era luz

Depois de repintar o estádio inteiro, as faces laterais dos degraus continuavam
pretas na tela. A sonda dizia o contrário: **nenhum material era preto** — a
paleta toda estava em cinza-azulado e cor viva, com `metalness` zerado.

Eram duas causas, e as duas se disfarçam de "cor feia":

- **`metalness: 1` sem mapa de ambiente.** O three resolve metal como preto:
  não há o que refletir. O modelo vinha com metal em quase todo refletor, 40
  mil triângulos saindo como silhueta morta. Zerar o metal devolve a cor
  difusa, que é o que um refletor pintado tem de qualquer jeito.
- **A luz da cena é de praia.** Sol direcional forte e pouco preenchimento;
  face virada para o lado contrário do sol cai praticamente a zero. Numa praia
  aberta isso nunca apareceu porque não há superfície vertical grande — uma
  arquibancada é feita só disso.

A correção do segundo é **local e não na luz**: um pouco da própria cor no
emissivo (22%) levanta o piso do material. Mexer na luz da cena consertaria a
arquibancada e lavaria junto o volume dos atletas, que é exatamente o que
aquele par quente/frio existe para dar.

A lição de método: quando a tela mostra preto e a paleta não tem preto, o
problema mudou de departamento. Continuar trocando números de cor teria sido
trocar o que já estava certo.

## O asset cozido precisa de teste, e o teste é "nada invade a quadra"

O estádio sai de um script que apaga 73% do original. O arquivo cru não está no
repositório, então ninguém vai comparar os dois. E ele é **só desenho**: não tem
colisor, e o `Court` não sabe que existe.

Por isso o teste que importa não é de tamanho nem de contagem — é que **nenhum
vértice do estádio está dentro da quadra mais a zona livre, até 3 m de altura**.
Uma arquibancada que invada a zona livre não empurra ninguém: ela engole o
atleta, que corre por dentro do concreto, e nada quebra.

A conferência é por vértice e não por caixa, e isso é deliberado: a caixa da
placa de LED é um anel em volta do campo, cobre a quadra inteira e o miolo é
vazio — daria alarme falso. Vértice basta porque a única peça que era um
triângulo gigante atravessando o campo, o gramado, é justamente a que a receita
apaga.

## O circuito: estado plano, sorteio com estado, e duas ordens que enganam

`Circuito.ts` é lógica pura sobre **objetos planos** — nada de classe. Não é
estilo: é o que torna a persistência trivial. Todo estado vai e volta de JSON
sem perder nada, e o `localStorage` é JSON. E as funções devolvem **cópias** em
vez de mexer no que entrou, então um erro no meio não deixa o progresso salvo
pela metade.

O sorteio guarda o **estado** dentro do torneio (`sorte`), e não a semente
inicial. Guardar só a semente pareceria suficiente e não é: o torneio é salvo no
meio, e ao voltar o sorteio tem que continuar de onde parou. Com a semente,
recarregar a página sortearia de novo quem ganhou os jogos que você não jogou —
e sua semifinal mudaria de adversário. O teste "salvar no meio e continuar"
passa o torneio pelo JSON a cada rodada e exige o mesmo resultado de quem nunca
salvou.

Duas ordens enganaram, e as duas pelo mesmo motivo — o efeito certo acontece e
é desfeito logo depois, calado:

- **A dificuldade do menu apagava o adversário.** `comecarPartida` chama
  `aplicarAjustes`, que devolvia TODO bot à dificuldade do menu — então a ficha
  do adversário tinha que entrar depois dela, ou o torneio inteiro era jogado no
  nível do amistoso. Hoje `aplicarAjustes` pula quem tem `personagem`, e a ordem
  deixou de importar. Se um dia alguém escrever outro caminho que "reseta os
  bots", a mesma armadilha volta: bot com personagem joga com a ficha dele, e só
  `AIPlayer.assumir(null, ...)` devolve ele à CPU sem nome.
- **O HUD só lê nome no foco.** Voltando do circuito para o amistoso, os bots já
  se chamavam "CPU" de novo e o placar da tela continuava escrito "VINI RECIFE".
  Estado certo, tela errada — o pior tipo, porque o teste do estado passa. Só
  apareceu lendo o texto do elemento do HUD, e não o campo do objeto.

E o circuito não tem "jogar de novo", nem `Q` para sair da quadra, nem saída
grátis pela pausa: pausar e sair conta como derrota, e o botão diz isso antes de
ser apertado. Cada uma dessas portas deixaria repetir a partida até ganhar.

## Os personagens: a ficha é a IA, e não um enfeite em cima dela

Os adversários do circuito são o `ELENCO` de `match/personagens.ts`: oito notas
de 1 a 10 cada. `match/habilidade.ts` transforma notas em números de jogo por
três âncoras por campo — nota 1, 5 e 10 — e as âncoras da cabeça **são** os
presets `AI_SKILL`. Isso tem três consequências que os testes seguram:

- **5 em tudo é a CPU normal, exatamente.** Se um preset mudar, o elenco inteiro
  acompanha sem ninguém reescrever nota nenhuma.
- **A tabela `FONTE` é tipada como `Record<keyof AiSkill, Atributo>`.** Um campo
  novo na `AiSkill` que ninguém ligou a atributo não compila, em vez de ficar
  parado num valor de preset.
- **Cada nota mexe só no que é dela** (teste nota a nota). A ficha na tela diz
  "velocidade 8"; se a força também mexesse na corrida, a ficha mentiria.

O corpo virou dado por atleta: `Motor.corpo` (corrida e pulo). Antes era
`ATHLETE` direto no `update`. Você e a CPU sem nome ficam no `CORPO_PADRAO`,
que é o `ATHLETE` de sempre — nada mudou pra quem não é personagem.

O `SAQUE` pediu um campo novo na IA, `forcaDoSaque`: ela sacava com a
`attackForce`. Nos três presets os dois valores são iguais, de propósito — a
CPU sem nome saca exatamente como antes.

**Virar personagem é uma chamada só, `AIPlayer.assumir(p, semNome)`**: nome,
habilidade, corpo e roupa juntos. Quatro chamadas soltas era pedir pra esquecer
uma, e o defeito seria invisível — o VELOCISTA com nome e cor certos correndo
como qualquer um.

O corpo de cada um é um `Visual` (as peças do pack e as cores), escrito com
`homem(...)`/`mulher(...)`. A `cor` do personagem é outra coisa: é a da carta e
da ficha, e quase sempre a da camisa. Os testes conferem que todo corpo do
elenco fecha, que não há dois iguais, e que as jogadoras usam o esqueleto
feminino.

**A galera entra pela Ficha da Galera** (o artefato
https://claude.ai/artifact/RGUTPF8Mat9R3Q18xBNxoZ). Cada pessoa preenche a própria
ficha e manda o texto de volta; a última linha, `VOLEI3D1:<base64url>`, é um JSON
`{n, c: 'm'|'f', v: fonte do pack, p, h, k, a: [8 notas], f}` em que `p`, `h` e `k`
são índices em `PELES`, `CABELOS` (−1 = como veio) e nas cores da ficha (as
`CORES_DE_ROUPA` sem azul e sem jeans, na mesma ordem). O dono cola as fichas na
página e elas ficam na coleção `galera`, já com as cores em hex; dali cada uma
vira uma linha do `ELENCO` com `homem/mulher(fonte, pele, { camisa: cor, cabelo })`,
`cor` = a cor da ficha, e a etapa pelo geral (até 4,2 municipal, até 6,8
estadual). A frase perde o acento, como todo texto do jogo. Uma etapa com mais de
oito ganha colunas na tela de adversários (`--colunas`), não uma terceira fileira.

**Dez por etapa, no máximo** (o dono pediu; tem teste). Numa etapa cheia, quem
chega da galera tira o INVENTADO de geral mais perto do dele, e a galera nunca
sai pra entrar inventado. Tirar um inventado que um teste cita pelo id (o dos
estilos, `o estilo sai das notas`) pede trocar o exemplo do teste por outro que
prove o mesmo estilo.

O save guarda o **id** do personagem na chave, e não a ficha. Ajustar uma nota
vale até pro torneio salvo no meio. O outro lado disso: torneio com id que o
elenco não conhece é descartado ao carregar (a carreira fica) — é o que limpa os
saves de antes dos personagens, cuja CPU era `cpu-municipal-3`.

## A rede é pano: a bola manda na forma, o pano não manda na bola

A rede era uma caixa de 8 cm com restituição 0,05: a bola batia e caía morta
contra um plano parado. Agora são DOIS sistemas, e a separação é o que protege a
regra de cima (previsão = simulação):

- **A bola contra a rede é uma conta fechada**, em `Physics.resolverRede`: a
  malha é uma mola com amortecedor contra o plano z = 0 (a bola afunda, é
  freada e devolvida cansada, em vários passos), e a fita é um cilindro deitado
  no topo (a bola quica nela e pode cair de qualquer lado). Só depende do
  estado da bola. A previsão da IA (`preverQueda`) só simula o voo livre, então
  nada aqui a desencontra — a IA relê a bola depois do contato, como sempre fez.
- **O pano que se vê é outra simulação** (`TecidoDaRede`, lógica pura, com
  teste): uma membrana 37 x 6 que se move só em z. A bola impõe a forma (o funil
  segue o afundamento que a física calculou), os corpos empurram, e o pano
  **não devolve nada** para a bola. Há teste para isso.

O único estado que a malha guarda entre passos é o **lado de entrada**
(`ContatoNaRede.lado`, na `Ball`). Com a rede estufada, o centro da bola pode
estar do outro lado do plano e ainda ser uma bola que veio deste — a mola tem
que empurrar de volta para cá. Decidido na entrada, vale até a bola sair.

Três defeitos apareceram no caminho, todos nos testes, nenhum na tela:

- **A bola a 34 m/s atravessava a rede.** Ela anda 34 cm por passo, mais que o
  próprio diâmetro, e pulava de um lado ao outro do plano sem nunca estar
  encostada. A caixa antiga tinha o mesmo furo. Quando o passo anda mais que um
  raio em z, a física o refaz em oito pedaços e a bola para no primeiro que
  encosta (`encostaNaRede`). O teste lança a 34 m/s em cinco alturas.
- **A fita ancorada ao plano matava a onda.** Com âncora forte, um tranco numa
  ponta chegava a 6 m com 0,9 mm: a rede parecia retalhos. Cabo esticado segura
  pela TENSÃO ao longo dele; a fita e a corda de baixo ganharam onda própria
  (14 e 10 m/s) e âncora fraca. O limite de estabilidade é o da fita: com passo
  de 1/100 s, `ondaDaFita` muito acima de ~20 m/s faz o pano explodir.
- **O motor zera a velocidade de quem bate no limite** — e o limite de quem
  joga é o vão da rede (`Court.NET_GAP`). Lida do motor, a velocidade de quem
  chega correndo seria zero exatamente no quadro do encontrão. A arena mede a
  velocidade pelo deslocamento entre quadros (`Arena.encostarNaRede`).

**O corpo entra na rede, e a rede empurra de volta.** A primeira versão barrava
o atleta a 35 cm do plano (`NET_GAP`) — uma parede invisível ANTES da rede — e
o tronco só roçava a malha: 5 cm, medido, e o veredito de quem jogou foi
"batendo de frente, a rede nem se mexe". Agora há dois limites com donos
diferentes:

- `Court.limitarArea` continua parando a 35 cm, e vale para ALVO: onde a IA
  para, onde se mira. Ninguém escolhe ficar dentro da rede.
- `Court.limitarCorpo`, usado pelo motor dos atletas, deixa o centro do corpo
  chegar a 8 cm do plano (`REDE.corpo.folgaMinima`). Entre 35 e 8 cm a rede é
  mola (`molaDoCorpo`, pura e com teste): 180 por metro de entrada, e freio só
  para quem ainda está ENTRANDO — freando também quem sai, a rede seguraria o
  corpo grudado nela. Perto dos postes o fundo volta aos 35 cm numa rampa, senão
  o corpo entra no poste.

A conta que fixa a rigidez: o motor acelera a 45 m/s², então segurando o passo
contra a rede o corpo equilibra em 45 / 180 = 25 cm de entrada. Medido no
navegador: chega correndo, bate no fundo, assenta a 11 cm do plano, a malha
cede 21 cm e a FITA anda 13 cm junto. A mola entra pelo `Motor.empurrar`, que
SOMA à corrida em vez de substituí-la.

O banhista também entra: `desviarDaRede` ganhou a folga da rede como parâmetro,
e o poste continua duro.

E a barriga do corpo é quase invisível pela câmera de jogo: ela fica atrás de
quem a faz. O que se vê de trás é a FITA dobrando em volta do atleta — por isso
o corpo tem esfera de ombros e a grade é 47 x 9: com 37 x 6 a deformação cabia
em dois pontos e saía dobra, não curva. Para conferir, fotografe DE CIMA.

E dois ajustes que só a medida acertou:

- **Rigidez e freio da malha são MEDIDOS no passo de 1/100 s**, não tirados da
  fórmula do oscilador. A conta contínua (1000 e 45, fator 0,7) prometia 29 cm
  de barriga para 20 m/s; o passo entregou 17, porque o freio aplicado em
  pedaços de um centésimo corta mais por passo que a exponencial. Varridos no
  passo de verdade, 600 e 30 dão 37 cm a 24 m/s e 5% de volta. Mexer no passo
  da bola desafina isto, e o teste "a malha devolve a bola cansada" acusa.
- **A forma da bola entra no pano DEPOIS do passo dele e antes do desenho.**
  Antes, o pano relaxava a barriga no mesmo quadro e a bola aparecia 10 cm para
  dentro da malha. E o funil é achatado no centro (1 − d²): o ponto da grade
  mais perto da bola fica a até 16 cm dela, e um funil pontudo deixava a malha
  40% mais rasa que a bola.

Na partida entre bots quase nada disso aparece — em três minutos de jogo, uma
bola na malha em três quadras: a IA mira com folga por cima da fita. A rede
reage de verdade é ao ataque errado de quem joga.

A malha vai **de poste a poste** (`REDE.meiaLargura`, 4,6 m), e não só os 8 m da
quadra: sobrava um vão de 70 cm ao lado de cada ponta, na altura da rede, por
onde a bola passava. O modelo do ginásio também vai até o poste.

A rede de pano mora fora do `desenhoDaQuadra`, porque esse some nos cenários de
modelo, e está nos três. A rede do modelo é **escondida depois do encaixe**, e
não removida: o topo dela é a régua da altura em `encaixarNoCampo`.

## A interface nova: seis coisas que só apareceram rodando

A interface foi refeita inteira no idioma de jogo de corrida (ver *A interface*
no README). O desenho foi a parte fácil; estas seis não se veem lendo o CSS.

**`animation-fill-mode: both` mata o foco.** Os blocos entram com uma animação
de `transform`, e animação terminada com `forwards` continua mandando na
propriedade — o `translateY` do foco nunca mais aparecia. Toda entrada aqui é
`backwards`: vale durante o atraso, e depois some.

**Fechar a pausa no `keydown` do Esc re-pausa o jogo.** O `Input` do jogo viu o
mesmo Esc; se a pausa fechasse ali, o laço acordaria em "jogando" com o Esc
ainda marcado como apertado neste quadro, e pausaria de novo. A navegação dos
menus clica o VOLTAR no `requestAnimationFrame` seguinte: o laço do jogo roda
antes (ele se reagendou no quadro anterior) e limpa a tecla no fim dele.

**Tecla com foco num botão não chega ao jogo — inclusive a que aperta o
botão.** O `Input` ignora teclado quando o foco está num controle (é o que deixa
o Espaço apertar botão e não pular). O R do JOGAR DE NOVO morava no laço do jogo
e ficou mudo justamente quando o botão dele estava selecionado. Ele mudou pra
tela de fim (`Navegacao.registrar`), e as teclas de função passam sempre — o F3
tem que abrir com o menu aberto. O inverso também mordeu: o R que começava a
partida nova chegava ao jogo como LEVANTAR. Tecla apertada com tela aberta é da
tela, e o jogo nunca a vê.

**Amaciar não é voar.** A primeira transição do menu pro jogo só devolvia a
câmera pra pose do menu e deixava o amaciamento da câmera de jogo trazer ela.
Aquele amaciamento é feito pra seguir um atleta; do outro lado da quadra ele
levava mais de dois segundos, com o relógio do saque correndo. Virou um voo de
duração fixa (1,3 s, smoothstep) até onde a câmera de jogo quer estar *agora*
— e no relógio, não no `dt` do jogo: o `dt` tem teto de 1/20, e no navegador de
teste, a ~2 fps, o voo levava 13 s.

**O Vite não resolve pacote dentro de `url()` de CSS.** `url('@fontsource/...')`
sai no build exatamente assim, apontando pra nada. As fontes são referenciadas
por caminho relativo até `node_modules` (`fontes.css`), e só os woff2 latinos:
o CSS pronto do pacote puxa woff E woff2, e o arquivo único embutiria os dois.

**Botão dentro de botão não existe.** O cartão de etapa era um `<button>` com
o ABANDONAR dentro. Agora o cartão é um `<article>`, o botão de jogar se estica
por cima dele com um `::after` (o cartão inteiro continua sendo o alvo) e o
ABANDONAR fica por cima dos dois.

Um detalhe de ambiente: `npm install` de pacote novo apaga o que não está no
`package.json`, e o Playwright e o sharp dos roteiros de conferência não estão.
`npm install --no-save playwright sharp` devolve os dois sem sujar o projeto.

## O fim do set é uma cena, e a tela espera por ela

A última bola cai, o mundo arrasta (`IMPACTO.ultimoPonto`), a câmera sai da quadra e
vai até quem jogou, e só então a tela abre — com a pessoa de um lado e os números
do outro. É a única hora em que a câmera pode ir até alguém: ninguém mais mira.

- **O resultado é gravado na HORA da última bola**, e não quando a tela abre. Quem
  fecha a página no meio da festa não perde a partida.
- **A câmera é escolhida por conta** (`anguloDaFesta`, com teste): dentro da zona
  livre, do lado certo da rede, com o adversário aparecendo ao fundo. No ESTÁDIO,
  dois passos a mais e ela estaria atrás das placas.
- Os tempos são de RELÓGIO. O mundo está em câmera lenta nessa hora, e em tempo de
  jogo a tela levaria o triplo pra abrir.
- Qualquer botão pula, mas só depois de `FESTA.daPraPular`: antes disso o clique
  ainda é o de quem tentava salvar a última bola.
- Ao sair da festa, `Arena.recompor` assenta a pose dos dois de uma vez: atrás do
  menu o mundo não anda, e a mistura entre os clipes ficaria parada no meio.

## Tela em pé: a lente do three é vertical, e isso corta a quadra

O `fov` do three é o da ALTURA. Num celular em pé ele deixava 21° de largura, e a
quadra pede uns 58: o atleta saía da tela andando pro lado. Abaixo de
`CAMERA.aspectoMinimo` quem fica parado é o campo HORIZONTAL (`core/lente.ts`), e a
sobra vai pra cima e pra baixo, onde moram o placar e os botões.

Lente mais aberta enxerga mais, inclusive o que não devia: as placas atrás da sua
linha de fundo passaram a cruzar o pé da tela, de costas. `esconderPlacasPerto`
descarta por distância à câmera, no shader. Esconder a malha apagaria o anel todo.

No criador a conta é outra: as opções ficam embaixo e o boneco no que SOBRA, um
tanto que muda de aparelho pra aparelho. `caberNoVao` recebe o vão medido na página
e devolve a lente e a inclinação que põem um corpo exatamente ali.

No navegador do Android, entrar numa partida pede tela cheia e deita
(`ui/telaDeitada.ts`), dentro do gesto do botão. No iPhone não existe esse pedido, e
por isso a tela em pé tem que funcionar.

## Menu que não cabe: cinco jeitos de o CSS esconder isso

- **`min-height: 0` num item de grade zera o piso da linha.** Com `auto` ou
  `minmax(auto, 1fr)` a linha encolhe até sumir e o conteúdo passa POR CIMA do que
  vem embaixo, em vez de a tela rolar. Só quem rola por dentro (AJUSTES) pode ter.
- **A quebra olha a FORMA da janela.** Em pé falta largura e as colunas viram uma;
  deitado falta altura, e uma coluna só viraria um rolo de três telas. Uma quebra
  só por largura trata os dois igual.
- **`position: sticky` num item de grade só anda dentro da própria área.** A carta
  que tinha que acompanhar a lista ficava parada: a lista virou `flex`.
- **O Chrome desconta o `padding` do container no `sticky`.** `bottom: 0` para acima
  da borda, na altura do padding.
- **Um seletor de id ganha da classe dentro do `@media`.** O AMISTOSO continuava na
  coluna do computador porque `#btn-jogar` dizia a coluna.

Ao mexer num menu, olhe em 412×915, 360×640 e 740×360, e no computador em 1366×768.

## Montar personagem: o que o pack escondia

O criador (MEU JOGADOR) e o elenco montam corpo com as peças dos 21 personagens
do pack. Seis coisas que só apareceram medindo:

**`Animation.dispose` não leva canal nem sampler**, e são eles que seguram os
dados. O primeiro preparo tirava as 18 animações que o jogo não usa e o arquivo
continuava com 650 kB: o `prune` não achava nada pra apagar. Canal e sampler
saem na mão, antes da animação (`preparar-corpos.mjs`). As seis animações do
jogo ficam só no arquivo BASE de cada família (`worker`); os outros 19 saem só
com malha e esqueleto.

**A perna da mulher é outra perna.** Coxa de 0,482 m (0,433 no homem), quadril
a 1,00 (0,93), tornozelo a 0,073 (0,097) — mesma altura total. Os números
fixos do homem em `poses.ts` agachavam a mulher com o pé 7 cm acima da areia.
Agora `medirPerna` mede no próprio esqueleto.

**O eixo do joelho na coxa muda de rig pra rig.** No homem é o Z local da coxa
(-Z na esquerda, +Z na direita); na mulher é o +X dos dois lados. A canela é +X
nos dois. A conta não precisa de tabela: o joelho deste rig é uma dobradiça
perfeita (conferido no repouso e na caminhada, nos dois), então o +X da canela
levado pro espaço da coxa É o eixo do joelho na coxa.

**`apontar` herda o giro do PAI, e o ombro da mulher vem girado 87°.** O braço
dela, no repouso, está exatamente onde o do homem está (0° de diferença em
mundo); o que muda é o eixo local do ombro (87°) e do abdômen (8°). Como
`apontar` resolve no espaço do pai, a mulher fazia o gesto certo com o braço
torcido — posição certa, giro errado: a palma do saque saía de lado. O teste da
palma pegou. A saída foi a `referencia` de `montarClipes`: a conta é feita
como se o pai fosse o do homem, e o resultado volta pro esqueleto dela pela
diferença de repouso. O homem não muda nada (sem referência, a conta é a de
sempre), e as torções afinadas nele valem nela. Mudar a convenção pra "a partir
do repouso" teria sido mais limpo e teria mexido 80° no braço do homem — e em
toda pose afinada nele.

**A regra do encaixe é de altura, e só a da canela separa alguma coisa.** A
calça curta da futurista começa a 43 cm; o tênis casual vai até 18. O catálogo
guarda a faixa de altura de cada peça no repouso, e `encaixa` confere de baixo
pra cima com 2 cm de folga. Tronco/calça e cabeça/tronco fecham em todas as
combinações do pack de hoje — continuam conferidos pra uma peça nova não abrir
buraco no pescoço.

**O retrato é um segundo contexto de WebGL, e o aviso de ReadPixels é dele.**
`toBlob` num canvas de WebGL lê os pixels de volta, e o Chrome avisa "GPU
stall due to ReadPixels" — esperado, é uma vez por foto, e fotos são poucas e
guardadas. Renderizar num render target do renderer do jogo evitaria o contexto
extra, mas o render target sai em espaço linear e sem tone mapping, e a foto
teria que ser convertida à mão.

**Duas camisas parecidas em quadra são um defeito de leitura.** Quem joga em casa
fica com a dele, e o visitante troca (`uniformeDeVisitante`). No online as duas
máquinas fazem essa conta com os mesmos dois corpos e chegam na mesma camisa sem
combinar nada pela rede.

E o criador não tem prévia: o boneco é o banhista posado no fundo da quadra em
foco (`Game.cameraDoCriador`), com a câmera do jogo de frente. Ele é a única tela
SEM o véu escuro (`body.veu-livre`): o véu existe pra o texto ler sobre a cena,
mas ali a cena é o assunto, e o escuro por cima apagava a cor que se estava
escolhendo. O texto se segura com sombra e as linhas com vidro próprio. `Banhista.posar`
mexe só no desenho, nunca no `Motor` — fechado o criador, o próximo `update`
devolve o corpo pra onde ele estava.

**Fora da quadra a câmera cai atrás das placas.** A primeira versão punha o
boneco 3 m além da lateral e a câmera 4 m além dele: na praia, bonito; no
ESTÁDIO, a câmera ficava a 11 m da linha — depois das placas (8,5 m) e no meio
da arquibancada. Uma placa cortava o boneco pela cintura e um torcedor tapava
o canto da tela. Conferido só na praia, passou. Agora tudo fica dentro da
quadra (boneco a 4,4 m da rede, câmera na linha de fundo, dentro da zona
livre, na altura dos olhos — na do peito ela via o rosto de baixo), e os dois atletas e a bola daquela quadra somem enquanto o criador
está aberto — o boneco é você, e o seu atleta parado ali seria você duas
vezes. **Cenário novo é mais um lugar onde a câmera do criador tem que caber:
confira os três.**

## "Bug nos pés quando aperto muitas teclas": eram três defeitos

O jogador via o pé torcer e pular apertando várias teclas juntas. Nenhum teste de
pose pegava, porque cada clipe sozinho estava certo. O defeito era a MISTURA
entre eles, e eram três, um em cima do outro:

- **A diagonal mora na fronteira.** Duas teclas, com o corpo encarando a rede,
  dão um andar a ~45° da frente — exatamente a fronteira entre `Run` e
  `Run_Right`. O clipe trocava a cada poucos quadros. Agora há FOLGA: quem já
  está num setor só sai com 15° de sobra (e a corrida só vira caminhada 0,5 m/s
  abaixo do limite). `clipeDoCorpo(estado, anterior)`.
- **O mixer separa o pé da canela.** Ele mistura o giro da canela (esférico) e a
  posição do pé (reta) por caminhos diferentes, e no meio de uma mistura os dois
  se afastam: medido, 37 cm de `Run_Left` pra `Run_Right`. `PesNaCanela`
  (`poses.ts`) prende o pé na ponta da canela depois do mixer, em todo quadro —
  o mesmo vínculo que `pesDoQuadro` já punha nos clipes daqui.
- **O `fadeOut` do three recomeça do peso 1**, e o `reset` de um clipe que
  estava saindo o joga pra 0. Trocando de clipe antes da mistura anterior
  acabar, peso saltava e o pé andava meio metro num quadro. O `Animador` agora
  guarda os pesos do corpo ele mesmo: os outros descem juntos, o atual fica com
  o que eles soltaram, a soma é 1 por construção. (Normalizar depois não serve:
  amplifica o passo justo quando a soma está longe de 1.)

E de um ciclo de andar pro outro, o passo continua em vez de recomeçar — pela
PISADA, e não pela fase crua: os ciclos do pack não começam no mesmo ponto do
passo (o pé esquerdo pisa a 0,59 do `Run` e a 0,12 do `Run_Left`). `medirPassos`
acha a pisada de cada ciclo uma vez por família.

O teste que segura os três é um roteiro de teclas sorteadas com pulos, 20 s nos
dois esqueletos: sapato nunca estica, pesos somam 1, nenhum peso salta mais que
o passo da mistura mais rápida.

## Carregando, ninguém aparece; o sol fica atrás da câmera do criador

**A cápsula no carregamento parecia o boneco antigo voltando.** Os 21 arquivos
levam uns segundos pra chegar, e até lá todo atleta era a cápsula azul — o
jogador perguntou por que ainda havia resquício do modelo velho. Agora, até as
peças chegarem, ninguém tem corpo nenhum; a cápsula só aparece se a carga
FALHAR (`Arena` guarda `undefined` pra "ainda carregando" e `null` pra "não há
modelo").

**O criador olhava contra o sol em uma das quadras.** Com a câmera num lado fixo
da quadra, a orientação da quadra decidia a luz, e numa delas o boneco virava
silhueta. A direção da foto agora sai do sol (`paraOSol`): a câmera fica do
lado dele, um pouco de lado pra luz desenhar o rosto, na meia quadra pra onde
ele aponta — o caminho da câmera ao boneco nunca cruza a rede.

## Juntar as peças: a quantização de cada uma, desfeita num espaço só

Cada peça vem com a malha comprimida numa escala própria (Int16, a quantização
do `preparar-corpos`), e a matriz inversa de cada osso ajustada pra desfazer
essa escala — por isso cada peça tinha o esqueleto dela, e com a inversa de
outra peça a malha saía do tamanho errado. Pra dividir um esqueleto, os
vértices de toda peça vão pro mesmo espaço: o do osso `Root` em repouso, que é
a raiz do corpo (`paraComum = repouso(Root) · inversa(Root) · bindMatrix`). A
inversa de cada osso, nesse espaço, é `inversa · bindMatrix · paraComum⁻¹`.

**O que deixa isso dar certo é medido, não suposto.** Assim normalizadas, as
inversas das 250 peças de cada família concordam osso a osso até 10⁻⁴ (todas
foram ligadas na mesma pose). Três tentativas que NÃO servem, e por quê:

- Comparar com a inversa do repouso da base: a pose de ligação NÃO é o repouso
  — dedos, braços e o quadril (27° de giro) diferem. Dava dezenas de "grupos"
  por peça.
- Achar a escala pelo osso `Hips`: a matriz dele traz o giro de 27° junto. O
  `Root` é escala pura e translação, por isso é a referência.
- Supor que toda peça concorda: hoje concorda, mas uma peça nova ligada noutra
  pose ganha entradas próprias no esqueleto (o mesmo osso, outra inversa —
  `Skeleton` aceita osso repetido), em vez de sair torta.

O teste que segura: o corpo junto deforma IGUAL às peças soltas (a montagem
antiga, refeita no teste), vértice e normal, em seis clipes e quatro corpos.
Pior caso medido: 0,1 µm no vértice e 0,002° na normal (o teste aceita até
0,1 mm e 0,6°, a folga da tolerância de 10⁻⁴). Na tela, comparando o quadro dos
dois builds no mesmo instante de jogo, a diferença são pixels soltos na borda do
atleta distante (o arredondamento mudou de caminho) e nas costuras entre peças,
onde a ordem de desenho mudou: 3 pixels na praia, 1 no criador.

**O pack inteiro usa o mesmo material** (aspereza 0,5, sem metal, dos dois
lados, sem textura), e só a cor muda — um teste confere, porque é isso que
deixa trocar material por cor de vértice sem mudar a imagem. Um arquivo novo
com textura quebra o teste antes de quebrar o corpo.

**A esfera de corte é fixa** (`ESFERA_DO_CORPO`: centro a 1 m dos pés, raio
1,5). O three calcula a de uma malha com pele UMA vez, na pose em que ela
estiver, e nunca mais — um braço esticado depois sai dela e o atleta pisca na
borda da tela. Por isso o corpo era `frustumCulled = false` e ia pra GPU mesmo
do outro lado da praia. Medido nos 21 corpos em todas as clipes: nada passa de
1,15 m do centro. O tombo do mergulho gira a raiz, e a esfera gira junto.

**Converter lê o vetor direto, em Float32Array.** O acessor do three por
componente (`getComponent`, `fromBufferAttribute`) e um `ler` só pra Int16,
Int8 e Uint8 juntos eram lentos; `Float32Array.from` num vetor tipado é pior
ainda (passa pelo iterador). `new Float32Array(v)` copia nativo. A conversão é
uma vez por peça, na primeira vez que um corpo a usa — não na carga.

## A resolução AUTO, e o que ela olha

`core/ResolucaoAutomatica.ts`, lógica pura com teste. É o padrão de quem nunca
mexeu no ajuste; quem escolheu um número fica com ele.

- Decide por janela de meio segundo (e pelo menos cinco quadros), pela
  **mediana** do intervalo: um engasgo sozinho não mexe em nada.
- Só desce quando o gargalo é PIXEL: intervalo longo com o processador ocupado
  menos de 75% dele. Com o processador cheio, menos pixel não ajuda — e o AUTO
  ia descer até 50% à toa.
- Desce rápido (até 20% por vez, pela raiz da razão de tempo: pixel é área) e
  sobe devagar (10% depois de 3 s de folga, uma subida de cada vez).
- A subida que pesa nos 4 s seguintes volta pra onde estava, e a menor escala
  que pesou vira TETO: abaixo dele sobe-se à vontade, nele só depois de uma
  espera que dobra a cada vez que ele pesa de novo (3, 6, 12... até 64 s). Sem
  isso, na fronteira, a imagem piscava de nitidez a cada poucos segundos.
- A janela logo depois de uma DESCIDA não conta (quadros da escala velha ainda
  a caminho); a depois de uma subida conta, porque o que estiver pesando nela é
  a escala nova.
- Intervalo acima de 1 s é aba escondida ou depurador, e zera a janela. Abaixo
  disso conta, mesmo a 4 qps: sem placa de vídeo, o quadro passa de 200 ms e
  mesmo assim é o jogo.

O F3 mostra a escala do momento (`res 70% auto`).

**Trocar o tamanho do canvas APAGA a imagem.** Feita depois do desenho, cada ajuste
do AUTO mostrava um quadro preto — e o jogador via a tela piscar justo quando o
jogo estava pesado. O ajuste só marca (`escalaMudou`); quem aplica é o laço, logo
antes de desenhar.

## Arrancar sem tranco: o que saiu do caminho do quadro

Quatro custos que caíam no meio do menu, de uma vez, quando os corpos chegavam:

- **O shader do corpo** compilava no primeiro quadro em que um corpo aparecia.
  Agora `Game.compilarCorpo` usa `compileAsync` antes de vestir alguém — só
  onde há `KHR_parallel_shader_compile`; sem a extensão, compilar antes seria a
  mesma trava mais cedo (e o three ainda avisa no console). O SwiftShader daqui
  não tem a extensão: o caminho foi conferido fingindo ela no navegador de
  teste, e o número de programas não mudou (o compilado antes é o usado).
- **Vestir a praia inteira** (seis corpos e as animações deles) era uma tarefa
  só. Agora é uma arena por quadro.
- **O retratista** é outro contexto de WebGL, e compilava o corpo de novo
  dentro da primeira foto. Também `compileAsync` antes.
- **O PNG das fotos** era codificado no quadro do jogo (`toDataURL`). Agora é
  `toBlob`: a cópia da imagem é na hora, a codificação fora do quadro.

E um contexto de WebGL a menos no arranque: o `main` criava um só pra perguntar
se havia WebGL; agora a mesma detecção do `gpu.ts` responde.

## Toque e Android: o celular passa pelo mesmo caminho do teclado

O jogo nasceu de teclado e mouse, e o controle de toque **não ganhou um segundo
caminho** pra nenhuma ação. Cada botão da tela aperta uma tecla (`Input.apertar`,
`data-tecla` no HTML), o joystick escreve um eixo que `direcaoDoTeclado` soma ao
WASD, e o dedo na quadra É o botão esquerdo do mouse: posição absoluta pra mira,
encostado pra carregar, arrastado pra girar a câmera na areia. O `Human` não
sabe que existe celular. Um caminho só não diverge.

Coisas que custaram um sintoma cada, ou que custariam:

- **`preventDefault` no `pointerdown` de toque.** Sem ele o navegador fabrica um
  `mousedown` de compatibilidade logo depois, e cada toque conta duas vezes.
- **`opacity: 0` não impede toque.** O HUD some atrás das telas por opacidade;
  os botões de toque, não — `body.tela-aberta #toque-controles` é `display: none`.
  Sem isso, tocar no menu apertaria PULAR invisível embaixo dele.
- **O FORCAR pede três mãos no teclado** (F segurado no instante em que o toque
  solta). No toque ele é o gesto inteiro: aperta E e F, solta o E, e solta o F
  só depois de **dois** `requestAnimationFrame` — o laço do jogo também vive no
  rAF, e um só poderia cair antes dele no mesmo quadro. Medido no navegador: o
  `Human` vê o quadro com E solto e F seguro, e nenhuma tecla fica presa.
- **O modo toque liga por `(pointer: coarse)` no arranque**, e não no primeiro
  toque no canvas: o primeiro toque é no menu, e o jogador entraria na quadra sem
  botão nenhum. Notebook com tela de toque tem ponteiro FINO e só liga ao encostar
  o dedo no jogo.
- **O texto troca por classe** (`.so-teclado` / `.so-toque`), e a regra
  esconde o que não vale em vez de forçar `display` no que vale — um `.so-toque`
  pode ser span, div ou grid.
- **Pointer lock nunca é pedido no toque** (`usandoToque`). No celular não há
  cursor, e o pedido no WebView pode deixar a tela num estado que só o voltar
  desfaz.

O botão VOLTAR do Android **fabrica um Esc** (`src/android.ts`): pausa em quadra,
volta uma tela no menu. No menu principal ele minimiza em vez de fechar, que
perderia a partida pausada.

**Plugin do Capacitor se registra pelo nome, não se importa do pacote.** O
`@capacitor/app` traz a versão web dele por `import()` dinâmico, o bundle sai em
dois `.js`, e o `build:single` recusa — foi o que derrubou o deploy do Pages no
merge do PR #1. `npm test` e `npm run build` passavam; só o arquivo único pegava.
`registerPlugin<AppPlugin>('App')` sem implementação web não tem `import()`. Ao
mexer em dependência, rode também `node scripts/build-single.mjs`: o workflow roda.

O app é Capacitor e não TWA porque o jogo é inteiro local: vai no pacote, roda
sem internet e dispensa o `assetlinks.json` na raiz de um domínio. O build do
app (`--mode android`) sai em `dist-android/` **sem sourcemap** — eram 4 MB
dentro do APK.

## O som é sintetizado, e a bola tem um ouvinte só dela

Não há arquivo de áudio: cada som é uma receita curta de oscilador, ruído e
filtro (`Som.ts`), pela mesma regra de "nenhum asset externo". O objetivo não é
realismo, é DISTINÇÃO — o toque diz "saiu, e com que força" (mais claro quanto
mais rápido, abafado quando queima), o quique diz "caiu", a rede chacoalha, o
apito fecha o ponto. Por baixo deles há um fundo por lugar (`Som.fundo`): mar e vento
na praia, burburinho no ginásio e no estádio, que sobe num rally comprido.

No ponto de jogo a arquibancada bate palma no compasso enquanto alguém segura a
bola, cada vez mais depressa, e cala quando ela sobe (`Game.baterPalmas`). O
silêncio é metade do efeito — e é por ele que a CPU segura um pouco mais antes de
sacar essa bola (`AI.respiroNoPontoDeJogo`).

Quatro decisões que custam um sintoma cada:

- **A bola ganhou `ouvinte`, em vez de um gancho nos `ao...` dela.** Aqueles têm
  dono (partida e arena), e embrulhar um deles morre no primeiro foco — a
  mesma armadilha de "Um evento com dono não serve de gancho". O `ouvinte` é só
  do `Game`, ligado na quadra em foco e desligado nas outras: seis bolas
  batendo ao mesmo tempo na praia virariam granizo.
- **O quique lê a velocidade de CHEGADA, antes do passo refletir ela.** Depois
  do passo ela já aponta pra cima e é menor; e abaixo de `SOM.quiqueMinimo` não
  soa nada, senão a bola rolando no fim vira tamborilar.
- **Limite por tipo de som** (`Limitador`): a bola na malha encosta por vários
  passos seguidos, e cada um avisaria. Tem teste — 30 passos na rede, um som.
- **O navegador nasce mudo.** O `AudioContext` só nasce no primeiro
  toque/tecla, e é suspenso com a aba escondida (no celular, com o app
  minimizado). Volume zero nem toca.

O bip do relógio de saque só toca pra quem está sacando, uma vez por segundo
inteiro nos três últimos (`bipDoSaque`, com teste: lido todo quadro, uma conta
de "faltam menos de três" bipava sessenta vezes por segundo).

A vibração (`VIBRACAO`, ajuste próprio) é só com o dedo, no toque seu e no
ponto contra — curta de propósito. No Android ela precisa da permissão
`VIBRATE` no manifesto; sem ela o `navigator.vibrate` falha calado.

**O tamanho do set é do amistoso** (`Match.pontosParaVencer`, ajuste PARTIDA:
7, 11 ou 15). O circuito e as quadras de bots ficam em 15 — a rampa do circuito
foi medida em sets de 15, e um torneio de sets de 7 vira sorteio. O teto
(`hardCap`) vale como FOLGA além do alvo, e não como número fixo, senão um set de
7 empatado esticaria até 25. Ao sair da quadra, o set volta a 15 para os bots
que assumem.

**Os ajustes salvos são validados contra a lista de cada opção** ao carregar
(`Screens.carregar`): save de antes de uma opção existir, ou mexido à mão, volta
ao padrão naquele campo. Antes só a resolução era conferida.

## Controle, teclas trocadas, dicas: todos entram pelo nome PADRÃO da tecla

O jogo lê ações por um nome só — `KeyE` é tocar, `Space` é pular — em todo
lugar (`Human`, `Game`, botões de toque). Três coisas novas chegam a esse nome
sem que nenhum leitor mude:

- **Troca de teclas** (`core/teclas.ts`): o `Input` TRADUZ a tecla física pro
  nome padrão da ação logo na entrada. A tecla padrão de uma ação que foi pra
  outra vira `null` e não faz mais nada (senão trocar seria duplicar), e dar a
  uma ação a tecla de outra TROCA as duas. O keyup solta o nome que o keydown
  apertou (`fisicas`), mesmo que o mapa tenha mudado no meio. E a reconciliação
  dos modificadores agora só solta o que veio de um Shift FÍSICO — antes ela
  apagava `ShiftLeft` de qualquer origem, e soltaria a câmera lenta do gatilho
  do controle ao primeiro evento de teclado.
- **Controle de videogame** (`core/controleDeJogo.ts`): a Gamepad API não tem
  evento, só estado; `atualizarControle` compara com o quadro anterior e aperta
  a tecla do botão. Nos menus o controle FABRICA teclas pra `Navegacao`, com
  uma exceção que custa caro: **Enter fabricado não aperta botão** — o
  navegador só ativa botão com tecla de verdade —, então o A clica direto no
  botão com foco. Tecla fabricada sobe no mesmo instante em que desce, senão
  fica "segurada" no `Input` pra sempre.
- **Dicas** (`core/dicas.ts`): uma de cada vez, cada uma uma vez só (salvas em
  `volei3d.dicas`), na ordem da urgência. O texto pergunta ao `Game` o nome da
  tecla — uma dica que diz `C` depois de o mergulho ir pro `J` ensina errado. O
  mesmo vale pra legenda: todo `[data-acao]` da página é reescrito na troca.

Para conferir o controle no navegador de teste, troque `navigator.getGamepads`
por uma função que devolve um objeto seu (`addInitScript`) e mude `buttons[i].
pressed` entre quadros — a borda só existe entre duas leituras.

**A tela AJUSTES rola por dentro.** Com as teclas ela passou da altura da tela,
e a linha `minmax(0, 1fr)` da grade transbordava por baixo do rodapé (o VOLTAR
aparecia no meio das teclas). O painel ganhou `overflow-y: auto`.

**O rastro é o que sobrou da ideia de "replay".** Uma repetição de verdade
pediria gravar a pose animada de cada atleta quadro a quadro e reproduzir sem
o `Animador`; o rastro grava só a bola desde o último toque (anel fixo,
sem alocar no laço) e desenha o lance decisivo no intervalo, na cor de quem
bateu. Ele nasce na cena antes do `aquecerShaders`, com uma instância embaixo
da areia — instância é outro programa de shader, e sem isso o primeiro ponto
travaria o quadro.

**A mira do toque fica 48 px acima do dedo** (`miraAcimaDoDedo`): o dedo
cobria o anel justo no ataque da linha de fundo. O arraste da câmera usa a
diferença entre dois pontos, e o deslocamento cancela.

## Online: quem criou a sala É a partida

Modo `online` do `Game`. O ANFITRIÃO roda o jogo de sempre, com um segundo
`Human` no lado `away` cujo `input` é uma `EntradaRemota` (`online/`): ela
responde `isDown`/`wasPressed` com o último `comando` que chegou, e o `Human`
não sabe que o dedo está em outro país. A bola, os toques, as regras e o placar
são só dele.

O VISITANTE **move o próprio corpo**. A primeira versão não simulava nada — dois
`Fantoche` e a bola desenhados das `foto`s, 85 ms atrás — e o veredito de quem
jogou foi "delay gigantesco sobre cada comando": todo passo esperava a ida, a
volta e mais os 85 ms. "Um mundo só, nada pra reconciliar" era verdade e era o
defeito. Hoje são três peças:

- **O corpo é do visitante.** `Game.pilotar` roda o `Motor` do atleta `away` na
  máquina dele (andar, pular, mergulhar, carregar a força), e o comando leva o
  vetor do atleta (`c`, o mesmo de `fotografarAtleta`). O anfitrião aplica com
  `aplicarCorpo` + `motor.prenderNaArea()`. Medido com 75 ms de rede em cada
  sentido: o boneco responde em 4 ms na tela de quem aperta.
- **Teletransporte tem época.** Quando o anfitrião COLOCA o atleta (saque, fim
  de ponto), `Motor.colocacoes` sobe e vai na foto (`A.colocado`). O visitante
  vê o número mudar e encaixa onde mandaram; o anfitrião ignora corpo de comando
  com `cc` velho — senão o corpo de antes da colocação, ainda no fio, desfaria
  ela. Com corpo no comando, `EntradaRemota` não vira os contadores de pulo e
  mergulho em tecla: o `Motor` do anfitrião pularia de novo, no coyote time.
- **A bola é desenhada no FUTURO** (`online/previsao.ts`, `preverBola`): da foto
  mais nova até `relogio.instanteDaChegada` — o instante em que um comando
  mandado agora chega lá —, pela mesma `simularBola` que o anfitrião roda (a
  regra do passo fixo vale aqui também). O erro de previsão some amaciado
  (`ONLINE.amaciarBola`) e salta acima de `saltoDaBola`. Medido: 15 cm de
  mediana entre o que o visitante vê e onde a bola está quando o toque dele
  chega; do jeito antigo eram 168 cm. A batida em si o visitante não prevê, e o
  primeiro quadro depois de uma ainda erra metros.
- **O atraso de desenho é medido, não fixo** (`online/relogio.ts`). O desvio
  entre os relógios segue a foto mais adiantada, a variação de chegada decai
  devagar, e o RTT vem do eco (`tc` no comando, `ec` na foto). O adversário é
  desenhado `1/30 + variacao` atrás, entre `atrasoMinimo` e `atrasoMaximo`.
- **A força é do visitante.** A zona da barra tem 0,18 s, menor que a rede; o
  comando leva a carga (`k`) e o `Human` remoto usa ela em vez da própria.

As cadências (fotos e comandos) descontam o período do acumulador em vez de
zerá-lo: zerando, cada envio esperava o quadro seguinte e 30 por segundo
virava 20.

- **Tudo no fio é espaço LOCAL da quadra** (`online/sincronia.ts`). As duas
  máquinas podem estar em cenários com a quadra em outro lugar do mundo; ponto
  vai por `paraLocal`/`paraMundo`, direção e velocidade por `applyQuaternion`
  — a mesma regra de sempre. O teste de ida e volta usa duas quadras
  diferentes de propósito.
- **Gesto de instante vai como CONTADOR, não como booleano** (`n: [pulos,
  mergulhos, levantamentos]`). Um `Space` que durou menos que o intervalo entre
  dois comandos sumiria inteiro; o contador só cresce, e a primeira mensagem só
  marca a base. Gesto segurado (tocar, forçar) vai como booleano.
- **O protocolo é puro e tem teste** (`online/protocolo.ts`): toda mensagem que
  chega passa por `lerMensagem`, que valida tipo a tipo e grampeia o comando —
  o visitante não consegue mandar o atleta do anfitrião correr a 50 m/s.
- **O servidor não entende o jogo** (`servidor/index.js`). Um Durable Object por
  código de sala, no máximo um anfitrião e um visitante, e ele só repassa. As
  mensagens dele (`chegou`, `saiu`, `cheia`, `semSala`) são as únicas que nascem
  lá. A lista `ORIGENS` é quem impede outra página de usar o servidor.
- **A pausa não para o mundo, e não há câmera lenta.** O mundo é dos dois.
  O laço continua chamando `update` com a pausa aberta.

**O bug que custou mais: `sairDaQuadra` trava o ponteiro.** O visitante nascia
com um jogador local, e a primeira versão chamava `sairDaQuadra()` para tirá-lo
de lá. Isso pede pointer lock (fora da quadra a câmera gira pelo mouse), o
navegador concedia um instante depois, e com o ponteiro travado o `mousemove`
chega com `buttons = 0` — a reconciliação de botões soltava o clique no mesmo
quadro. Sintoma: o visitante clicava e nada carregava. Tirar alguém da quadra
sem ir pra areia é `devolverAoBot()`.

**Pra testar, DOIS navegadores, não duas abas.** Duas abas do mesmo Chromium
dividem o estado do mouse, e a aba de trás recebe `mousemove` fantasma no ponto
do último clique da outra — que parece exatamente o bug de cima. Dois
`chromium.launch()`, o servidor local (`cd servidor && npx wrangler dev --port
8787 --local`) e `?salas=ws://localhost:8787` na URL (só no modo dev).

**Pra medir atraso**, injete a rede no navegador do visitante
(`addInitScript` embrulhando o `WebSocket`: `send` e `onmessage` atrasados por
`setTimeout`) e desligue o desenho (`__VOLEI.render = () => {}`) — no
SwiftShader o quadro sozinho passa de 200 ms e mede ele, não a rede.
`performance.timeOrigin + performance.now()` compara os dois navegadores na
mesma máquina.

**Não verificado:** latência de verdade, na internet (a injetada é constante; a
de verdade varia, e é pra isso que o relógio mede). O servidor está publicado em
`volei3d-salas.okaiquemota.workers.dev`, e a partida de ponta a ponta em dois
navegadores rodou contra ele e contra o local.

## O que NÃO foi verificado

**O controle de videogame de verdade.** Conferido com um controle simulado
(mapeamento "standard"): analógico anda, RT carrega, START pausa com o
CONTINUAR já selecionado, direcional anda no menu, A clica. Controles que o
navegador não reconhece como "standard" podem ter outra ordem de botões.

**O som, ouvido.** Conferido que cada evento chama a receita certa na hora
certa (toque, quique, apito, bip 3-2-1 só no próprio saque, fanfarra no fim) e
que o contexto fica `running` depois do primeiro clique. O timbre e a mixagem
não foram ouvidos por ninguém, nem o fundo de cada lugar nem as palmas: aqui não há
caixa de som. Se o toque estiver alto
demais ou a areia surda demais, os números estão nas receitas de `Som.ts`.

**A tela em pé, a tela cheia e a trava de orientação num celular de verdade.** O que
se viu foi Chromium emulando 412×915, 360×640, 740×360 e 844×390, e o pedido de tela
cheia conferido com as funções do navegador substituídas.

**O controle de toque num celular de verdade, e o APK.** Conferido em Chromium
emulando um Pixel 7 deitado, com toques de verdade pelo CDP: joystick anda pro
lado certo (o sinal na tela, como manda a seção da câmera), dedo na quadra mira e
carrega, PULAR, PAUSA e FORCAR funcionam, nenhuma tecla fica presa. O APK não foi
compilado aqui — baixar o Android SDK exigia aceitar as licenças dele, e isso é
de quem publica. Por isso **não foram vistos**: o botão voltar, a tela cheia
(`MainActivity`), a trava em paisagem, o recorte da câmera frontal, se o voltar
da página de privacidade volta pro jogo, e o desempenho numa GPU de celular (os
tetos de `CELULAR` são conta, não medida).

**O acabamento (GRAFICOS ALTO) numa GPU de verdade.** No SwiftShader o ALTO custa de
40 a 55% a mais de quadro que o BAIXO; numa placa de vídeo a proporção é outra. O AUTO
liga o ALTO em tudo que não é celular nem renderização por software, sem medir: se
uma placa fraca engasgar, quem segura é a resolução AUTO.

**A otimização numa GPU de verdade.** O que se mediu aqui é contagem (167 → 37
desenhos na praia, 82 → 7 malhas de pele, 28 → 7 esqueletos) e imagem (igual).
O ganho em milissegundos de CPU por desenho a menos, a compilação em paralelo
do `compileAsync` e a resolução AUTO numa placa de verdade não foram medidos:
aqui tudo é SwiftShader, sem a extensão de compilação paralela (o caminho foi
conferido fingindo ela). O AUTO foi testado contra uma placa de mentira (tempo
proporcional à área, no compasso de 60 Hz) e, no navegador, só descendo — no
SwiftShader nunca sobra quadro pra ele subir.

**O criador e os retratos numa GPU de verdade.** O criador foi percorrido por
roteiro (trocar família, peças, cores, o aviso do conserto, Q/E, R, arrastar
pra girar, Esc, salvar e recarregar) e em imagem. Quanto a tela de
adversários demora pra preencher as oito fotos numa máquina lenta, e o custo do
segundo contexto de WebGL, não foram medidos fora do SwiftShader. As 21×20
combinações de cabeça e tronco não foram olhadas uma a uma: a regra de encaixe
cobre o vão da canela, não um colarinho atravessando um queixo.

**A interface num jogador de verdade, e numa GPU de verdade.** Conferida em
imagem em 1920×1080, 1600×900, 1366×768, 1280×560 e 800×640, e o teclado foi
percorrido tela a tela por roteiro (setas, Enter, Esc, Q/E, R, o Esc duplo da
pausa). O custo do `backdrop-filter` dos blocos do menu não foi medido numa GPU
real — aqui tudo é software.

**O equilíbrio do elenco, jogando.** O que se mediu no navegador: a ficha entra
inteira no bot (TITO ONDA com 6,86 m/s, 1,08 m de pulo, 0,14 s de reação, as
cores dele e o nome no placar), ele corre de fato a 6,86 em quadra, e voltar ao
amistoso devolve tudo — nome, corpo e dificuldade do menu (a roupa volta a
ser a sorteada da CPU sem nome). O pulo de cada ficha foi medido no `Motor` em teste de Node, e não num
rally, porque o bot só pula pra cortar e sem ninguém devolvendo a bola ele só
saca. Se BIA REDE é mais difícil que KIKO MANCHETE para quem joga, só se sabe
jogando.

**Uma partida de circuito jogada de verdade até o fim.** Este ambiente renderiza
por software a ~1 fps com o estádio e a torcida, então o fluxo foi verificado
forçando o placar (14 a 3 e um ponto) em vez de jogando. O caminho do fim da
partida, o registro, a gravação, a tela de resultado e o recarregar da página
foram exercitados de verdade; a dificuldade da rampa só se sente jogando.


As poses foram conferidas em imagem, no enquadramento da câmera de jogo, e
medidas por sonda — não por olho de animador. Elas **lêem** como o gesto certo à
distância; não são referência anatômica, e a transição entre elas só se julga
jogando. O olhar foi medido num rally entre bots (o rosto fica a 5–15° da bola
na maior parte do tempo, mais logo depois de um saque, quando a bola dispara);
se a cabeça "segue demais" ou "de menos" é gosto, e só se decide jogando.

O equilíbrio da IA contra um humano de verdade. O que se mediu foi um piloto
automático dos dois lados — e ele é mais preciso que qualquer pessoa: não tem
tempo de reação e prevê a queda perfeitamente. Os números provam que o laço da
partida **funciona**, não que a dificuldade está calibrada. Isso só se sente
jogando.
