# Testes

## Comandos

| Comando | O que roda |
| --- | --- |
| `pnpm lint` | ESLint (TS, React Hooks, regra que impede DOM/Phaser/React em `packages/shared`). |
| `pnpm typecheck` | `tsc` em `shared`, `client` e `server` (strict, `noUncheckedIndexedAccess`). |
| `pnpm test` | Vitest: unidades de `shared`, `client` (rede) e `server` (salas, laço, integração com Socket.IO real). |
| `pnpm build` | Build de produção do cliente (Vite) e do servidor (esbuild → `apps/server/dist/index.js`). |
| `pnpm check` | Os quatro acima em sequência. |
| `pnpm test:e2e` | Playwright em Chromium e Firefox (sobe o Vite e o servidor de jogo sozinho, com mínimo de 2 jogadores, contagem de 1,5 s, discussão de 10 s e votação de 15 s). Na primeira vez: `pnpm exec playwright install chromium firefox`. |

## Resultados registrados — etapa 6 — 2026-12-14

| Verificação | Resultado |
| --- | --- |
| `pnpm check` | Código de saída 0. Vitest 14 arquivos, **142/142**: shared 56, client 16 (rede 8, áudio 5, tutorial 3), server 70. Build: app 457 kB (142 kB gzip), CSS 19,7 kB; ganchos de teste ausentes no bundle. |
| Playwright | **37/37** a frio, 3,4 min (Chromium e Firefox: menu 5, treinamento 8, acessibilidade 3, multiplayer 1, partida 1; mais 1 cruzado). |
| Acessibilidade automática | `@axe-core/playwright` 4.14.1 com regras WCAG 2.1 A/AA, canvas excluído. **Zero violações** no Chromium e no Firefox em: menu, Como jogar, Configurações, entrada por código, treinamento (HUD + tutorial), as 3 tarefas, pausa, lobby, votação e resultado. A primeira execução achou problemas reais de "nome acessível diferente do texto visível" (WCAG 2.5.3) nos botões de glifo, nos cartões de calibração e no botão Fechar; corrigidos. |

### FPS (build de produção, `vite preview`, 1366×768, andando por 5 s)
| Cenário | Chromium com GPU (Iris Xe) | Chromium por software (SwiftShader) | Firefox |
| --- | --- | --- | --- |
| Treinamento | 60,0 | 58,6 | 59,8 |
| Partida online de 6 (5 bots andando), campo de visão e escuridão | 58,6 | **43,8** | 58,0 |

Com GPU a meta de ~60 FPS se mantém. Com renderização por software a partida online cai para ~44 FPS; não foi
investigado a fundo (candidatos: camada de escuridão em tela cheia e textos dos nomes). Registrado como limitação.

### Banda em partida (servidor de produção, bots andando, 10 s)
| Jogadores | Snapshots/s | Maior snapshot | Jogadores visíveis (média) | Download por cliente | Saída total do servidor |
| --- | --- | --- | --- | --- | --- |
| 4 | 20,0 | 1 145 B | 2,3 | 17,0 KB/s | 68 KB/s |
| 10 | 20,1 | 1 946 B | 5,8 | 25,2 KB/s | 252 KB/s |

Comparado com o lobby da etapa 3 (10 jogadores: 27,6 KB/s), o filtro de visão compensa os campos novos do estado
privado (papel, tarefas, recargas). Os bots começam juntos no Átrio, então "visíveis" é alto; espalhados pelo mapa cairia.

### O que a etapa 6 acrescenta
- **Unidades**: receitas de som (duração, faixa de frequência, volume), volume efetivo/silenciar, regras de qual som
  tocar (tarefa e partida), passos do tutorial (avanço, pular cumpridos, não voltar atrás).
- **E2E**: tutorial do movimento até a primeira tarefa, sons registrados (`step`, `task-progress`, `task-complete`),
  não reaparece depois de concluído, "Rever tutorial" na pausa, "Pular tutorial"; volume e silenciar persistem;
  auditoria axe (`a11y.spec.ts` e dentro de `match.spec.ts`).
- **Visual manual**: jardim refeito, tutorial no topo central sem cobrir a lista de tarefas, configurações de áudio,
  cartões de calibração.

