# Hidden Crew

Jogo **original** de dedução social 2D para navegador, ambientado na Estação Ferrugem-7, em órbita baixa. Inspirado no
gênero de dedução social, sem copiar personagens, mapas, sons, código ou interfaces de outros jogos. "Hidden Crew" é um
nome provisório.

> **Estado:** protótipo, etapa 4 de 7. Funcionam o treinamento local (mapa completo e as 3 tarefas) e o multiplayer
> local: salas por código, lobby, papéis privados sorteados pelo servidor, tarefas validadas no servidor, desativação,
> campo de visão, sabotagens fictícias, reuniões com frases predefinidas e condições de vitória. Votação e revanche vêm
> na etapa 5.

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
| `MEETING_MS` | `30000` | Duração da discussão nas reuniões |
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
distintos e glifos SVG). Nenhum asset de terceiros. Ver [`docs/assets.md`](docs/assets.md).

## Testes

Resultados reais registrados em [`docs/testing.md`](docs/testing.md): 120 testes unitários e de integração (incluindo
um servidor Socket.IO real) e 27 testes E2E, um deles com Chromium e Firefox na mesma sala e outro com uma partida de
4 (navegador + 3 bots). Banda medida na etapa 3: ~28 KB/s de download por cliente com 10 jogadores. FPS medido no build de
produção (etapa 2): ~60 em um notebook com Intel Iris Xe.

## Limitações conhecidas

- Sem votação nem revanche ainda (etapa 5); a reunião termina sem remover ninguém. Online só testado na mesma máquina.
- Balanceamento (visão, recargas, prazos) é inicial e ainda não foi testado com pessoas.
- Sem áudio e sem controles de toque; no celular só os menus são utilizáveis.
- Sem deploy público. As salas vivem em memória: reiniciar o servidor encerra todas as partidas.

## Como foi feito

Desenvolvido com Vibe Coding: um agente de IA (Claude Code) implementou o código a partir de um documento de
instruções (`CLAUDE.md`) e de decisões tomadas pelo responsável pelo projeto (estética, escopo, hospedagem e
dispositivos), com testes automatizados como harness de verificação. Revisão humana, screenshots e vídeo de partida
ainda vão ser adicionados.
