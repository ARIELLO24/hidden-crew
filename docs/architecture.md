# Arquitetura

## Visão geral

```
                    ┌──────────────────────────── apps/client ────────────────────────────┐
                    │  React (menus, HUD, tarefas)  ◄── EventBus tipado ──►  Phaser 4      │
                    │  ui/  state/                                          game/          │
                    └───────────────┬──────────────────────────────────────────┬──────────┘
                                    │ importa                                  │ importa
                    ┌───────────────▼──────────────── packages/shared ────────▼──────────┐
                    │  config/   constantes (tile, 20 Hz, velocidade, hitbox)              │
                    │  sim/      mapa compilado, colisão, movimento, RNG  (puro, sem DOM)  │
                    │  tasks/    lógica dos minigames, catálogo, sessão de tarefa          │
                    │  protocol/ contratos Zod cliente↔servidor, máquina de fases          │
                    └───────────────▲─────────────────────────────────────────────────────┘
                                    │ valida
                    ┌───────────────┴──── content/ ───┐      apps/server  (etapa 3, ainda não existe)
                    │ maps/station.json               │      Node + Socket.IO autoritativo,
                    │ tasks/tasks.json                │      reutilizando sim/ e protocol/
                    └─────────────────────────────────┘
```

## Camadas

| Camada | Onde | Regra |
| --- | --- | --- |
| Conteúdo | `content/` | JSON declarativo. Validado por `compileMap` e `parseTaskCatalog` na carga. |
| Regras puras | `packages/shared/src/{sim,tasks}` | Sem DOM, Phaser, React ou rede (garantido por regra do ESLint). Determinístico, testado no Node. |
| Contratos | `packages/shared/src/protocol` | Schemas Zod `.strict()` para toda mensagem. O servidor vai validar tudo por `parseClientMessage`. |
| Apresentação | `apps/client/src/game` | Phaser: render, câmera, entrada. Chama `stepMovement` do shared; não tem regra própria de colisão. |
| Interface | `apps/client/src/ui`, `state` | React: menus, HUD, minigames, configurações. |
| Transporte | `apps/client/src/network`, `apps/server` | Etapa 3. |

## Fluxo de um quadro (treinamento local)

1. `StationScene.update` lê o teclado → `InputDir` discreto (-1/0/1 por eixo).
2. Acumulador de passo fixo (1/60 s) chama `stepMovement(map, pos, dir, dt)`, a mesma função que o servidor usará.
3. Sprite e profundidade (ordenação por Y) são atualizados; animação de caminhada escolhe a direção.
4. `roomAt` e `nearestInteractable` atualizam a HUD via `EventBus` apenas quando o valor muda.

## Comunicação Phaser ↔ React

`EventBus<GameEvents>` em `apps/client/src/state/bus.ts`. Um barramento **por instância de jogo**: o
`game.destroy()` do Phaser só acontece no quadro seguinte, e no StrictMode o React monta o efeito duas vezes;
com barramento compartilhado, a instância em destruição podia emitir eventos para a UI viva (bug real
encontrado nos testes E2E, ver `decisions.md` D-009).

## Renderização

- Arte 100% procedural em canvas (`game/art/`), sem arquivos de imagem. O mapa inteiro vira uma textura
  (1024×736); props e personagens são texturas separadas para ordenação por profundidade.
- `pixelArt: true`, `Scale.RESIZE` e zoom inteiro da câmera escolhido por `pixelZoomFor` para manter ~270px
  de altura de mundo visível em qualquer monitor (campo de visão parecido entre jogadores).

## Preparação para o multiplayer (etapa 3)

- Servidor autoritativo em 20 Hz executando `stepMovement` a partir de `player:input` com `seq`.
- Cliente prevê localmente com a mesma função e reconcilia com `self.ackSeq` do snapshot.
- Snapshots por destinatário: `self` (privado, inclui time) + `visible` (sem papel nem tarefas).
