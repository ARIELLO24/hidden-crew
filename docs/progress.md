# Progresso

## Teste de balanceamento com bots — 2026-12-15 (branch `balanceamento`)

### Concluído
- `apps/server/scripts/balance.ts`: partidas completas na `Room` real com relógio simulado e bots que só usam o próprio snapshot. Script `pnpm --filter @hidden-crew/server balance`.
- 3.150 partidas simuladas (300 por tamanho com as regras atuais e 150 por tamanho em 7 variações). Relatório em `docs/balance.md`.
- Nenhuma regra alterada. Arquivos: `apps/server/scripts/balance.ts`, `apps/server/package.json`, `apps/server/tsconfig.json` (inclui `scripts`), `docs/balance.md`, `docs/testing.md`, `docs/progress.md`.

### Resultados reais
- Vitória da tripulação: 58% com 4 jogadores, 78% com 5, 85% com 6, **34% com 7**, 54% com 8, 69% com 9, 79% com 10. Sabotagem nunca venceu. Nenhuma partida travou.

### Continuação — 2026-12-18
- Limiar do segundo infiltrado virou regra configurável (`MATCH_CONFIG.secondInfiltratorFrom`, padrão 7, jogo sem mudança). Variações `inf8` e `inf8tasks3` no script.
- 2.100 partidas a mais (base, `inf8`, `inf8tasks3`; 150 por tamanho). `inf8` leva a sala de 7 de 36% para 91% de vitória da tripulação. Regra atual mantida. Detalhes em `docs/balance.md`.
- Teste de integração para sessão duplicada (pendente desde a etapa 3): a conexão antiga recebe `RECONNECT_FAILED` e é derrubada, o jogador continua conectado e a conexão nova controla o personagem.
- Arquivos: `packages/shared/src/config/index.ts`, `apps/server/src/rules/match.ts`, `apps/server/scripts/balance.ts`, `apps/server/test/integration.test.ts`, `docs/{balance,progress,testing}.md`.
- `pnpm check`: saída 0, 151/151 testes, build OK. E2E não rodado de novo (a mudança não toca o cliente nem o protocolo).

- Depois do push (`f50eec7`): partida completa em produção com 4 abas (lobby, papéis, reunião, votação, vitória da tripulação, volta ao lobby). Passou sem erros. Detalhes em `docs/testing.md`.

### Pendências
- Regras de balanceamento: decidir depois de partidas reais com pessoas. Os bots não mostram uma alternativa melhor que a atual.
- Testar num celular de verdade; NVDA/VoiceOver; Lighthouse; ouvir os sons em alto-falantes.

## Controles de toque — 2026-12-14 (branch `controles-toque`)

### Concluído
- Joystick virtual (8 setores, como o teclado) e botão Usar; Pausa no treinamento. Online, infiltrados usam os botões de ação já existentes.
- Aparecem sozinhos em telas de toque (`pointer: coarse`); Configurações → Controles de toque: automático, sempre, nunca.
- Tutorial com textos de toque; dicas de teclado escondidas no modo toque.
- Layout para celular deitado (altura < 520 px): HUD, tutorial, lobby e painéis de tarefa compactos; zoom ~180 px de mundo.
- Arquivos: `apps/client/src/ui/touch/{joystick.ts,TouchControls.tsx,useTouchControls.ts}`, `StationScene.ts`, `TrainingView.tsx`, `OnlineView.tsx`, `GameHud.tsx`, `SettingsPanel.tsx`, `settings.ts`, `bus.ts`, `viewport.ts`, `tutorial.ts`, `HowToPlay.tsx`, `styles.css`, `index.html`, testes e docs.

### Resultados reais
- `pnpm check`: 150/150. `pnpm test:e2e`: 40 passaram, 3 pulados (Firefox sem emulação de celular). Detalhes em `docs/testing.md`.

- Mídia do celular (2026-12-15): `pnpm media -g celular` grava screenshots e o vídeo bruto (`docs/media/raw-celular/`, fora do Git). `celular.webm` (33 s, 433 KB) e `celular.gif` (2,3 MB, 148 quadros) foram montados fora do projeto com o ffmpeg do Playwright e gifenc, cortando a tela branca entre páginas e parte da discussão parada.

### Pendências
- Testar num celular de verdade (só emulação até agora).

## Estado atual — 2026-12-14 — Etapa 7: deploy configurado, aguardando publicação

### Concluído
- Etapa 6 commitada (`1d3d660`) e juntada no `master`.
- `vercel.json` (cliente), `render.yaml` (servidor), `.node-version`; build na Vercel exige `VITE_SERVER_URL` HTTPS.
- `docs/deploy.md` com passo a passo, limites do plano gratuito e segurança; README e decisões D-041/D-042.

