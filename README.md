# Hidden Crew

Jogo **original** de dedução social 2D para navegador, ambientado na Estação Ferrugem-7, em órbita baixa. Inspirado no
gênero de dedução social, sem copiar personagens, mapas, sons, código ou interfaces de outros jogos. "Hidden Crew" é um
nome provisório.

> **Estado:** protótipo, etapas 1 e 2 de 7. Já funcionam o treinamento local (mapa completo, movimento, colisões,
> câmera e a tarefa "Combinar símbolos"), os menus e as configurações. O multiplayer ainda não existe (etapa 3).

## Executar localmente

Requisitos: Node 22+ e pnpm 10 (o projeto fixa `pnpm@10.34.10` via `packageManager`; com corepack: `corepack enable`).

```bash
pnpm install
pnpm dev            # http://127.0.0.1:5173
```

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
| 1–8 | Teclado de glifos na tarefa |
| Esc | Fechar tarefa / pausar |

## Arquitetura

```
apps/client      React (menus, HUD, tarefas) + Phaser 4 (mundo 2D)
packages/shared  regras puras (mapa, colisão, movimento, tarefas) + contratos Zod + máquina de fases
content          mapa e catálogo de tarefas em JSON, validados na carga
apps/server      etapa 3 — Node + Socket.IO autoritativo reutilizando shared
```

O cliente só envia **intenções** (direção, interação, ação de tarefa); todas as mensagens têm schema estrito para
que o servidor rejeite campos como `role` ou `done`. A mesma função `stepMovement` servirá para a previsão no cliente e
para a autoridade no servidor. Detalhes em [`docs/architecture.md`](docs/architecture.md) e decisões em
[`docs/decisions.md`](docs/decisions.md).

Stack: TypeScript 6 (strict), pnpm workspaces, React 19, Vite 8, Phaser 4.3, Zod 4, Vitest 5, Playwright 1.66.

## Arte

Todo o visual é original e **gerado por código** (tiles, props, tripulantes em 10 cores com emblemas de forma
distintos e glifos SVG). Nenhum asset de terceiros. Ver [`docs/assets.md`](docs/assets.md).

## Testes

Resultados reais registrados em [`docs/testing.md`](docs/testing.md): 39 testes unitários (incluindo um teste que
faz o personagem andar com a física real do spawn até cada terminal) e 22 testes E2E em Chromium e Firefox.
FPS medido no build de produção: ~60 em um notebook com Intel Iris Xe.

## Limitações conhecidas

- Sem multiplayer, papéis, reuniões e votação ainda (etapas 3–5).
- Sem áudio e sem controles de toque; no celular só os menus são utilizáveis.
- Sem deploy público. Quando houver, o MVP em memória perderá partidas se o servidor reiniciar.

## Como foi feito

Desenvolvido com Vibe Coding: um agente de IA (Claude Code) implementou o código a partir de um documento de
instruções (`CLAUDE.md`) e de decisões tomadas pelo responsável pelo projeto (estética, escopo, hospedagem e
dispositivos), com testes automatizados como harness de verificação. Revisão humana, screenshots e vídeo de partida
ainda vão ser adicionados.
