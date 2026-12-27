import { type MouseEvent } from 'react';
import { useDemo } from '../context/DemoContext';
import { ROUTE_PATHS } from '../lib/router';
import type { ActiveTab } from '../lib/types';
import { WalletMenu } from './WalletMenu';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'upgrade', label: 'Upgrade' },
  { id: 'send', label: 'Transfer' },
  { id: 'activity', label: 'Activity' },
];

export function Header() {
  const {
    activeTab,
    setActiveTab,
    isConnected,
    startDemo,
  } = useDemo();

  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, tab: ActiveTab) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setActiveTab(tab);
  };

  return (
    <header className="top-header">
      <div className="b-page">
        <div className="header-bar">
          <div className="header-left">
            <div className="brand-lockup">
              <a
                href={ROUTE_PATHS.threat}
                className="brand-home"
                onClick={(e) => handleNavClick(e, 'threat')}
                aria-current={activeTab === 'threat' ? 'page' : undefined}
                aria-label="Bramus home"
              >
                <img
                  className="brand-logo"
                  src="/bramus-logo-small-color.svg"
                  alt=""
                  width={148}
                  height={28}
                />
              </a>
              <span className="header-network-note">simulated demo</span>
            </div>

            <nav className="header-nav" aria-label="Main">
              {NAV_ITEMS.map(({ id, label }) => (
                <a
                  key={id}
                  href={ROUTE_PATHS[id]}
                  className={`nav-link ${activeTab === id ? 'active' : ''}`}
                  onClick={(e) => handleNavClick(e, id)}
                  aria-current={activeTab === id ? 'page' : undefined}
                >
                  {label}
                </a>
              ))}
            </nav>
          </div>

          <div className="header-right">
            {isConnected ? (
              <WalletMenu />
            ) : (
              <button
                type="button"
                className="b-button second small"
                onClick={() => startDemo()}
              >
                Connect wallet
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
