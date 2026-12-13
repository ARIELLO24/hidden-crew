# Registro de decisões

| ID | Data | Decisão | Motivo | Alternativas |
| --- | --- | --- | --- | --- |
| D-001 | 2026-12-13 | Escopo inicial: etapas 1–2; estética pixel art industrial; hospedagem só local; desktop primeiro. | Respostas do usuário no planejamento. | — |
| D-002 | 2026-12-13 | pnpm 10.34 fixado em `packageManager`. | `corepack enable` sem admin falhou em `Program Files`; pnpm 12 não roda com o corepack 0.33 do Node 22.17. Instalado o shim em `%APPDATA%\npm`. | pnpm 12 com corepack mais novo. |
| D-003 | 2026-12-13 | TypeScript 6.0.3 (não 7.0). | `typescript-eslint` 8.75 aceita `<6.1`. | TS 7 sem lint tipado. |
| D-004 | 2026-12-13 | Phaser 4.3.0. | Versão estável atual; documentação/skills oficiais incluídas no pacote. `textures.generate` foi removido: texturas feitas em canvas e `textures.addCanvas`. | Phaser 3.x (fallback não foi necessário). |
| D-005 | 2026-12-13 | Simulação (`sim/`) no pacote `shared`, não em `apps/server/src/simulation`. | Cliente e servidor precisam da mesma função de movimento (previsão + autoridade). Só regras sem segredo ficam compartilhadas; papéis/vitória ficarão no servidor. | Duplicar a física. |
| D-006 | 2026-12-13 | Mapa autorado por retângulos (salas, corredores, obstáculos) e rasterizado em grid. | Edição simples, validação automática (limites, ids, spawns, terminais) e testes de alcançabilidade. | Editor de tilemap externo (Tiled) — avaliar quando houver mais mapas. |
| D-007 | 2026-12-13 | Arte procedural por código em vez de arquivos PNG. | Licença limpa (100% original), sem assets de terceiros, fácil de recolorir por jogador. Refinamento manual previsto na etapa 6. | Pixel art desenhada à mão em Aseprite. |
| D-008 | 2026-12-13 | Interação via `KeyboardEvent.code` (configurável), movimento via teclas do Phaser. | Tecla salva em `localStorage` validada; WASD/setas/Esc/Tab reservadas. | Tudo via Phaser keyCodes. |
| D-009 | 2026-12-13 | `EventBus` por instância de jogo + ganchos de teste que só se removem se ainda forem os atuais + limpeza no `DESTROY` do jogo. | Corrida real com StrictMode + destruição adiada do Phaser (diálogo de tarefa não fechava sob carga). | Desligar StrictMode (esconderia o problema). |
| D-010 | 2026-12-13 | Canvas em tela cheia com zoom inteiro (`Scale.RESIZE`). | `Scale.FIT` 480×270 deixava faixas pretas em telas 16:10. | ENVELOP (corta mundo). |
| D-011 | 2026-12-13 | Playwright com 2 workers locais. | Cada worker roda WebGL por CPU no headless; 6 workers saturavam o notebook e geravam timeouts. | — |
| D-012 | 2026-12-13 | Terminais de tarefas ainda não implementadas aparecem como "offline". | Mapa já contém os 6 terminais do design; só "Combinar símbolos" é jogável nesta etapa. | Esconder terminais. |
