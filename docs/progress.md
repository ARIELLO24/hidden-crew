# Progresso

## Estado atual — 2026-12-13 — Etapas 1 e 2 concluídas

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
- Nenhum commit foi feito (o repositório foi só inicializado); aguardando autorização.
- `.env.example` ainda não existe: o cliente não usa variáveis. Criar junto com o servidor (etapa 3).
- Sem áudio (etapa 6). Sem minimapa. Sem tutorial interativo (apenas a página "Como jogar").
- Marcador do terminal não muda ao ficar no alcance (o aviso aparece só na HUD).
- Arte procedural: refinar à mão na etapa 6 (canteiros e jardim ainda simples).

### Próximo passo
Etapa 3: `apps/server` (Node + Socket.IO), salas com código, lobby (nomes, cores, pronto, anfitrião),
movimento autoritativo em 20 Hz com previsão/reconciliação e sincronização entre dois navegadores.
Antes: decidir validação de origem/CORS local e limites de sala.
