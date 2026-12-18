# Balanceamento com bots

Teste feito em 2026-12-15 com `apps/server/scripts/balance.ts`. Nenhuma regra do jogo foi alterada.

## Como funciona

- Cada partida usa a `Room` real do servidor, com relógio simulado a 20 Hz. Não há rede nem navegador.
- Cada bot decide só com o que o próprio jogador receberia: o snapshot filtrado pela visão, a tarefa aberta e o estado da reunião.
- Cada partida tem uma semente fixa, então os resultados se repetem.

```bash
pnpm --filter @hidden-crew/server balance -- --games 300 --players 4-10 --variant base
pnpm --filter @hidden-crew/server balance -- --games 150 --variant base,cd30,tasks3 --json
# BOT_DEBUG=1 mostra o resultado de cada votação e o estado dos bots se uma partida travar
```

Estratégias dos bots:

| Papel | Comportamento |
| --- | --- |
| Tripulante | Vai pelo menor caminho (BFS nos tiles) até a tarefa mais próxima e resolve uma ação a cada 300–550 ms (a duração mínima da tarefa continua valendo). Relata sinalizadores que vê. Na restauração, todos correm para um console livre. Em luzes ou comunicação, cerca de 35% vão consertar, com nova chance a cada 10 s. Sem tarefas, circula pela estação. |
| Infiltrado | Circula entre terminais fingindo tarefa. Desativa quando só a vítima está à vista. Com uma testemunha, arrisca 0,5% por tick (simula erro humano). Persegue tripulante isolado por até 8 s. Sabota quando a recarga libera, depois de 0–20 s: restauração 35%, luzes 40%, comunicação 25%. |
| Reunião | Quem tem suspeita acusa com a frase "Achei suspeito" sobre alguém. Infiltrado acusado devolve a acusação. Tripulante acusado sem motivo responde. Acusação sem contestação pesa 3, acusação contestada pesa 1. Cada um vota no maior total se for ≥ 3; senão, pula. |

Origem das suspeitas:

- Testemunha (+10): estava vendo a vítima no tick anterior e viu quem estava colado no sinalizador.
- Evidência fraca (+2): viu alguém a até 96 px do local nos 10 s anteriores.
- As suspeitas caem pela metade depois de cada reunião.

## Resultados (regras atuais, 300 partidas por tamanho)

| Jogadores | Infiltrados | Tripulação vence | Por tarefas | Paridade | Duração média | Reuniões | Desativações | Expulsões certas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | 1 | 58% | 57% | 42% | 83 s | 0,6 | 1,4 | 2/2 |
| 5 | 1 | 78% | 76% | 22% | 119 s | 1,1 | 1,8 | 6/6 |
| 6 | 1 | 85% | 79% | 15% | 144 s | 1,5 | 2,1 | 17/19 |
| 7 | 2 | **34%** | 34% | **66%** | 102 s | 1,1 | 2,6 | 8/15 |
| 8 | 2 | 54% | 54% | 46% | 132 s | 1,5 | 3,1 | 16/35 |
| 9 | 2 | 69% | 68% | 31% | 159 s | 1,9 | 3,6 | 36/48 |
| 10 | 2 | 79% | 79% | 21% | 176 s | 2,2 | 3,8 | 55/78 |

- Nenhuma partida terminou por sabotagem.
- Nenhuma partida passou do limite de 20 min.
- "Sem infiltrados" ficou entre 0% e 6%.
- Restaurações consertadas a tempo: 1.046 de 1.163. As outras terminaram por tarefas ou paridade durante a falha.

## Variações (150 partidas por tamanho)

Vitória da tripulação:

