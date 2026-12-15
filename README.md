# Hidden Crew

Jogo **original** de dedução social 2D para navegador, ambientado na Estação Ferrugem-7, em órbita baixa. Inspirado no
gênero de dedução social, sem copiar personagens, mapas, sons, código ou interfaces de outros jogos. "Hidden Crew" é um
nome provisório.

> **Estado:** protótipo, etapa 7 de 7. Funcionam o treinamento local com tutorial (mapa completo e as 3 tarefas) e o
> multiplayer local: salas por código, lobby, papéis privados sorteados pelo servidor, tarefas validadas no servidor,
> desativação, campo de visão, sabotagens fictícias, reuniões com frases predefinidas, votação, condições de vitória e
> revanche. Efeitos sonoros originais sintetizados no navegador. **Demonstração:** https://hidden-crew.vercel.app (servidor no Render, plano gratuito: se estiver parado, a primeira sala leva ~1 min para abrir).

![Trecho de uma partida: papel revelado, tripulantes andando pelo Átrio, votação e vitória da tripulação](docs/media/partida.gif)

[Vídeo completo de uma partida (32 s, WebM)](docs/media/partida.webm), do lobby ao resultado.

| | |
| --- | --- |
| ![Menu inicial com os tripulantes](docs/media/menu.png) | ![Lobby com quatro jogadores e código da sala](docs/media/lobby.png) |
| Menu inicial | Lobby: código da sala, cores e estado de pronto |
| ![Treinamento com o cartão do tutorial](docs/media/treinamento.png) | ![Jardim Orbital com canteiros e terminal](docs/media/jardim.png) |
| Treinamento com tutorial | Jardim Orbital |
| ![Tarefa de combinar símbolos aberta](docs/media/tarefa.png) | ![Papel revelado no início da partida](docs/media/papel.png) |
| Tarefa: combinar símbolos | Papel revelado só para o próprio jogador |
| ![Partida com campo de visão e lista de tarefas](docs/media/partida.png) | ![Reunião de emergência com frases predefinidas](docs/media/reuniao.png) |
| Partida: campo de visão e tarefas da tripulação | Reunião com frases predefinidas |
| ![Votação em andamento](docs/media/votacao.png) | ![Resultado com papéis revelados](docs/media/resultado.png) |
| Votação | Resultado com os papéis revelados |

### No celular

Joystick à esquerda e botão **Usar** à direita aparecem sozinhos em telas de toque (celular deitado).

![No celular: andando com o joystick até o terminal, tocando em Usar, resolvendo a tarefa e votando numa partida online](docs/media/celular.gif)

[Vídeo completo no celular (33 s, WebM)](docs/media/celular.webm): treinamento com tarefa e uma partida online até a vitória.

| | | |
| --- | --- | --- |
| ![Treinamento no celular com joystick, botão Usar e tutorial de toque](docs/media/celular-treinamento.png) | ![Tarefa de combinar símbolos aberta no celular](docs/media/celular-tarefa.png) | ![Partida online no celular com campo de visão e controles de toque](docs/media/celular-partida.png) |
| Treinamento com tutorial de toque | Tarefa no celular | Partida online |

Imagens e vídeo capturados de partidas reais (local, um navegador e três bots que falam o protocolo do jogo; o celular
é um Pixel 7 emulado pelo Playwright) com
`pnpm media`, que regrava tudo em `docs/media/`.

## Executar localmente

Requisitos: Node 22+ e pnpm 10 (o projeto fixa `pnpm@10.34.10` via `packageManager`; com corepack: `corepack enable`).

```bash
pnpm install
pnpm dev            # cliente em http://127.0.0.1:5173 + servidor de jogo em http://127.0.0.1:3001
```

Também dá para subir separado: `pnpm dev:client` e `pnpm dev:server`. Para jogar online na mesma máquina, abra duas
abas (ou dois navegadores): uma cria a sala, a outra entra com o código. Cada aba é um jogador; recarregar a aba
retoma a sala por até 30 s.

Configuração opcional: copie `.env.example` para `.env` na raiz. Variáveis principais:

| Variável | Padrão | Uso |
| --- | --- | --- |
| `PORT` / `HOST` | `3001` / `127.0.0.1` | Servidor de jogo |
| `ALLOWED_ORIGINS` | `http://127.0.0.1:5173,http://localhost:5173` | Origens aceitas no handshake (lista separada por vírgula) |
| `MIN_PLAYERS_TO_START` | `4` | Use `2` para testar com dois navegadores (com 2, a partida termina na hora por paridade) |
| `MEETING_MS` / `VOTING_MS` | `30000` / `30000` | Duração da discussão e da votação nas reuniões |
| `MAX_ROOMS`, `MAX_PLAYERS_PER_ROOM` | `50`, `10` | Limites |
| `VITE_SERVER_URL` | `http://127.0.0.1:3001` | URL do servidor usada pelo cliente |

