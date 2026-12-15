import { useEffect } from 'react';
import { LiveStage } from './components/LiveStage';
import { OperatorPanel } from './components/OperatorPanel';
import { useGameSocket } from './lib/socket';
import { useGameStore } from './store/gameStore';

export function App() {
  useGameSocket();

  const panelVisible = useGameStore((s) => s.panelVisible);
  const togglePanel = useGameStore((s) => s.togglePanel);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        togglePanel();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePanel]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#07070a]">
      <main className="stage-wrapper flex h-full flex-1 items-center justify-center overflow-hidden bg-[#07070a]">
        <LiveStage />
      </main>
      {panelVisible && <OperatorPanel />}
    </div>
  );
}

export default App;
