import { useCallback, useState } from 'react';
import type { JoinIntent } from './network/OnlineSession';
import { loadSession } from './network/sessionStore';
import { HowToPlay } from './ui/HowToPlay';
import { MainMenu } from './ui/MainMenu';
import { OnlineEntry } from './ui/OnlineEntry';
import { OnlineView } from './ui/OnlineView';
import { SettingsPanel } from './ui/SettingsPanel';
import { TrainingView } from './ui/TrainingView';

export type Screen = 'menu' | 'training' | 'settings' | 'howto' | 'create' | 'join';

type View = { screen: Screen; error?: string | null } | { screen: 'online'; intent: JoinIntent };

/** Com sessão salva nesta aba (ex.: página recarregada), volta direto para a sala. */
function initialView(): View {
  const s = loadSession();
  return s ? { screen: 'online', intent: { kind: 'resume', code: s.code, token: s.token } } : { screen: 'menu' };
}

export function App() {
  const [view, setView] = useState<View>(initialView);
  const go = useCallback((screen: Screen) => setView({ screen }), []);
  const back = useCallback(() => setView({ screen: 'menu' }), []);

  const exitOnline = useCallback(
    (error?: string) =>
      setView((v) => {
        if (v.screen !== 'online' || !error) return { screen: 'menu' };
        const kind = v.intent.kind;
        return kind === 'resume' ? { screen: 'menu' } : { screen: kind, error };
      }),
    [],
  );

  switch (view.screen) {
    case 'online':
      return <OnlineView intent={view.intent} onExit={exitOnline} />;
    case 'training':
      return <TrainingView onExit={back} />;
    case 'settings':
      return <SettingsPanel onBack={back} />;
    case 'howto':
      return <HowToPlay onBack={back} />;
    case 'create':
    case 'join':
      return (
        <OnlineEntry
          key={view.screen}
          mode={view.screen}
          error={view.error}
          onBack={back}
          onSubmit={(intent) => setView({ screen: 'online', intent })}
        />
      );
    default:
      return <MainMenu onNavigate={go} />;
  }
}
