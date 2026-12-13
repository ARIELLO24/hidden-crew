# CLAUDE.md — Hidden Crew

## 1. Missão
Desenvolver um jogo original de dedução social 2D multiplayer para navegador, inspirado no gênero popularizado por Among Us. Entregar um produto funcional, publicável e adequado a um portfólio de engenharia de software e Vibe Coding. Hidden Crew é um nome provisório. Não copiar personagens, mapas, sons, código, marcas ou interfaces de outros jogos.

## 2. Protocolo de trabalho
Começar em modo de planejamento. Inspecionar o repositório, ambiente, dependências, ferramentas, skills e servidores MCP realmente disponíveis. Perguntar ao usuário sobre estética, hospedagem, orçamento, escopo e dispositivos prioritários. Apresentar arquitetura, riscos, etapas e critérios de aceite. Aguardar aprovação antes de implementar. Não inventar ferramentas instaladas nem afirmar que testes passaram sem executá-los. Trabalhar em incrementos pequenos, revisáveis e testáveis. Não sobrescrever trabalho existente sem autorização.

## 3. Escopo do MVP
- Menu inicial, tutorial, criação e entrada em sala por código.
- Lobby com nomes, cores, estado de pronto e anfitrião.
- Uma estação espacial original, vista superior 2D, com salas conectadas e colisões.
- Partidas privadas de 4 a 10 jogadores; treinamento local separado.
- Dois times: tripulantes e infiltrados; papéis privados atribuídos pelo servidor.
- Tarefas interativas, sabotagens fictícias, desativação temporária não gráfica, reuniões, votação e resultado.
- Reconexão, saída de jogadores e retorno ao lobby.
- Não exigir contas, pagamentos, IA em tempo de execução ou matchmaking público no MVP.

## 4. Identidade visual e experiência
Criar direção artística própria: estação orbital industrial estilizada, paleta escura com contraste funcional, personagens originais e silhuetas distinguíveis. Evitar aparência de dashboard SaaS, neon excessivo e interfaces genéricas. Criar sprites, tiles, animações de caminhada, indicadores de interação e efeitos sonoros licenciados ou originais. Usar formas e ícones além de cores. Menu responsivo, HUD discreto, configurações de áudio e redução de movimento. Não usar imagens de referência como assets sem licença.

## 5. Stack proposta (validar no planejamento)
- TypeScript, pnpm workspaces, React + Vite para menus e HUD.
- Phaser para mundo 2D, câmera, tilemaps e renderização.
- Node.js + Socket.IO para servidor autoritativo.
- Zod para contratos de mensagens; Vitest e Playwright para testes.
- Persistência inicial em memória; banco opcional para estatísticas futuras.
- Hospedagem estática do cliente e serviço Node persistente para WebSockets. Verificar custos, limites e suporte antes de escolher provedor. Não presumir que funções serverless suportam conexões persistentes.

## 6. Estrutura sugerida
```
apps/client/src/{game,ui,network,state,assets}
apps/server/src/{rooms,simulation,rules,network}
packages/shared/src/{protocol,types,config}
content/maps/
content/tasks/
tests/e2e/
docs/{architecture,game-design,decisions,progress,testing,assets}.md
```
Separar regras puras, apresentação, transporte e conteúdo. Evitar dependências circulares. Compartilhar contratos, não estado secreto do servidor.

## 7. Ciclo da partida
Máquina de estados: LOBBY -> COUNTDOWN -> PLAYING -> MEETING -> VOTING -> RESOLUTION -> PLAYING ou FINISHED. O servidor valida transições e relógios. Durante reuniões, suspender movimentação e tarefas. Impedir votos duplicados e definir empates, abstenções e desconexões. Tripulantes vencem ao concluir tarefas ou identificar todos os infiltrados; infiltrados vencem por objetivos de sabotagem fictícia definidos no balanceamento. Resolver condições simultâneas deterministicamente. Mostrar resumo e permitir revanche.

## 8. Mundo e controles
Mapa original com áreas de energia, comunicação, laboratório, jardim orbital e manutenção. Definir pontos de início, obstáculos, regiões interativas e portas no conteúdo do mapa. WASD/setas para movimento; tecla de interação configurável; controles táteis como melhoria posterior. Usar colisões e câmera consistentes. Campo de visão baseado na geometria do jogo; informações ocultas não devem ser transmitidas a clientes não autorizados. Minimapa não revela papéis secretos. Testar navegação, acessibilidade e rotas sem bloqueios involuntários.

## 9. Tarefas e sabotagens
Implementar inicialmente três minigames: combinar símbolos, ordenar cartões de calibração e alinhar frequências fictícias. Definir tarefas como componentes reutilizáveis com estados, validação, duração e feedback. Sabotagens exclusivamente abstratas dentro da simulação: reduzir iluminação, suspender comunicação do mapa ou iniciar um desafio coletivo de restauração. Não usar procedimentos reais de sabotagem. Servidor controla disponibilidade, cooldowns, progresso e resultados. Desativação de personagem é uma transição visual não gráfica para modo espectador; espectadores não interferem na partida nem revelam segredos aos ativos.

