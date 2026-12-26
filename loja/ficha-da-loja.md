# Ficha da loja (Google Play)

O texto que vai no Play Console, e o que ainda falta fazer lá. As imagens desta
pasta saem de `scripts/gerar-icones.mjs`.

## Imagens

| Campo do Console | Arquivo |
|---|---|
| Ícone do app (512×512) | `icone-512.png` |
| Gráfico de recursos (1024×500) | `destaque-1024x500.png` |
| Capturas de tela do celular (2 a 8) | **faltam** — tirar do celular, com o jogo rodando |

As capturas precisam ser do app de verdade. As do navegador de teste daqui saem
sem antialiasing (ver "No harness não há antialiasing" no CLAUDE.md) e ficam piores
que o jogo.

## Nome

Volei 3D

## Descrição curta (até 80 caracteres)

Vôlei de praia 3D: circuito, 29 adversários, bloqueio, largada e SUPER cortada.

## Descrição completa

Vôlei de praia em 3D, um contra um, direto no celular — sem anúncio e sem
cadastro. Só o modo ONLINE precisa de internet.

CIRCUITO: três etapas em escada, municipal, estadual e mundial. Ganhe a taça
para abrir a próxima e suba no ranking.

29 ADVERSÁRIOS, cada um com oito notas que mudam o jeito de jogar: tem quem
corre mais, quem pula mais, quem saca forte e quem não erra passe.

O TOQUE TEM TEMPO: um anel fecha em volta da bola e fica dourado na hora certa de
bater. A força tem uma zona perto do fim — solte ali e a cortada sai forte e reta.

BLOQUEIE na rede, LARGUE por cima do bloqueio, saque VIAGEM e MERGULHE na bola que os
pés não alcançam. Jogue bem e encha a SUPER: a próxima cortada sai pegando fogo.

CÂMERA LENTA para ler a jogada no momento decisivo.

O JOGO ANOITECE: a partida começa no fim da tarde e termina debaixo do refletor.

PARTIDA RÁPIDA: amistoso até 7, 11 ou 15 pontos, do jeito que der tempo.

MEU JOGADOR: monte o seu atleta com cabeça, tronco, pernas, pés e cores.

Três cenários: a praia com várias quadras, o ginásio e o estádio, todos com torcida.

Controles de toque: joystick para correr, toque na quadra para mirar e segure
para carregar o ataque.

Créditos: cenário GINÁSIO "Volleyball court" de Konstantin e cenário ESTÁDIO
"Low Poly Football Stadium" de ismeteren07, ambos sob CC BY 4.0. Personagens
de Quaternius (CC0). Fontes Barlow sob SIL Open Font License.

## Categoria e classificação

- Categoria: Jogos › Esportes
- Classificação indicativa (questionário IARC): sem violência, sem conteúdo
  sexual, sem compras, sem interação entre usuários — deve sair **Livre**.
- Anúncios: **não contém**.

## Segurança dos dados

Com o modo ONLINE, o app passa a **transmitir** dados, e o formulário tem que
dizer isso. O que ele guarda (ajustes, progresso, aparência do jogador) continua
só no armazenamento local. Na partida online, o servidor de salas repassa ao
outro jogador o código da sala, a aparência do jogador, os comandos e as
posições — sem gravar nada, sem conta e sem nome. Respostas sugeridas:

- **Coleta dados?** Pela definição do Google, dado que só passa pelo servidor
  em trânsito e não é guardado ("processado de forma efêmera") pode ser
  declarado como **não coletado**. Se preferir declarar, a categoria é
  *Atividade no app → Outras ações do usuário*, finalidade *Funcionalidade do
  app*, não compartilhada, opcional (só no modo ONLINE).
- **Os dados são criptografados em trânsito?** **Sim** (`wss://`, TLS).
- **Pode pedir exclusão?** Não há o que excluir: nada é guardado.

A política diz o mesmo:

- URL da política de privacidade: `https://okaiquemota.github.io/volei3d/privacidade.html`
  (vale depois que o GitHub Pages publicar esta versão — ver abaixo).

Se um dia entrar ranking online, chat, anúncio ou analytics, a política
(`public/privacidade.html`) e este formulário mudam juntos.

**Classificação indicativa:** o questionário pergunta se usuários interagem. No
ONLINE eles jogam juntos, mas não trocam texto, voz nem imagem — só a partida.
Responda "sim, usuários interagem" e "não compartilham conteúdo".

## Antes de enviar

1. **Personagens que são gente de verdade.** STEFANY HALLAL, KAIQUE MOTA,
   SUNLESS e KHASTWAY vieram pela Ficha da Galera, para um projeto pessoal.
   Numa loja pública, peça o ok de cada um. **ROSAMARIA** é também o nome de uma
   jogadora olímpica de vôlei — trocar o nome evita a política de falsificação
   de identidade.
2. **`appId`** (`io.github.okaiquemota.volei3d`, em `capacitor.config.ts`) não
   muda depois do primeiro envio. Se quiser outro, troque antes.
3. **GitHub Pages.** O workflow `pages.yml` publica a partir da branch padrão
   (`claude/friendly-einstein-m5n1tm`). A política só existe na URL acima depois
   que este trabalho for mesclado nela.
4. **Conta pessoal nova**: teste fechado com 12 testadores por 14 dias seguidos
   antes de liberar a produção.

## Gerar o pacote (.aab)

Precisa do Android Studio (traz o SDK e o Java):

```
npm run build:android      # build web sem sourcemap + cap sync
npx cap open android       # abre o projeto no Android Studio
```

No Android Studio: **Build › Generate Signed App Bundle**, crie a chave de
upload (guarde o `.jks` e a senha fora do repositório — perder a chave trava as
atualizações) e envie o `.aab` gerado no Play Console. A cada versão nova, suba
`versionCode` (e `versionName`) em `android/app/build.gradle`.
