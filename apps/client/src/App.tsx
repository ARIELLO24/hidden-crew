import { useState } from 'react';
import { HowToPlay } from './ui/HowToPlay';
import { MainMenu } from './ui/MainMenu';
import { SettingsPanel } from './ui/SettingsPanel';
import { TrainingView } from './ui/TrainingView';

export type Screen = 'menu' | 'training' | 'settings' | 'howto';

export function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const back = () => setScreen('menu');
  switch (screen) {
    case 'training':
      return <TrainingView onExit={back} />;
    case 'settings':
      return <SettingsPanel onBack={back} />;
    case 'howto':
      return <HowToPlay onBack={back} />;
    default:
      return <MainMenu onNavigate={setScreen} />;
  }
}
