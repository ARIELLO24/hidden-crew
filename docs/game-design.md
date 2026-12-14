# Game design (rascunho vivo)

## Premissa
Estação Ferrugem-7, em órbita baixa. 4–10 jogadores. Tripulação faz manutenção; infiltrados fingem trabalhar e
provocam falhas **fictícias e abstratas** (iluminação reduzida, comunicação do mapa suspensa, desafio coletivo de
restauração). Desativação de personagem é uma transição não gráfica para modo espectador.

## Mapa
Seis áreas: Átrio Central (spawn e futura mesa de reunião), Energia, Comunicação, Laboratório, Jardim Orbital e
Manutenção. Corredores formam laços (Energia↔Comunicação pelo corredor norte; Jardim↔Manutenção↔Laboratório pelo sul)
para que não exista um único gargalo. Portas estão registradas no conteúdo para sabotagens futuras.

## Tarefas
| Tipo | Estado | Mecânica |
| --- | --- | --- |
| Combinar símbolos | Jogável | Reproduzir sequência de 4 glifos num teclado de 8. Erro zera. Duração mínima plausível: 1,5 s. |
| Ordenar cartões de calibração | Jogável | 5 cartões (valores 10–99); escolher do menor ao maior. Fora de ordem zera. Mínimo: 2 s. |
| Alinhar frequências | Jogável | Amplitude e frequência de 1 a 5; o início nunca coincide com o alvo em nenhum eixo. "Travar" errado conta erro. Mínimo: 2,5 s. |

Online, o servidor gera o quebra-cabeça (semente do `crypto`), aplica cada ação e só credita a tarefa quando passa a
duração mínima desde a abertura. Afastar-se do terminal cancela a tarefa.

## Fases da partida
`LOBBY → COUNTDOWN → PLAYING → MEETING → VOTING → RESOLUTION → PLAYING | FINISHED`, `FINISHED → LOBBY` (voltar ao lobby
ou revanche, que segue direto para COUNTDOWN). MEETING é a discussão (30 s), VOTING a votação (30 s) e RESOLUTION mostra
o desfecho por 4 s.

## Regras da partida (valores iniciais em `MATCH_CONFIG`)
| Regra | Valor |
| --- | --- |
| Infiltrados | 1 com 4–6 jogadores; 2 com 7–10. Sorteio no servidor (`crypto.randomInt`). Infiltrados sabem quem são os aliados. |
| Tarefas | 4 por tripulante, sorteadas entre os 6 terminais. Infiltrados não têm tarefas. |
| Visão | Tripulação 104 px (6,5 tiles), infiltrados 128 px, tripulação com iluminação reduzida 48 px. Paredes bloqueiam; móveis não. |
| Desativar | Só infiltrado ativo, alvo tripulante ativo a até 24 px e visível. Recarga 25 s; 12 s no início e após cada reunião. Deixa um sinalizador na cor da vítima. |
| Espectador | Quem é desativado vira espectador: anda, vê todos (e os outros espectadores), não interage, não fala na reunião e não é visto por ativos. Suas tarefas pendentes saem do total. |
| Sabotagens | Só uma por vez; recarga compartilhada de 30 s (12 s no início). Iluminação: reduz a visão da tripulação até o reparo na Energia. Comunicação: esconde a lista e o progresso de tarefas até o reparo na Comunicação. Restauração: 45 s para dois jogadores segurarem ao mesmo tempo os consoles do Laboratório e da Manutenção. |
| Reunião | Relatando um sinalizador visível a até 32 px, ou no console do Átrio (1 por jogador). Bloqueada durante a restauração. Todos voltam ao spawn, tarefas abertas fecham, sinalizadores somem. Discussão de 30 s com até 12 frases por jogador; frases continuam liberadas na votação. |
| Votação | Um voto por jogador ativo, em outro jogador ativo ou "pular"; sem troca e sem votar em si. Durante a votação todos veem **quem** já votou, não em quem. Acaba no prazo ou quando todos os ativos conectados votaram. |
| Apuração | Sai quem tiver mais votos que qualquer outro jogador **e** mais que "pular". Empate no topo ou "pular" igual/maior: ninguém sai. Quem não votou se absteve. Na resolução os votos ficam abertos (quem votou em quem). O papel de quem sai **não** é revelado até o fim da partida. |
| Desconexão na votação | Quem caiu não é esperado; o voto já dado vale. Se a pessoa não voltar dentro da tolerância de reconexão (30 s), ela sai da partida e os votos dela e nela são descartados. Quem reconecta recebe a reunião com o próprio voto. |
| Vitória (ordem fixa) | 1. nenhum infiltrado ativo → tripulação; 2. prazo da restauração esgotado → infiltrados; 3. infiltrados ativos ≥ tripulantes ativos → infiltrados; 4. todas as tarefas → tripulação. Avaliada a cada tick em PLAYING e uma vez no fim da RESOLUTION (durante a reunião, não), para que todos vejam o resultado da votação antes do fim. |
| Revanche | No resultado, o anfitrião escolhe "Revanche" (contagem imediata com todos os conectados, papéis sorteados de novo) ou "Voltar ao lobby". |
| Saída | Quem sai durante a partida deixa de contar, mas o papel aparece no resultado. |

## Comunicação
Reuniões com frases predefinidas (`MEETING_PHRASES`). Sem chat livre e sem voz no MVP.

## Acessibilidade
- Cada cor de jogador tem emblema de forma própria no peito.
- Terminais: estado indicado por forma (marcador em losango, sinal de confirmação) além da cor.
- Reduzir movimento: câmera travada, sem marcador pulsando, sem tremor de erro.
- Tarefa operável só por teclado (Tab/Enter ou atalhos 1–8), com mensagens em `aria-live`.