## 10. Rede e sincronização
Servidor mantém posições, papéis, tarefas, votos, relógios e condições de vitória. Clientes enviam intenções, nunca resultados confiáveis. Propor frequência inicial de simulação de 20 Hz e ajustar por medição; interpolar jogadores remotos e reconciliar posição local quando necessário. Contratos tipados para join, ready, input, interact, meeting, vote, snapshot e reconnect. Validar sequência, limites, identidade e fase. Usar snapshots específicos por destinatário. Implementar heartbeat, timeout, token de reconexão temporário e tratamento de eventos repetidos. Medir latência e largura de banda em testes locais. Não prometer escalabilidade sem medir.

## 11. Segurança e convivência
Validar todas as entradas no servidor, limitar frequência de eventos, escapar nomes e mensagens, usar HTTPS/WSS em produção, configurar origens permitidas e manter segredos fora do cliente e Git. Códigos de sala não substituem autenticação de sessão. Evitar coleta de dados pessoais. Priorizar chat por frases predefinidas durante reuniões; chat livre somente em fase futura com moderação, denúncia, bloqueio e controles adequados. Não incluir chat de voz no MVP. Não permitir comunicação de espectadores com jogadores ativos. Testar tentativas de falsificar votos, papéis, posições e tarefas exclusivamente no ambiente próprio de teste.

## 12. Agentes especializados
Usar subagentes somente se o ambiente suportar e houver benefício. Papéis sugeridos: arquiteto (contratos e decisões), game designer (regras e balanceamento), gameplay (Phaser e mapa), multiplayer (servidor e sincronização), UI/UX (menus e acessibilidade), QA (testes e regressões), segurança (validação e privacidade). Cada agente recebe objetivo, arquivos permitidos, critérios de aceite e formato de entrega. Evitar edições concorrentes nos mesmos arquivos. Agente principal integra e verifica. Se subagentes indisponíveis, executar os papéis sequencialmente.

## 13. Skills, MCPs e referências
Descobrir recursos instalados antes de utilizá-los. Priorizar documentação oficial de Phaser (https://docs.phaser.io/), Socket.IO (https://socket.io/docs/v4/), Vite (https://vite.dev/guide/), Playwright (https://playwright.dev/docs/intro) e TypeScript (https://www.typescriptlang.org/docs/). Verificar versões e compatibilidade. Usar ferramentas de navegador para testes visuais e Git para revisão quando disponíveis. Não instalar MCPs, executar scripts externos ou enviar código a serviços externos sem verificar procedência e obter autorização quando necessário. Registrar referências e licenças de assets. Essas referências são pontos de partida, não uma auditoria de versões atuais.

## 14. Etapas de implementação
1. Planejamento aprovado, protótipo visual e contratos de rede.
2. Mapa local, movimentação, colisões, câmera e uma tarefa funcional.
3. Servidor, lobby e sincronização entre dois navegadores.
4. Papéis privados, tarefas completas, sabotagens fictícias e reuniões.
5. Votação, condições de vitória, revanche e reconexão.
6. Arte original, áudio, tutorial, acessibilidade e polimento.
7. Testes de regressão, deploy de demonstração e documentação do portfólio.
Não avançar sobre uma etapa com falhas críticas. Manter backlog separado para cosméticos, novos mapas, contas, ranking e matchmaking.

## 15. Testes e critérios de aceite
Testes unitários de regras, máquina de estados, votos, cooldowns, visibilidade e vitória. Testes de integração de sala, autorização e reconexão. Playwright com múltiplos contextos isolados simulando jogadores. Verificar partida completa de quatro jogadores, empate, desconexão durante votação, tentativa de voto repetido, impossibilidade de ler papéis alheios, conclusão de tarefas, vitória de ambos os times e retorno ao lobby. Testar Chrome e Firefox; registrar limitações móveis. Rodar lint, typecheck, testes e build antes de declarar entrega. Testar desempenho em máquina comum; meta inicial de 60 FPS no cliente, sujeita a medição.

## 16. Operação e deploy
Fornecer .env.example sem credenciais, comandos de instalação, desenvolvimento, teste e build. Documentar portas, URL do servidor, configuração CORS e HTTPS. Implementar health check, logs sem segredos, limites de sala e limpeza de sessões abandonadas. Definir estratégia de recuperação após reinício; MVP em memória pode perder partidas se o servidor reiniciar, documentar isso. Não contratar serviços pagos nem publicar sem autorização.

## 17. Continuidade entre sessões
Manter CLAUDE.md como instruções estáveis. Atualizar docs/progress.md com tarefas concluídas, pendências, arquivos alterados, resultados reais de testes e próximo passo. Registrar decisões em docs/decisions.md e arquitetura em docs/architecture.md. Antes de /compact ou /clear, atualizar documentação e conferir git status. Em sessão nova, ler esses arquivos e verificar o estado real do repositório antes de retomar. Não depender exclusivamente do histórico de chat.

## 18. Entrega para portfólio
README em português com descrição, screenshots reais, instruções de execução, arquitetura, diagrama cliente-servidor, decisões técnicas, limitações e link de demonstração quando publicado. Explicar o uso de Vibe Coding, agentes, harness e revisão humana sem atribuir ao usuário trabalho que não realizou. Incluir vídeo curto de uma partida, se possível. Definição de pronto: partida completa funcional em navegadores distintos, arte original, testes executados e documentação reproduzível. Relatar claramente falhas, itens adiados e decisões ainda não aprovadas.