| Variação | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| atual | 58% | 78% | 85% | 34% | 54% | 69% | 79% |
| recarga de desativação 20 s | 57% | 72% | 85% | 34% | 51% | 71% | 78% |
| recarga de desativação 30 s | 63% | 78% | 83% | 37% | 53% | 73% | 79% |
| 3 tarefas por tripulante | 73% | 91% | 89% | 57% | 71% | 77% | 91% |
| 5 tarefas por tripulante | 55% | 71% | 89% | 34% | 43% | 64% | 80% |
| restauração 35 s | 59% | 77% | 83% | 36% | 52% | 73% | 79% |
| visão da tripulação 96 | 58% | 77% | 83% | 35% | 54% | 73% | 81% |
| visão da tripulação 120 | 59% | 77% | 83% | 35% | 53% | 71% | 76% |

## O que os números sugerem

1. **O equilíbrio salta de 6 para 7 jogadores.**
   - Com 7 jogadores entra o segundo infiltrado. A tripulação cai de 85% para 34%: são 5 tripulantes, e 3 desativações bastam para a paridade.
   - O equilíbrio só volta perto de 50% com 8 jogadores.
   - Esse é o ponto mais claro do teste.
   - Opções a testar:
     - segundo infiltrado só a partir de 8 jogadores (com 7 a tripulação provavelmente ficaria tão favorecida quanto com 6);
     - ou menos tarefas por tripulante quando houver 2 infiltrados (3 tarefas levaram 7 jogadores a 57%).
2. **Com 1 infiltrado, a tripulação ganha mais conforme a sala cresce:** 58% com 4, 85% com 6.
   - Mais gente termina as tarefas mais rápido e deixa menos tripulantes isolados.
   - Opção a testar: tarefas por tripulante crescendo com o tamanho da sala.
3. **A recarga de desativação (20–30 s) quase não muda nada.**
   - O limite real é achar alguém sozinho sem testemunha, não a recarga.
   - A visão da tripulação (96–120) também não mexeu no resultado.
4. **A quantidade de tarefas é a alavanca mais forte:** 3 tarefas favorecem a tripulação em todos os tamanhos.
5. **A sabotagem nunca venceu, e o prazo de 35 s deu o mesmo resultado que 45 s.**
   - Os bots largam tudo e correm para os consoles na hora.
   - Pessoas reagem mais devagar, então o teste não serve para calibrar essa regra. Precisa de partida real.
6. **Reuniões quase nunca expulsam alguém.**
   - Sem testemunha, a acusação do tripulante e a resposta do infiltrado se anulam. Quase todas as vitórias da tripulação vêm de tarefas.
   - Com chat só de frases prontas isso é esperado. Vale observar em partidas reais se as reuniões parecem inúteis.

## Limites do teste

- Os bots jogam de forma mecânica e perfeita em alguns pontos (caminho ótimo, reação imediata à restauração) e ingênua em outros (sem blefe elaborado, sem seguir ninguém, sem álibi).
- Os números mostram tendência e casos extremos, não o equilíbrio entre pessoas.
- Não há desconexões nem reconexões nas partidas simuladas.
- Toda mudança de regra deve ser testada em partidas reais antes de ir para o `master`.

## Segundo infiltrado a partir de 8 jogadores (2026-12-18)

Para testar a opção 1, o limiar virou a regra `secondInfiltratorFrom` em `MATCH_CONFIG`. O padrão continua 7, então o jogo não mudou. Foram 150 partidas por tamanho:

| Variação | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| atual (repetição) | 59% | 77% | 83% | 36% | 52% | 73% | 79% |
| `inf8`: 2º infiltrado com 8+ | 59% | 77% | 83% | **91%** | 52% | 73% | 79% |
| `inf8tasks3`: 2º com 8+ e 3 tarefas | 73% | 91% | 89% | 95% | 71% | 77% | 91% |

- Com `inf8`, a sala de 7 passa de 36% para 91%: troca um extremo pelo outro. A regra que já existe (7 jogadores com 2 infiltrados) fica mais perto do meio.
- Somar 3 tarefas favorece ainda mais a tripulação. Não serve junto com `inf8`.
- Nenhuma das duas variações resolve o desequilíbrio dos bots. A regra atual foi mantida. A decisão fica para depois de partidas com pessoas.
