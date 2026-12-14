# Progresso

## Estado atual — 2026-12-13 — Etapa 3 concluída (aguardando revisão e autorização de commit)

### Concluído
- `apps/server`: Node + Socket.IO autoritativo, `/health`, configuração por ambiente validada, logs JSON sem segredos.
- Salas por código de 6 caracteres, lobby com nomes únicos, 10 cores com emblema, pronto, anfitrião (com migração),
  contagem, início, encerrar partida e sair.
- Movimento autoritativo em 20 Hz com previsão e reconciliação no cliente e interpolação dos remotos.
- Segurança: origem verificada no handshake, schemas estritos, limites por tipo de evento, fila de entradas com orçamento
  (anti-speedhack), desconexão por violações repetidas, token de reconexão com hash e rotação.
- Reconexão: recarregar a aba retoma a sala; 30 s de tolerância; sessão duplicada derruba a anterior.
- Interface online: formulário de entrada, painel da sala, avisos, banner de reconexão, latência.
- Correção do laço do servidor no Windows (D-014).
- E2E com Chromium + Firefox na mesma sala; medição de banda.

### Arquivos alterados/criados
`apps/server/**` (novo), `apps/client/src/network/**` (novo), `apps/client/src/ui/{OnlineEntry,OnlineView,LobbyPanel,Emblem}.tsx`
(novos), `apps/client/src/{App.tsx,styles.css,state/bus.ts,game/createGame.ts,game/scenes/StationScene.ts,ui/MainMenu.tsx,ui/HowToPlay.tsx}`,
`apps/client/{vite.config.ts,test/network.test.ts}`, `packages/shared/src/{config,protocol/*,sim/movement.ts}`,
`packages/shared/test/{movement,protocol}.test.ts`, `tests/e2e/{crossbrowser.spec.ts,multiplayer.spec.ts,online.ts,menu.spec.ts,helpers.ts}`,
`playwright.config.ts`, `package.json`, `pnpm-lock.yaml`, `.env.example`, `docs/**`, `README.md`.

### Resultados reais
Ver `docs/testing.md`: lint e typecheck limpos, 84 unidades, build OK, 25/25 E2E (duas execuções completas seguidas).

### Pendências conhecidas
- Commit da etapa 3 no branch `etapa-3-multiplayer` aguardando autorização.
- Papéis, tarefas online, sabotagens, reuniões e votação: etapas 4–5.
- Derrubar sessão duplicada (mesmo token em outra conexão) está implementado mas sem teste automatizado.
- Snapshots enviam todos os jogadores (sem campo de visão ainda); posições sem arredondamento (até 1,5 KB por
  snapshot com 10 jogadores). Otimizar quando houver campo de visão (etapa 4).
- Partidas vivem em memória: reiniciar o servidor encerra todas.
- Sem HTTPS/WSS local; obrigatório no deploy (etapa 7).

### Próximo passo
Etapa 4: papéis privados atribuídos pelo servidor, tarefas validadas no servidor (os 3 minigames), sabotagens
fictícias, desativação não gráfica e reuniões.

## Etapas 1 e 2 — 2026-12-13

### Concluído
- Planejamento aprovado (estética pixel art industrial; local; etapas 1–2; desktop).
- Monorepo pnpm: `apps/client`, `packages/shared`, `content`.
- Contratos Zod de todas as mensagens previstas (join/create, ready, color, start, input, interact, task action,
  meeting call/phrase, vote, reconnect; joined, room state, snapshot por destinatário, erro) e máquina de fases.
- Mapa original "Estação Ferrugem-7" (64×46 tiles, 6 áreas, 14 corredores, 26 obstáculos, 5 portas, 10 spawns, 6 terminais).
- Movimento com colisão AABB pura e passo fixo; câmera; ordenação por profundidade; animação em 4 direções.
- Tarefa "Combinar símbolos" jogável; 2 tipos adicionais aparecem como terminais offline.
- Menu, Como jogar, Configurações (tecla de interação, reduzir movimento), HUD, pausa, resumo do treinamento.
- Arte procedural original; docs de arquitetura, decisões, design, testes e assets.

### Arquivos principais
`packages/shared/src/**`, `packages/shared/test/**`, `content/maps/station.json`, `content/tasks/tasks.json`,
`apps/client/src/**`, `tests/e2e/**`, `playwright.config.ts`, `vitest.config.ts`, `eslint.config.js`, `docs/**`.

### Resultados reais
Ver `docs/testing.md` (lint, typecheck, 39 unidades, build, 22 E2E, FPS).

### Pendências conhecidas
- (Resolvido) Commit inicial `6b4e224` feito após autorização.
- Sem áudio (etapa 6). Sem minimapa. Sem tutorial interativo (apenas a página "Como jogar").
- Marcador do terminal não muda ao ficar no alcance (o aviso aparece só na HUD).
- Arte procedural: refinar à mão na etapa 6 (canteiros e jardim ainda simples).

### Próximo passo
Etapa 3: `apps/server` (Node + Socket.IO), salas com código, lobby (nomes, cores, pronto, anfitrião),
movimento autoritativo em 20 Hz com previsão/reconciliação e sincronização entre dois navegadores.
Antes: decidir validação de origem/CORS local e limites de sala.
