# Testes

## Comandos

| Comando | O que roda |
| --- | --- |
| `pnpm lint` | ESLint (TS, React Hooks, regra que impede DOM/Phaser/React em `packages/shared`). |
| `pnpm typecheck` | `tsc` em `shared` e `client` (strict, `noUncheckedIndexedAccess`). |
| `pnpm test` | Vitest: unidades do `shared`. |
| `pnpm build` | Build de produção do cliente. |
| `pnpm check` | Os quatro acima em sequência. |
| `pnpm test:e2e` | Playwright em Chromium e Firefox (sobe o Vite sozinho). Na primeira vez: `pnpm exec playwright install chromium firefox`. |

## Resultados registrados — 2026-12-13

Ambiente: Windows 11, Node 22.17.1, i7-1255U, 13 GB RAM, Intel Iris Xe.

| Verificação | Resultado |
| --- | --- |
| Lint | Sem erros |
| Typecheck | Sem erros (shared e client) |
| Vitest | 4 arquivos, **39/39** passando |
| Build | OK. `phaser` 1,55 MB (413 kB gzip); app 356 kB (111 kB gzip); CSS 10,7 kB |
| Playwright | **22/22** passando (11 Chromium + 11 Firefox), 2 workers, ~1,5 min. 3 execuções seguidas sem falhas com 2 workers. Com o padrão de 6 workers houve timeouts por saturação de CPU (ver D-011). |
| Ganchos de teste no build de produção | Ausentes (`grep __hiddenCrew dist/assets/*.js` sem resultado) |

### Cobertura das unidades
- **Mapa**: compila; contém as 6 áreas; spawns livres e distintos; tudo alcançável; nenhum bolsão de piso isolado;
  **para cada terminal, o personagem anda do spawn até ele usando a física real** e consegue interagir; mapas
  inválidos são rejeitados (spawn em parede, terminal fora de obstáculo, ids duplicados, sala inexistente, fora dos limites, esquema).
- **Movimento**: velocidade, diagonal normalizada, parada encostada na parede, deslizar na parede, colisão com props,
  dt limitado (sem atravessar parede após travamento), entradas nulas/negativas.
- **Combinar símbolos**: determinismo por semente, glifos distintos, teclado completo, conclusão, erro zera, entradas
  após concluir/cancelar ignoradas, validação de resposta, duração mínima plausível.
- **Protocolo**: mensagens válidas; rejeição de campos extras (ex.: `role`, `pos`, `done`), direção fora de -1..1,
  `seq` negativo/NaN/fracionário, código de sala ambíguo, nome longo/vazio/com HTML, voto em id inválido, frase fora
  da lista, eventos desconhecidos (incluindo `toString`).
- **Fases**: ciclo previsto válido; atalhos bloqueados; movimento só em `PLAYING`.

### Cobertura E2E
Menu sem erros de console; botões online desativados; "Como jogar" com Esc; troca de tecla de interação (rejeita
reservada, persiste após recarregar, funciona no jogo); sem overflow horizontal em 375 e 768 px; movimento com WASD e
setas; parada na parede norte do Átrio; tarefa abre, bloqueia movimento, erro zera, conclui e marca o terminal;
Esc fecha tarefa sem concluir; terminal offline não abre; treinamento completo → resumo → menu; pausa bloqueia
movimento e sai para o menu.

## Desempenho (build de produção, `vite preview`, 1366×768, andando por 5 s)

| Navegador | Renderizador | FPS (rAF) |
| --- | --- | --- |
| Chromium headless com GPU | ANGLE D3D11, Intel Iris Xe | 60,2 |
| Chromium headless padrão | SwiftShader (software) | 56,9 |
| Firefox headless | ANGLE D3D11, Intel | 59,9 |

Meta de 60 FPS atingida nessas condições. Não é garantia para outros hardwares; repetir ao adicionar
jogadores remotos, iluminação e campo de visão.

## Não verificado ainda
- Lighthouse/auditoria automática de acessibilidade (axe) — previsto para a etapa 6.
- Leitores de tela reais (NVDA/VoiceOver).
- Navegadores reais com perfis do usuário (apenas Playwright headless).
- Mobile: apenas o menu foi checado em 375 px; o jogo não tem controles de toque (limitação registrada).