### Não verificado na etapa 6
- Ouvir os sons em alto-falantes reais: o teste confirma que os sons são disparados, não a qualidade. Headless não reproduz áudio.
- Leitores de tela reais (NVDA); Lighthouse.

## Resultados registrados — etapa 5 — 2026-12-13

| Verificação | Resultado |
| --- | --- |
| `pnpm check` | Código de saída 0 |
| Vitest | 12 arquivos, **134/134**: shared 56, client 8, server 70 (partida 20, votação 14, sala 23, integração 10, laço 3) |
| Build | OK. App 448 kB (139 kB gzip), CSS 19 kB, servidor 83 kB. Ganchos de teste ausentes no bundle. |
| Playwright | **27/27** a frio, 5,0 min. `match.spec.ts` repetido mais 5× no Chromium (`--repeat-each=5`): 5/5, com os dois ramos de papel exercitados (4× navegador na tripulação, 1× navegador infiltrado; o ramo aparece como anotação `ramo` no relatório). |

### O que a etapa 5 acrescenta
- **Apuração (`voting.test.ts`)**: maioria simples, abstenção, empate, "pular" igual ou maior, sem votos, votos de/em
  quem saiu descartados.
- **Votação na sala**: voto fora da fase (WRONG_PHASE), repetido, em si, em espectador, de espectador (NOT_ALLOWED);
  quem votou é público e em quem não; término antecipado quando todos votam; vitória só depois da resolução
  (infiltrado retirado → tripulação; tripulante retirado levando à paridade → infiltrados); empate não remove;
  removido vira espectador e aparece como `ejected` no resultado.
- **Desconexão na votação**: desconectado não é esperado e o voto dado conta; quem expira tem os votos descartados;
  reconexão reenvia a votação com o próprio voto.
- **Revanche**: só anfitrião, só no resultado, recusada sem jogadores conectados suficientes; nova partida com os conectados.
- **Integração**: `vote:cast` fora da votação, `match:rematch` fora do resultado e voto com campo extra recusados via Socket.IO real.
- **E2E**: discussão → votação pela interface → voto repetido de um bot recusado → desfecho com votos abertos →
  resultado ("retirado na votação") → revanche com novo papel revelado.
- Verificação visual manual: telas de votação, "✓ votou", desfecho e resultado com revanche (1440×900), sem erros de página.

### Não verificado na etapa 5
- Banda e FPS com campo de visão e escuridão seguem sem nova medição.
- Partida só com humanos em 4 navegadores.

## Resultados registrados — etapa 4 — 2026-12-13

Mesmo ambiente das etapas anteriores.

| Verificação | Resultado |
| --- | --- |
| `pnpm check` | Código de saída 0 (lint, typecheck de shared/client/server, testes, build) |
| Vitest | 11 arquivos, **120/120**: shared 56 (mapa 20, movimento 10, protocolo 9, símbolos 7, tarefas 7, visão 3), client 8, server 56 (partida 20, sala 23, integração 10, laço 3) |
| Build | OK. Cliente: `phaser` 1,55 MB (413 kB gzip), app 445 kB (138 kB gzip), CSS 18,8 kB. Servidor: 77 kB. Ganchos de teste ausentes no bundle. |
| Playwright | **27/27** a frio, 3,7 min (13 Chromium + 13 Firefox + 1 cruzado). A execução anterior a ajustes de tempo teve 2 falhas por timeout (reunião de 4 s curta demais no Firefox; treinamento de 6 tarefas acima de 45 s), corrigidas com `MEETING_MS=10000` e timeout de 120 s nesse teste. |

### O que a etapa 4 acrescenta
- **Partida (`match.test.ts`)**: quantidade de infiltrados; papel só no `self` de cada um, aliados só para infiltrados;
  as 3 tarefas concluídas pelo servidor e creditadas só após a duração mínima; mesma recusa para infiltrado e
  tripulante sem a tarefa; alcance e cancelamento ao se afastar; desativar (alcance, recarga, parede, alvo aliado);
  espectador invisível para ativos; visão bloqueada por parede; as 3 sabotagens, incluindo derrota pelo prazo da
  restauração e segurar/soltar console; reunião por relato e emergência (limite, bloqueio durante restauração);
  frases; vitória por paridade, tarefas e sem infiltrados; quem saiu continua no resultado; `welcome` após reconexão.
