# Assets e licenças

Todos os assets visuais atuais são **originais e gerados por código** neste repositório. Nenhuma imagem,
som, fonte ou sprite de terceiros é distribuído.

| Asset | Origem | Arquivo |
| --- | --- | --- |
| Tiles do mapa (piso, grade, jardim, laboratório, parede, espaço) | Procedural | `apps/client/src/game/art/mapArt.ts` |
| Props (terminal, gerador, caixa, canteiro, tanque, mesa, tubo, antena) | Procedural | `apps/client/src/game/art/propArt.ts` |
| Tripulante (3 direções × 4 quadros, 10 cores, 10 emblemas) | Procedural | `apps/client/src/game/art/characterArt.ts` |
| Glifos da tarefa de símbolos | SVG original | `apps/client/src/ui/tasks/glyphs.tsx` |
| Jardim: terra, musgo, pedras de passagem, flores; canteiros com 3 espécies de planta, luz de cultivo e irrigação (refeito na etapa 6) | Procedural | `mapArt.ts`, `propArt.ts` |
| Efeitos sonoros (13: passo, progresso/erro/conclusão de tarefa, papel, reunião, voto, resolução, sabotagem, restauração, desativação, vitória, derrota) | Sintetizados em tempo real (Web Audio: osciladores e ruído determinístico) | `apps/client/src/audio/sfx.ts` |
| Paleta | Original | `apps/client/src/game/art/palette.ts` |

Fontes: apenas fontes do sistema (`Bahnschrift`/`Segoe UI`/`Cascadia Mono` no Windows, com alternativas). Nenhuma
fonte é empacotada.

Áudio: nenhum arquivo de som. Os efeitos são gerados pelo navegador a partir das receitas em `sfx.ts` (autoria
própria, mesma licença do código). Se um dia entrar um arquivo de terceiros, registrar aqui autor, licença e link.
