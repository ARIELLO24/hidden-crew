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
                    ┌───────────────┴──── content/ ───┐      apps/server
                    │ maps/station.json               │      Node + Socket.IO autoritativo (20 Hz),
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
| Transporte | `apps/client/src/network`, `apps/server/src/network` | Socket.IO. Toda mensagem recebida passa por `parseClientMessage` (servidor) ou pelos schemas `ServerMessages` (cliente). |
| Salas e regras | `apps/server/src/{rooms,rules,simulation}` | Estado autoritativo em memória: jogadores, fase, relógios, fila de entradas. |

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

## Multiplayer (etapa 3)

```
 Navegador A                                   Servidor (Node, apps/server)                     Navegador B
 ───────────                                   ────────────────────────────                     ───────────
 teclado → Predictor.substep (60 Hz)                                                             
   └ a cada 3 substeps: player:input {seq,dir} ──► rate limit → Zod → Room.pushInput           
                                                 InputQueue (dup/overflow, orçamento ≤4)        
                                                 tick 20 Hz: applyInputTick (= 3 substeps)       
 Predictor.reconcile(pos, ackSeq)  ◄── game:snapshot (por destinatário) ──►  RemoteInterpolator
   reaplica entradas pendentes          self: posição, ackSeq, time*        visible: id, nome,   (atraso 100 ms)
                                        visible: outros jogadores           cor, posição
 room:state (lobby) ◄──────────── a cada mudança de jogadores/fase ──────────► room:state
```
\* `team`, aliados, tarefas e recargas só aparecem em `self`. `visible` e `beacons` passam pelo filtro de visão.
Mensagens privadas extras: `task:state` (tarefa aberta), `meeting:state` (reunião para todos, com `myVote` só do destinatário e votos abertos só na resolução) e `match:result`
(fim, com papéis revelados).

### Servidor
- `app.ts`: servidor HTTP com `GET /health` (status, uptime, salas, jogadores) e Socket.IO anexado.
- `network/socketServer.ts`: checagem de origem em `allowRequest` (CORS não protege o upgrade WebSocket),
  `maxHttpBufferSize` 4 KB, token buckets por socket e por tipo de evento, contagem de violações (desconecta
  após 40 em 10 s), eventos desconhecidos tratados como violação.
- `rooms/RoomManager.ts`: criação com código único (alfabeto sem caracteres ambíguos), limite de salas, limpeza de
  salas vazias ou ociosas.
- `rooms/Room.ts`: lobby (nomes únicos, cores, pronto, anfitrião com migração), fases validadas por `canTransition`
  (incluindo reunião → resolução → jogo e fim), reconexão (`welcome` reenvia reunião, tarefa aberta e resultado),
  snapshots por destinatário com campo de visão e `step()` por tick.
- `rules/voting.ts`: apuração pura dos votos (maioria, empate, pular, abstenção, votos descartados).
- `rules/match.ts`: estado secreto da partida (papéis, tarefas e sessões abertas, desativações, sinalizadores,
  sabotagens, reuniões de emergência) e a checagem de vitória em ordem fixa. Sem sockets nem fases.
- `simulation/tickLoop.ts`: laço de passo fixo com recuperação (até 5 ticks atrasados). `setInterval(50)` no
  Windows rendia 16,1 ticks/s e fazia a fila de entradas crescer (ver D-014).
- Configuração por ambiente validada com Zod (`config.ts`); `.env` opcional na raiz (`.env.example`).

### Sessão e reconexão
- `room:joined` entrega `playerId` e um token de reconexão de 256 bits; o servidor guarda só o SHA-256 e compara
  com `timingSafeEqual`. O token é trocado a cada uso.
- O cliente guarda `{code, token}` em `sessionStorage` (por aba). Recarregar a aba retoma a sala; outra aba é outro
  jogador. Desconectado, o jogador fica reservado por `RECONNECT_GRACE_MS` (30 s) e depois sai da sala.
- Uma segunda conexão com o mesmo token derruba a anterior (`RECONNECT_FAILED`).

### Cliente
- `network/OnlineSession.ts`: conexão, entrada (criar/entrar/retomar), estado para React via
  `useSyncExternalStore`, `net:ping` a cada 2 s para latência, estimativa do relógio do servidor.
- `network/prediction.ts` e `interpolation.ts`: puros e testados no Node.
- `StationScene` recebe um `WorldNet` opcional: sem ele é o treinamento local; com ele usa previsão, desenha os
  remotos interpolados com nome, marcadores das tarefas do jogador, sinalizadores, escuridão do raio de visão e
  espectadores translúcidos. A cena só emite intenções (`world:interact`, `world:deactivate`); quem envia é a UI.
- `audio/`: `sfx.ts` sintetiza os efeitos (Web Audio, só depois de um gesto do jogador) e `cues.ts` decide, por
  funções puras, qual som tocar a cada mudança de estado.
- `ui/online/`: HUD da partida, reunião e resultado. `OnlineSession` resume o snapshot para a HUD e só notifica o React
  quando algo visível muda (não a cada tick).