Saúde do servidor: `GET http://127.0.0.1:3001/health`. Produção local: `pnpm build` e
`pnpm --filter @hidden-crew/server start`. Em produção é obrigatório HTTPS/WSS e configurar `ALLOWED_ORIGINS`.

Qualidade:

```bash
pnpm check          # lint + typecheck + testes unitários + build
pnpm exec playwright install chromium firefox   # uma vez
pnpm test:e2e       # Playwright em Chromium e Firefox
```

## Controles

| Tecla | Ação |
| --- | --- |
| WASD ou setas | Mover |
| E (configurável) | Usar terminal |
| Q | Desativar (só infiltrados, alvo próximo) |
| 1–8 | Teclado de glifos (combinar símbolos) |
| 1–5 | Cartões (calibração) |
| Setas + Enter | Ajustar e travar a onda (frequências) |
| Esc | Fechar tarefa / pausar / menu da partida |

No celular e no tablet aparecem um joystick (esquerda) e o botão **Usar** (direita); infiltrados usam os botões de
ação que já ficam na tela. Em Configurações: controles de toque (automático, sempre ou nunca), volume, silenciar,
tecla de interação e redução de movimento.

## Arquitetura

```
apps/client      React (menus, HUD, tarefas) + Phaser 4 (mundo 2D)
packages/shared  regras puras (mapa, colisão, movimento, tarefas) + contratos Zod + máquina de fases
content          mapa e catálogo de tarefas em JSON, validados na carga
apps/server      Node + Socket.IO autoritativo (20 Hz), salas em memória, reutilizando shared
```

O cliente só envia **intenções** (direção, interação, ação de tarefa); todas as mensagens têm schema estrito para
que o servidor rejeite campos como `role` ou `done`. A mesma função de movimento roda na previsão do cliente e na autoridade do
servidor; o cliente reconcilia com a posição confirmada e interpola os outros jogadores com 100 ms de atraso. Detalhes em [`docs/architecture.md`](docs/architecture.md) e decisões em
[`docs/decisions.md`](docs/decisions.md).

Stack: TypeScript 6 (strict), pnpm workspaces, React 19, Vite 8, Phaser 4.3, Node 22, Socket.IO 4.8, Zod 4, Vitest 5,
Playwright 1.66.

## Arte

Todo o visual é original e **gerado por código** (tiles, props, tripulantes em 10 cores com emblemas de forma
distintos e glifos SVG). Os 13 efeitos sonoros são sintetizados em tempo real com Web Audio, sem arquivos de áudio.
Nenhum asset de terceiros. Ver [`docs/assets.md`](docs/assets.md).

## Testes

Resultados reais registrados em [`docs/testing.md`](docs/testing.md): 142 testes unitários e de integração (incluindo
um servidor Socket.IO real) e 37 testes E2E em Chromium e Firefox, um deles com os dois navegadores na mesma sala e
outro com uma partida de 4 (navegador + 3 bots). Auditoria automática de acessibilidade (axe-core, WCAG 2.1 A/AA) sem
violações nas telas de menu, treinamento, tarefas, lobby, votação e resultado. Em partida, ~25 KB/s de download por
cliente com 10 jogadores; ~60 FPS com GPU integrada (Intel Iris Xe), ~44 FPS em renderização por software.

## Limitações conhecidas

- Online só testado na mesma máquina.
- Balanceamento (visão, recargas, prazos) é inicial e ainda não foi testado com pessoas.
- Controles de toque testados só em emulação (Pixel 7 deitado no Chromium do Playwright), ainda não em aparelho real.
  Em pé, a tela fica apertada: o jogo é pensado para o celular deitado. No celular deitado a câmera mostra um pedaço menor da estação
  que no computador.
- Em máquinas sem aceleração gráfica a partida online fica em ~44 FPS.
- As salas vivem em memória: reiniciar o servidor encerra todas as partidas. No plano gratuito do Render o servidor dorme
  após 15 min parado e leva ~1 min para acordar.

## Deploy

Cliente estático na Vercel e servidor Socket.IO no Render, ambos em planos gratuitos. Configuração em `vercel.json` e
`render.yaml`; passo a passo, variáveis e limitações em [docs/deploy.md](docs/deploy.md).

## Como foi feito

Desenvolvido com Vibe Coding: um agente de IA (Claude Code) implementou o código a partir de um documento de
instruções (`CLAUDE.md`) e de decisões tomadas pelo responsável pelo projeto (estética, escopo, hospedagem e
dispositivos), com testes automatizados como harness de verificação.
