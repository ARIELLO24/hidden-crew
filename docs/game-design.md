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
| Ordenar cartões de calibração | Planejada (etapa 4) | Ordenar cartões em ordem crescente. |
| Alinhar frequências | Planejada (etapa 4) | Ajustar onda até coincidir com a referência. |

## Fases da partida
`LOBBY → COUNTDOWN → PLAYING → MEETING → VOTING → RESOLUTION → PLAYING | FINISHED`, `FINISHED → LOBBY`.
Especificado em `packages/shared/src/protocol/phase.ts` e testado. Regras ainda a definir (etapas 4–5):
empate e abstenção na votação, desconexão durante votação, condição de vitória dos infiltrados por sabotagem,
ordem de resolução de condições simultâneas.

## Comunicação
Reuniões com frases predefinidas (`MEETING_PHRASES`). Sem chat livre e sem voz no MVP.

## Acessibilidade
- Cada cor de jogador tem emblema de forma própria no peito.
- Terminais: estado indicado por forma (marcador em losango, sinal de confirmação) além da cor.
- Reduzir movimento: câmera travada, sem marcador pulsando, sem tremor de erro.
- Tarefa operável só por teclado (Tab/Enter ou atalhos 1–8), com mensagens em `aria-live`.
