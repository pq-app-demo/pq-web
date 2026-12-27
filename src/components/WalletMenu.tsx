import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDemo } from '../context/DemoContext';
import { formatAmount, shortenHex } from '../lib/intent';
import { AutoTransferSection } from './AutoTransferSection';
import { CopyAddressButton } from './CopyAddressButton';

function formatBalance(units: bigint | undefined): string {
  return units === undefined ? '—' : formatAmount(units);
}

/** Sample wallet button and flat menu with the EOA address, balances, automatic PQD transfer, and disconnect. */
export function WalletMenu() {
  const {
    accountAddress,
    portfolio,
    smartAccount,
    isUpgraded,
    tokenBalance,
    dismissAutoTransferError,
    disconnectWallet,
  } = useDemo();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const eoaAddress = accountAddress ?? '';
  const upgradeStatus = isUpgraded ? 'Upgraded' : 'Not upgraded';

  useEffect(() => {
    if (!isOpen) return;

    const closeFromOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener('pointerdown', closeFromOutside);
    document.addEventListener('focusin', closeFromOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside);
      document.removeEventListener('focusin', closeFromOutside);
      document.removeEventListener('keydown', closeWithEscape);
      dismissAutoTransferError();
    };
  }, [isOpen, dismissAutoTransferError]);

  return (
    <div className="header-wallet" ref={menuRef}>
      <span className="header-balance">
        {formatBalance(portfolio?.eoaNative)} <span>tBNB</span>
      </span>

      <button
        ref={triggerRef}
        type="button"
        className="header-address"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls="wallet-menu"
        aria-label={`Account ${shortenHex(eoaAddress)}${portfolio ? `, ${upgradeStatus}` : ''}`}
      >
        {portfolio && (
          <span
            className={`header-status-dot ${isUpgraded ? 'is-new' : ''}`}
            aria-hidden="true"
          />
        )}
        <span className="mono">{shortenHex(eoaAddress)}</span>
        <ChevronDown size={15} className="header-chevron" aria-hidden="true" />
      </button>

      {isOpen && (
        <div id="wallet-menu" className="wallet-menu">
          <div className="wallet-account">
            <span className="wallet-account-name">EOA wallet</span>
            <div className="wallet-account-addr">
              <span className="mono">{shortenHex(eoaAddress)}</span>
              <CopyAddressButton address={eoaAddress} label="Copy EOA wallet address" />
            </div>
            <dl className="wallet-account-balances">
              <div>
                <dt>tBNB</dt>
                <dd>{formatBalance(portfolio?.eoaNative)}</dd>
              </div>
              <div>
                <dt>PQD</dt>
                <dd>{formatBalance(portfolio ? tokenBalance : undefined)}</dd>
              </div>
            </dl>
          </div>

          {smartAccount && <AutoTransferSection onLeave={() => setIsOpen(false)} />}

          <button
            type="button"
            className="b-button second small wallet-menu-disconnect"
            onClick={disconnectWallet}
          >
            Disconnect wallet
          </button>
        </div>
      )}
    </div>
  );
}
