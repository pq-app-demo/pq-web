import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDemo } from '../context/DemoContext';
import type { DemoScenario } from '../lib/types';

type PanelChoice = DemoScenario | 'not_connected';

const CHOICES: Array<{ id: PanelChoice; title: string; text: string }> = [
  {
    id: 'not_connected',
    title: 'Not connected',
    text: 'No wallet yet. Start from the home page and click Connect wallet.',
  },
  {
    id: 'exposed',
    title: 'Used wallet',
    text: 'It has sent 12 transactions, so its public key is on chain.',
  },
  {
    id: 'unused',
    title: 'Unused wallet',
    text: 'It has never sent a transaction, so its public key is still hidden.',
  },
  {
    id: 'upgraded',
    title: 'Upgraded wallet',
    text: 'It has a smart account, and the post-quantum key is in this browser.',
  },
  {
    id: 'key_missing',
    title: 'Upgraded, key missing',
    text: 'It has a smart account, but the post-quantum key is not in this browser.',
  },
];

/** A tab on the right edge that opens a panel for switching the sample wallet to another state. */
export function DemoPanel() {
  const { isConnected, riskState, isUpgraded, holdsAccountKey, startDemo, disconnectWallet } =
    useDemo();
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const tabRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // Follows the wallet itself, so it also changes when the visitor upgrades or restores a key
  let current: PanelChoice | null = null;
  if (!isConnected) current = 'not_connected';
  else if (isUpgraded) current = holdsAccountKey ? 'upgraded' : 'key_missing';
  else if (riskState === 'vulnerable') current = 'exposed';
  else if (riskState === 'unexposed') current = 'unused';

  const closePanel = () => {
    setIsOpen(false);
    tabRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    closeRef.current?.focus();

    const closeFromOutside = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePanel();
    };

    document.addEventListener('pointerdown', closeFromOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [isOpen]);

  const handleChoose = (choice: PanelChoice) => {
    if (choice === 'not_connected') disconnectWallet();
    else startDemo(choice);
    closePanel();
  };

  return (
    <aside ref={panelRef} aria-label="Demo setup">
      <button
        ref={tabRef}
        type="button"
        className="demo-tab"
        aria-label="Demo setup"
        title="Demo setup"
        aria-expanded={isOpen}
        aria-controls="demo-panel"
        onClick={() => setIsOpen(true)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>

      {isOpen && (
        <div id="demo-panel" className="demo-panel">
          <div className="demo-panel-head">
            <h2 className="b-h4">Demo setup</h2>
            <button
              ref={closeRef}
              type="button"
              className="demo-panel-close"
              aria-label="Close demo setup"
              onClick={closePanel}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <p className="b-small">
            Choose the state of the sample wallet. Each choice starts the demo over.
          </p>

          <ul className="demo-scenarios">
            {CHOICES.map(({ id, title, text }) => (
              <li key={id}>
                <button
                  type="button"
                  className="demo-scenario"
                  aria-current={current === id ? 'true' : undefined}
                  onClick={() => handleChoose(id)}
                >
                  <span className="demo-scenario-head">
                    <span className="b-label">{title}</span>
                    {current === id && <span className="b-small">Current</span>}
                  </span>
                  <span className="b-small">{text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
