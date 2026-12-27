import { useEffect, useRef } from 'react';
import { DemoPanel } from './components/DemoPanel';
import { Header } from './components/Header';
import { ReceiveHistorySection } from './components/ReceiveHistorySection';
import { SendSection } from './components/SendSection';
import { ThreatSection } from './components/ThreatSection';
import { ToastStack } from './components/ToastStack';
import { UpgradeSection } from './components/UpgradeSection';
import { useDemo } from './context/DemoContext';

export function App() {
  const { activeTab } = useDemo();
  const previousTabRef = useRef(activeTab);

  useEffect(() => {
    if (previousTabRef.current !== activeTab) {
      previousTabRef.current = activeTab;
      window.scrollTo(0, 0);
    }
  }, [activeTab]);

  return (
    <div className="app-shell">
      <Header />

      <main className="main-stage">
        <div className="b-page">
          {activeTab === 'threat' && <ThreatSection />}
          {activeTab === 'upgrade' && <UpgradeSection />}
          {activeTab === 'send' && <SendSection />}
          {activeTab === 'activity' && <ReceiveHistorySection />}
        </div>
      </main>

      <footer className="site-footer">
        <div className="b-page footer-inner">
          <img
            className="brand-logo"
            src="/bramus-logo-small-color.svg"
            alt="Bramus"
            width={148}
            height={28}
          />
          <p className="footer-note">
            Post-quantum security for onchain keys · simulated demo
          </p>
        </div>
      </footer>

      <DemoPanel />
      <ToastStack />
    </div>
  );
}

export default App;
