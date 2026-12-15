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
          pelas salas. Um infiltrado (dois a partir de 7 pessoas) finge trabalhar, provoca falhas fictícias e desativa tripulantes,
          que passam a assistir como espectadores. Ninguém vê o papel dos outros, e cada um só enxerga o que está perto.
        </p>
        <p>
          Quem encontrar um sinalizador de desativação pode relatá-lo; cada pessoa também tem uma reunião de emergência no console do
          Átrio. Na reunião todos conversam com frases prontas e depois votam: cada pessoa ativa tem um voto (ou pula), sem troca.
          Sai da estação quem tiver mais votos que qualquer outro e mais que os pulos; empate não tira ninguém, e o papel de quem
          sai continua em segredo até o fim.
        </p>
        <p>
          A tripulação vence ao completar as tarefas ou tirar todos os infiltrados; os infiltrados vencem ao igualar o número de
          tripulantes ativos ou se o desafio de restauração não for resolvido a tempo. No fim, o anfitrião pode pedir revanche.
        </p>
        <p className="note">
          As três tarefas também podem ser praticadas no treinamento local, que começa com um tutorial curto. O volume dos
          efeitos fica em Configurações. No celular e no tablet (de preferência deitado), um joystick e o botão Usar aparecem
          na tela; dá para ligar ou desligar em Configurações.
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
          <dd>Atalhos do teclado de glifos (símbolos) ou dos cartões (calibração)</dd>
          <dt>
            setas e <kbd>Enter</kbd>
          </dt>
          <dd>Ajustar e travar a onda na tarefa de frequências</dd>
          <dt>
            <kbd>Q</kbd>
          </dt>
          <dd>Desativar o tripulante mais próximo (só infiltrados, online)</dd>
          <dt>
            <kbd>Esc</kbd>
          </dt>
          <dd>Fechar tarefa, pausar ou abrir o menu da partida</dd>
        </dl>

        <h2>Terminais</h2>
        <p>
          Terminais com tela ciano e o marcador em losango têm tarefa disponível. Tela verde com o sinal de confirmação indica uma
          tarefa concluída. Tela apagada indica um console de ação, que só funciona online. Durante uma falha, um losango laranja
          marca o console que resolve o problema.
        </p>
      </section>
    </Page>
  );
}