- **Integração**: com 3 clientes Socket.IO reais, cada um recebe só o próprio papel; desativar, sabotar e falar
  fora de hora retornam NOT_ALLOWED / OUT_OF_RANGE / WRONG_PHASE / INVALID_MESSAGE.
- **E2E `match.spec.ts`** (Chromium e Firefox): 1 navegador + 3 bots Socket.IO. Revelação do papel, HUD conforme
  o papel, bot chama reunião no Átrio, frases aparecem no registro, resolução e volta ao jogo, resultado conforme os
  papéis sorteados, anfitrião volta ao lobby.
- **E2E `training.spec.ts`**: as 6 tarefas (3 tipos) no treinamento; console de sabotagem avisa que só funciona online.
- Verificação visual manual (scripts locais com Playwright): partida de 4 com escuridão, reunião, resultado,
  painéis de calibração e frequência, alerta de iluminação, espectador e sinalizador, barra do infiltrado. Sem erros de página.

### Não verificado na etapa 4
- Banda com campo de visão não foi medida de novo (deve cair, porque jogadores fora da visão não são enviados).
- FPS com a camada de escuridão não foi medido.
- Uma partida completa só com humanos (4 navegadores); o E2E usa bots.

## Resultados registrados — etapa 3 — 2026-12-13

Mesmo ambiente das etapas 1–2 (abaixo).

| Verificação | Resultado |
| --- | --- |
| Lint | Sem erros |
| Typecheck | Sem erros (shared, client, server) |
| Vitest | 8 arquivos, **84/84**: shared 41 (mapa 15, movimento 10, protocolo 9, símbolos 7), client 8 (previsão e interpolação), server 35 (sala 23, integração 9, laço 3) |
| Build | OK. Cliente: `phaser` 1,55 MB (413 kB gzip), app 417 kB (130 kB gzip), CSS 13,7 kB. Servidor: 42,5 kB. O bundle do servidor subiu e respondeu `/health`; handshake com origem permitida 200, com origem estranha 403. |
| Playwright | **25/25** em duas execuções completas seguidas, a frio (servidores iniciados pelo Playwright): 12 Chromium + 12 Firefox + 1 cruzado. 3,8–4,9 min. |
| Ganchos de teste no build de produção | Ausentes |

### O que o E2E multiplayer cobre (`crossbrowser.spec.ts`, Chromium + Firefox)
Criar sala; entrar pelo código em minúsculas; lista com 2 jogadores e anfitrião; movimento de A visto por B na mesma
posição (diferença < 0,5 px); troca de cor refletida e cor ocupada desativada; "Iniciar" desativado até todos
prontos; contagem; partida em andamento nos dois; só o anfitrião encerra; recarregar B retoma a mesma sala como o
mesmo jogador; anfitrião sai e B assume; correção máxima de previsão < 2 px; nenhum erro de console. Código
inexistente volta ao formulário com "Sala não encontrada" (Chromium e Firefox).

### Integração do servidor (Vitest, Socket.IO real)
Health check; origem não permitida recusada (polling e WebSocket); dois clientes criam/entram e sincronizam
movimento; mensagens inválidas, eventos desconhecidos e ações fora da sala rejeitados; papel, posição ou conclusão
vindos do cliente não são aceitos; limite de taxa e desconexão por abuso; só o anfitrião inicia e a contagem leva a
PLAYING; reconexão com token mantém id e posição; sair da sala libera o lugar. Rotação do token e token inválido
são cobertos em `room.test.ts`. **Sem teste automatizado:** derrubar a sessão antiga quando o mesmo token conecta de novo.

### Banda e ritmo (servidor de produção, bots Socket.IO andando o tempo todo, 10 s)
Medido no nível de pacote do Engine.IO (sem o cabeçalho de quadro WebSocket, 2–4 bytes).

| Jogadores | Snapshots/s por cliente | Maior snapshot | Download por cliente | Upload por cliente | Saída total do servidor |
| --- | --- | --- | --- | --- | --- |
| 4 | 20,0 | 671 B | 12,5 KB/s | 0,8 KB/s | 50 KB/s |
| 10 | 20,0 | 1 476 B | 27,6 KB/s | 0,8 KB/s | 276 KB/s |

