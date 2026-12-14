import { Page } from './Page';
import { keyLabel, useSettings } from '../state/settings';

export function HowToPlay({ onBack }: { onBack: () => void }) {
  const { interactKey } = useSettings();
  return (
    <Page title="Como jogar" onBack={onBack}>
      <section className="prose">
        <h2>A partida</h2>
        <p>
          De 4 a 10 pessoas dividem a Estação Ferrugem-7. A maioria é <strong>tripulação</strong>: completa tarefas de manutenção
          pelas salas. Alguns são <strong>infiltrados</strong>: fingem trabalhar e provocam falhas fictícias na estação. Ninguém
          vê o papel dos outros.
        </p>
        <p>
          Quando algo parece errado, qualquer um pode convocar uma reunião. Todos discutem com frases rápidas e votam. A tripulação
          vence ao completar as tarefas ou ao identificar todos os infiltrados.
        </p>
        <p className="note">
          Protótipo: o modo online já tem salas por código, lobby e movimentação sincronizada. Papéis, tarefas online, reuniões e
          votação chegam nas próximas etapas; as tarefas podem ser testadas no treinamento local.
        </p>

        <h2>Controles</h2>
        <dl className="controls">
          <dt>
            <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ou setas
          </dt>
          <dd>Mover</dd>
          <dt>
            <kbd>{keyLabel(interactKey)}</kbd>
          </dt>
          <dd>Usar o terminal próximo (pode ser trocada em Configurações)</dd>
          <dt>
            <kbd>1</kbd>–<kbd>8</kbd>
          </dt>
          <dd>Atalhos do teclado de glifos na tarefa de símbolos</dd>
          <dt>
            <kbd>Esc</kbd>
          </dt>
          <dd>Fechar tarefa ou pausar</dd>
        </dl>

        <h2>Terminais</h2>
        <p>
          Terminais com tela ciano e o marcador em losango têm tarefa disponível. Tela verde com o sinal de confirmação indica uma
          tarefa concluída. Tela apagada indica um terminal offline.
        </p>
      </section>
    </Page>
  );
}