### Resultados reais
- Build com `VERCEL=1`: falha sem URL (esperado) e passa com URL HTTPS embutida no bundle.
- Servidor com `HOST=0.0.0.0 PORT=10000`: `/health` ok; origem permitida conecta, origem estranha é recusada.
- `pnpm check`: exit 0, 142/142 testes, build ok. `pnpm test:e2e`: 37/37 em 3.8 min (Chromium e Firefox).

- Cliente publicado na Vercel (CLI, conta do responsável): https://hidden-crew.vercel.app. Verificado: HTTP 200, cabeçalhos de segurança, bundle aponta para `https://hidden-crew-server.onrender.com`, treinamento abre sem erros no Chromium.

- Servidor publicado no Render: https://hidden-crew-server-i6lw.onrender.com (`/health` ok). Vercel reconstruída com essa URL.
- Teste real em produção: Chromium + Firefox no mesmo lobby; partida de 4 abas iniciada com papéis distribuídos (3 tripulantes, 1 infiltrado), sem erros de página. Latência exibida ~200 ms (Brasil → Virgínia).

- Repositório recriado público (https://github.com/ARIELLO24/hidden-crew) com o histórico reescrito para o e-mail noreply do GitHub; o repositório privado antigo foi apagado. Render reimplantou a partir dele (`/health` ok).

- Mídia do README: `pnpm media` (Playwright, `playwright.media.config.ts` + `scripts/media/capture.spec.ts`) joga uma partida local real com 3 bots e grava 10 screenshots, `partida.webm` (32 s, 382 KB, VP9) e `partida.gif` (4,3 MB, montado com gifenc fora do projeto) em `docs/media/`. Resultado: 2/2 passaram.

### Pendências

## Etapa 6 — 2026-12-14 (commit `1d3d660`)

Branch `etapa-6-polimento` (a partir de `master` = `312b352`).

### Concluído
- Áudio original sintetizado (Web Audio, 13 efeitos), volume, silenciar e botão de teste nas configurações; sons
  ligados a passos, tarefas, papel, reunião, voto, resolução, sabotagem, desativação e resultado.
- Tutorial interativo no treinamento (5 passos que avançam pelo próprio jogo; pular, rever na pausa, lembrado entre sessões).
- Arte: jardim e canteiros refeitos (pedras, flores, 3 espécies de planta, luz de cultivo, irrigação).
- Acessibilidade: auditoria axe (WCAG 2.1 A/AA) nos dois navegadores; 3 correções de nome acessível (WCAG 2.5.3).
- Medições novas de FPS e banda em partida (com campo de visão e escuridão).

### Arquivos alterados/criados
`apps/client/src/{audio/{sfx,cues}.ts,ui/tutorial.ts,main.tsx,state/settings.ts,styles.css,game/scenes/StationScene.ts,game/art/{mapArt,propArt,palette}.ts}`,
`apps/client/src/ui/{SettingsPanel,TrainingView,OnlineView,Dialog,HowToPlay,MainMenu}.tsx`, `apps/client/src/ui/tasks/{TaskPanel,SymbolMatchTask,CalibrationTask}.tsx`,
`apps/client/test/{audio,tutorial}.test.ts`, `tests/e2e/{a11y.spec,axe,match.spec,training.spec,menu.spec}.ts`,
`package.json`, `pnpm-lock.yaml` (`@axe-core/playwright`), `docs/**`, `README.md`.

### Resultados reais
Ver `docs/testing.md`: `pnpm check` com saída 0 (142 testes, build OK), 37/37 E2E, axe sem violações.

### Pendências conhecidas
- Commit da etapa 6 no branch `etapa-6-polimento` aguardando autorização.
- Partida online com renderização por software: ~44 FPS (com GPU ~58–60). Não investigado a fundo.
- Sons não foram ouvidos em alto-falantes reais (só confirmado que disparam); NVDA e Lighthouse não verificados.
- Balanceamento sem teste com pessoas; sem controles de toque (desktop apenas, como decidido).
- (Resolvido em 2026-12-18) Derrubar sessão duplicada segue sem teste automatizado.

### Próximo passo
Etapa 7: escolher hospedagem gratuita (cliente estático + serviço Node persistente com WebSocket), com autorização
antes de publicar; HTTPS/WSS e `ALLOWED_ORIGINS` de produção; README de portfólio com screenshots reais e vídeo curto.

## Etapa 5 — 2026-12-13

Commit `312b352`, integrado ao `master`.

Branch `etapa-5-votacao` (a partir de `master` = `19333d9`).

### Concluído
- Votação depois da discussão: um voto por jogador ativo ou pular, sem troca e sem votar em si; término antecipado.
- Apuração pura (`rules/voting.ts`): maioria simples, empate e "pular" não removem; abstenção; votos de/em quem saiu descartados.
- Retirado por votação vira espectador; papel só revelado no fim (`ejected` no resultado).
- Vitória avaliada no fim da resolução, depois que todos veem o desfecho.
- Desconexão e reconexão durante a votação.
- Revanche pelo anfitrião (`match:rematch`).
- Interface: botões de voto, "✓ votou", seu voto, desfecho com votos abertos, botão Revanche. "Como jogar" atualizado.

### Arquivos alterados/criados
`apps/server/src/{rules/{voting,match}.ts,rooms/Room.ts,config.ts,network/socketServer.ts}`, `apps/server/test/{voting.test.ts,helpers.ts,match.test.ts,integration.test.ts}`,
`packages/shared/src/{config/index.ts,protocol/{client,server}.ts}`, `packages/shared/test/protocol.test.ts`,
`apps/client/src/{network/OnlineSession.ts,ui/{labels.ts,online/{MeetingOverlay,ResultOverlay}.tsx,HowToPlay.tsx,MainMenu.tsx},styles.css}`,
`tests/e2e/{match.spec,crossbrowser.spec,bots}.ts`, `playwright.config.ts`, `.env.example`, `docs/**`, `README.md`.

### Resultados reais
Ver `docs/testing.md`: `pnpm check` com saída 0 (134 testes, build OK) e 27/27 E2E.

### Pendências conhecidas
- Balanceamento inicial não testado com pessoas; banda e FPS não medidos de novo desde a etapa 3/2.
- (Resolvido em 2026-12-18) Derrubar sessão duplicada segue sem teste automatizado.
- Sem áudio, sem tutorial interativo, arte procedural a refinar (etapa 6).

### Próximo passo
Etapa 6: arte original refinada, efeitos sonoros originais, tutorial, acessibilidade (axe/Lighthouse, foco, leitores
de tela) e polimento; medir de novo FPS e banda.

## Etapa 4 — 2026-12-13

Commit `19333d9`, integrado ao `master`.

Branch `etapa-4-papeis` (a partir de `master` = `f686977`, etapa 3 já integrada).

### Concluído
- Papéis privados sorteados no servidor (1 ou 2 infiltrados); infiltrados conhecem os aliados.
- Tarefas validadas no servidor com o motor compartilhado; os 3 minigames jogáveis online e no treinamento.
- Desativação não gráfica com sinalizador; espectadores.
- Campo de visão filtrado no servidor e escuridão radial no cliente.
- Sabotagens fictícias: iluminação, comunicação e restauração em dupla com prazo.
- Reuniões por relato ou emergência, com frases predefinidas (só jogadores ativos).
- Condições de vitória em ordem fixa e tela de resultado com papéis revelados; anfitrião volta ao lobby.
- HUD por papel, revelação do papel, menu da partida (Esc), "Como jogar" atualizado.

### Arquivos alterados/criados
`packages/shared/src/{tasks/{calibrationOrder,frequencyAlign,actions,engine,session}.ts,sim/{vision,map,movement}.ts,config/index.ts,protocol/*,index.ts}`,
`packages/shared/test/{tasks,vision,protocol}.test.ts`, `content/maps/station.json` (5 consoles), `content/tasks/tasks.json`,
`apps/server/src/{rules/match.ts,rooms/{Room,RoomManager}.ts,config.ts,network/socketServer.ts}`,
`apps/server/test/{match,integration,room,helpers}*`, `apps/client/src/{game/{textures.ts,scenes/StationScene.ts},state/{bus,settings}.ts,network/OnlineSession.ts}`,
`apps/client/src/ui/{labels.ts,online/*,tasks/*,TrainingView,OnlineView,LobbyPanel,HowToPlay,MainMenu}.tsx`, `apps/client/src/styles.css`,
`tests/e2e/{bots,match.spec,helpers,training.spec,crossbrowser.spec}.ts`, `playwright.config.ts`, `.env.example`, `docs/**`, `README.md`.

### Resultados reais
Ver `docs/testing.md`: `pnpm check` com saída 0 (120 testes unitários/integração, build OK) e 27/27 E2E.

### Pendências conhecidas
- (Resolvido na etapa 5) Votação e desconexão durante a votação.
- Balanceamento (raios, recargas, prazos) é inicial e não foi testado com pessoas.
- Banda e FPS não foram medidos de novo com campo de visão e escuridão.
- (Resolvido em 2026-12-18) Derrubar sessão duplicada segue sem teste automatizado.

### Próximo passo
Etapa 5: votação (empate, abstenção, desconexão), remoção por voto como condição de vitória, revanche e testes de
reconexão durante reunião/votação.

## Etapa 3 — 2026-12-13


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
- (Resolvido) Commit `f686977`, integrado ao `master`.
- Papéis, tarefas online, sabotagens, reuniões e votação: etapas 4–5.
- (Resolvido em 2026-12-18) Derrubar sessão duplicada (mesmo token em outra conexão) está implementado mas sem teste automatizado.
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