Latência exibida no lobby (ida e volta de `net:ping`, mesma máquina): 14–44 ms. É só um indicador local; não mede
rede real.

## Resultados registrados — etapas 1–2 — 2026-12-13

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
(Etapas 1–2) Menu sem erros de console; botões online (hoje habilitados); "Como jogar" com Esc; troca de tecla de interação (rejeita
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

## Resultados registrados — controles de toque — 2026-12-14

| Verificação | Resultado |
| --- | --- |
| `pnpm check` | exit 0; 15 arquivos, **150/150** testes (8 novos em `apps/client/test/touch.test.ts`: setores do joystick, zona morta, limite do raio, zoom em tela baixa, textos do tutorial para toque) |
| `pnpm test:e2e` | **40 passaram, 3 pulados** em 4.4 min. Novos em `tests/e2e/touch.spec.ts` (Pixel 7 deitado, só Chromium; os 3 pulados são esses no Firefox, que não emula aparelhos) |
| Treinamento no celular | joystick anda ~60 px para a direita e para ao soltar; tutorial mostra os textos de toque e avança; Usar desabilitado longe e habilitado perto do terminal; abre a tarefa; Pausa abre o diálogo |
| Configuração | "Nunca" esconde no celular; no computador o automático não mostra e "Sempre" mostra, com o joystick funcionando pelo mouse |
| Online no celular | lobby com joystick e sem Usar; na partida Usar aparece, o Menu não duplica, o joystick move o personagem confirmado pelo servidor |
| axe (WCAG 2.1 A/AA) | sem violações no treinamento e no lobby com os controles de toque |

## Resultados registrados — balanceamento com bots — 2026-12-15

- Comando: `pnpm --filter @hidden-crew/server balance -- --games 300 --players 4-10` (e 150 partidas por tamanho em cada variação).
- 3.150 partidas sem travar (limite de 20 min simulados nunca atingido). Tabelas e conclusões em `docs/balance.md`.
- 2026-12-18: `--games 150 --players 4-10 --variant base,inf8,inf8tasks3`, 2.100 partidas sem travar.
- 2026-12-18: `pnpm check` com saída 0, 151/151 testes (novo: sessão duplicada derruba a conexão anterior), build OK.
- É uma simulação com bots, não substitui partidas entre pessoas.

## Não verificado ainda
- Lighthouse (não instalado; a auditoria automática usa axe-core, ver etapa 6).
- Leitores de tela reais (NVDA/VoiceOver).
- Navegadores reais com perfis do usuário (apenas Playwright headless).
- Celular real: os controles de toque só foram testados em emulação (Pixel 7 deitado, Chromium); Firefox não emula aparelhos.
- Rede real (Wi-Fi/internet, perda de pacote): só testado na mesma máquina.
- Mais de 2 navegadores reais na mesma sala; 10 jogadores só com bots sem interface.
- FPS em hardware sem GPU com partida online: 44 no Chromium com renderizador por software (ver etapa 6).

## Resultados registrados — partida em produção com 4 abas — 2026-12-18

- Alvo: https://hidden-crew.vercel.app com o servidor no Render, Chromium (Playwright), 4 abas no mesmo navegador, sem ganchos de teste (o build de produção não os tem).
- Roteiro descartável, fora do repositório: criar sala, 3 abas entram pelo código, todos prontos, início, papéis (1 infiltrado), reunião de emergência no console do Átrio (andando pelo teclado), frase, votação, retirada do infiltrado, vitória da tripulação nas 4 abas, volta ao lobby.
- Resultado: passou, 88 s do início ao resultado. Sem erros de página nem de console.
- Nenhuma aba de tripulante recebeu `"team":"infiltrator"` em mensagens WebSocket antes do resultado (1.567 a 1.792 mensagens por aba).
- Latência exibida: 329–399 ms.
- Ajuste no roteiro: andar só pelo tempo das teclas parava o personagem alguns pixels fora do alcance do console. O roteiro passou a se guiar pelo aviso da HUD. Não é defeito do jogo.
