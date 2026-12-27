import { ChevronDown } from 'lucide-react';
import type { Address } from 'viem';
import { PQ_REGISTER_ADDRESS, PQ_VERIFY_ADDRESS, SWEEPER_ADDRESS } from '../config/contracts';
import { useDemo } from '../context/DemoContext';
import { formatAmount, shortenHex } from '../lib/intent';
import { ConnectWalletAction } from './ConnectWalletAction';
import { ContractLink } from './ContractLink';
import { CopyAddressButton } from './CopyAddressButton';
import { KeyMatrixVisual } from './KeyMatrixVisual';
import { PageHero } from './PageHero';
import { RestoreKeyBackup } from './RestoreKeyBackup';
import { UpgradeSteps } from './UpgradeSteps';

const WALLET_CHECKS = [
  { title: 'Transactions sent', text: 'After even one, the public key is on chain.' },
  { title: 'tBNB and PQD balances', text: 'What this wallet holds on testnet.' },
  { title: 'Smart account', text: 'Whether this wallet already has one.' },
];

export function UpgradeSection() {
  const {
    setActiveTab,
    isConnected,
    accountAddress,
    portfolio,
    riskState,
    smartAccount,
    isUpgraded,
    hasAssetsToMove,
    localKeyPair,
    holdsAccountKey,
    isKeyBackedUp,
    downloadKeyBackup,
    autoTransferStatus,
    autoTransferAction,
    upgradeProgress,
    isUpgrading,
    startUpgrade,
  } = useDemo();

  if (!isConnected || !accountAddress) {
    return (
      <PageHero
        titleId="upgrade-stage-title"
        title="Check if your key is exposed"
        text="We count the transactions your wallet has sent on testnet. After even one, its public key is on chain."
      >
        <ConnectWalletAction label="Check my wallet" />
        <p className="b-small">The check only reads public data. You sign nothing.</p>
      </PageHero>
    );
  }

  const { stage, failedStep } = upgradeProgress;
  const activeStep = stage === 'failed' ? failedStep : stage;
  const currentStep =
    activeStep && activeStep !== 'idle' && activeStep !== 'completed' ? activeStep : null;
  const lostAccountKey = isUpgraded && !isUpgrading && !holdsAccountKey;
  const canStart =
    portfolio !== null && stage !== 'failed' && !isUpgrading && !lostAccountKey;
  const isDone = isUpgraded && !isUpgrading && stage !== 'failed' && !hasAssetsToMove;

  const isChecking = portfolio === null;
  const showsSteps = currentStep !== null || (canStart && !isUpgraded);

  let heading = 'Checking your wallet';
  let summary = 'Reading public data on testnet. You sign nothing.';
  let stateClass = '';
  let stateLabel = 'Not checked yet';

  if (lostAccountKey) {
    heading = 'Your key is not in this browser';
    summary =
      'Without your post-quantum key, assets can go into the smart account but not out. Restore the key from your backup file, or open the browser that created it.';
    if (autoTransferStatus !== 'off') {
      summary +=
        ' PQD still moves in by itself. You can turn that off in the wallet menu.';
    }
    stateClass = 'new';
    stateLabel = 'Post-quantum key';
  } else if (isDone) {
    heading = 'Your account is upgraded';
    summary = 'Every transfer from your smart account needs both of your keys.';
    stateClass = 'new';
    stateLabel = 'Post-quantum key';
  } else if (isUpgraded) {
    heading = 'Some assets have not moved yet';
    summary =
      'Your smart account is ready, but your EOA wallet still holds assets that its exposed key alone can move.';
    stateClass = 'exposed';
    stateLabel = 'Exposed key';
  } else if (riskState === 'vulnerable') {
    heading = 'This wallet’s key is exposed';
    const sentCount =
      portfolio?.eoaNonce === 1 ? '1 transaction' : `${portfolio?.eoaNonce} transactions`;
    summary = `It has sent ${sentCount}, so its public key is on chain. A large enough quantum computer could use it to work out the private key. Upgrade to a smart account that needs two keys.`;
    stateClass = 'exposed';
    stateLabel = 'Exposed key';
  } else if (riskState === 'unexposed') {
    heading = 'Your public key is still hidden';
    summary =
      'This wallet has never sent a transaction, so its public key is not on chain yet. The first transaction will put it there. You can already upgrade to a smart account that needs two keys.';
    stateLabel = 'Not exposed yet';
  }

  if (isUpgrading) {
    heading = 'Upgrading your account';
    summary = 'Keep this page open and confirm each request in your wallet.';
  }

  const isSettled = riskState !== 'scanning';

  let keyNote = 'Restore it from your backup file to move assets out.';
  if (holdsAccountKey) {
    keyNote = isKeyBackedUp
      ? 'Stored in this browser. Keep your backup file in case the browser clears its storage.'
      : 'Stored only in this browser. Without it, assets in the smart account cannot be moved out.';
  }

  const hasRightColumn = isChecking || showsSteps;

  return (
    <div className="upgrade-layout">
      <section
        className={`upgrade-top ${hasRightColumn ? '' : 'is-single'}`}
        aria-labelledby="upgrade-stage-title"
      >
        <div className="upgrade-copy">
          <span className={`b-state ${stateClass}`}>{stateLabel}</span>

          <h1 id="upgrade-stage-title" className="b-h1">
            {heading}
          </h1>

          <p className="b-lead">{summary}</p>

          {isChecking && (
            <div className="checking-meta">
              <div className="checking-meta-row">
                <span className="b-small">Wallet</span>
                <AccountAddress address={accountAddress} copyLabel="Copy wallet address" />
              </div>
              <div className="checking-meta-row">
                <span className="b-small">Network</span>
                <span className="b-label">Testnet</span>
              </div>
            </div>
          )}

          <div className="stack-16" aria-live="polite">
            {lostAccountKey && <RestoreKeyBackup />}

            {isDone && !lostAccountKey && (
              <div className="action-row">
                <button
                  type="button"
                  className="b-button"
                  onClick={() => setActiveTab('send')}
                >
                  Send a transfer
                </button>
              </div>
            )}

            {canStart && !isDone && !showsSteps && (
              <div className="action-row">
                <button
                  type="button"
                  className="b-button"
                  onClick={() => void startUpgrade()}
                  disabled={autoTransferAction !== 'idle'}
                >
                  {isUpgraded ? 'Move the rest' : 'Upgrade my account'}
                </button>
              </div>
            )}
          </div>
        </div>

        {isChecking && (
          <div className="b-frame">
            <div className="b-card">
              <div className="upgrade-step-head">
                <h2 className="b-h4">Checking on testnet</h2>
                <span className="b-small">Public data only</span>
              </div>

              <ul className="checking-list" aria-label="Wallet checks in progress">
                {WALLET_CHECKS.map(({ title, text }) => (
                  <li key={title}>
                    <div className="upgrade-step-head">
                      <h3 className="b-subhead">{title}</h3>
                      <span className="upgrade-step-status">Reading…</span>
                    </div>
                    <p className="b-small">{text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {showsSteps && (
          <div className="b-frame">
            <div className="b-card">
              <UpgradeSteps
                currentStep={currentStep}
                canContinue={!lostAccountKey}
                onStart={() => void startUpgrade()}
              />
            </div>
          </div>
        )}
      </section>

      {isChecking && !smartAccount && (
        <section className="b-frame" aria-label="Account preview while checking">
          <div className="accounts-grid">
            <article className="b-card">
              <div>
                <div className="account-card-head">
                  <div>
                    <h2 className="b-h3">EOA wallet</h2>
                    <AccountAddress address={accountAddress} copyLabel="Copy EOA wallet address" />
                  </div>
                </div>

                <dl className="account-specs" style={{ marginTop: 24 }}>
                  <div className="account-spec-row">
                    <dt>Signature</dt>
                    <dd>ECDSA</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>tBNB balance</dt>
                    <dd>Reading…</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>PQD balance</dt>
                    <dd>Reading…</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>Transactions sent</dt>
                    <dd>Reading…</dd>
                  </div>
                </dl>
              </div>

              <div className="account-card-foot">
                <span className="b-state">Not checked yet</span>
                <p className="b-small">Checking whether its public key is on chain.</p>
              </div>
            </article>

            <article className="b-card">
              <div>
                <div className="account-card-head">
                  <div>
                    <h2 className="b-h3">Smart account</h2>
                    <p className="b-small" style={{ marginTop: 8 }}>
                      Looking for your smart account…
                    </p>
                  </div>
                </div>

                <dl className="account-specs" style={{ marginTop: 24 }}>
                  <div className="account-spec-row">
                    <dt>Signature</dt>
                    <dd>ECDSA + ML-DSA-65</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>tBNB balance</dt>
                    <dd>—</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>PQD balance</dt>
                    <dd>—</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>Account nonce</dt>
                    <dd>—</dd>
                  </div>
                </dl>
              </div>

              <div className="account-card-foot">
                <span className="b-state">Not checked yet</span>
                <p className="b-small">
                  If this wallet already has one, its details will appear here.
                </p>
              </div>
            </article>
          </div>
        </section>
      )}

      {smartAccount && (
        <section className="b-frame" aria-label="Your accounts">
          <div className="accounts-grid">
            <article className="b-card">
              <div>
                <div className="account-card-head">
                  <div>
                    <h2 className="b-h3">EOA wallet</h2>
                    <AccountAddress address={accountAddress} copyLabel="Copy EOA wallet address" />
                  </div>
                </div>

                <dl className="account-specs" style={{ marginTop: 24 }}>
                  <div className="account-spec-row">
                    <dt>Signature</dt>
                    <dd>ECDSA</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>tBNB balance</dt>
                    <dd>{formatBalance(portfolio?.eoaNative)}</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>PQD balance</dt>
                    <dd>{formatBalance(portfolio?.eoaToken)}</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>Transactions sent</dt>
                    <dd>{portfolio ? portfolio.eoaNonce.toString() : '—'}</dd>
                  </div>
                </dl>
              </div>

              <div className="account-card-foot" aria-live="polite">
                {riskState === 'scanning' && (
                  <span className="b-state">Not checked yet</span>
                )}
                {isSettled && isDone && (
                  <>
                    <span className="b-state">Pays gas only</span>
                    <p className="b-small">
                      It pays the gas for transfers from your smart account.
                    </p>
                  </>
                )}
                {isSettled && !isDone && riskState === 'vulnerable' && (
                  <>
                    <span className="b-state exposed">Exposed key</span>
                    <p className="b-small">
                      Its public key is on chain after {portfolio?.eoaNonce} transaction
                      {portfolio?.eoaNonce === 1 ? '' : 's'}.
                    </p>
                  </>
                )}
                {isSettled && !isDone && riskState === 'unexposed' && (
                  <>
                    <span className="b-state">Not exposed yet</span>
                    <p className="b-small">This wallet has never sent a transaction.</p>
                  </>
                )}
              </div>
            </article>

            <article className="b-card ink">
              <div>
                <div className="account-card-head">
                  <div>
                    <h2 className="b-h3">Smart account</h2>
                    <AccountAddress
                      address={smartAccount.address}
                      copyLabel="Copy smart account address"
                    />
                  </div>
                </div>

                <dl className="account-specs" style={{ marginTop: 24 }}>
                  <div className="account-spec-row">
                    <dt>Signature</dt>
                    <dd>ECDSA + ML-DSA-65</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>tBNB balance</dt>
                    <dd>{formatBalance(smartAccount.native)}</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>PQD balance</dt>
                    <dd>{formatBalance(smartAccount.token)}</dd>
                  </div>
                  <div className="account-spec-row">
                    <dt>Account nonce</dt>
                    <dd>{smartAccount.nonce.toString()}</dd>
                  </div>
                </dl>
              </div>

              <div className="account-card-foot">
                <span className="b-state new">Post-quantum key</span>
                <p className="b-small">Every transfer needs both keys.</p>
              </div>
            </article>
          </div>

          <KeyMatrixVisual
            pkHex={holdsAccountKey ? (localKeyPair?.pkHex ?? null) : null}
            note={keyNote}
            backedUp={isKeyBackedUp}
            onDownloadBackup={
              holdsAccountKey && !isUpgrading ? () => void downloadKeyBackup() : undefined
            }
          />
        </section>
      )}

      {smartAccount && (
        <details className="proof-details">
          <summary className="proof-summary">
            <span>Onchain details</span>
            <span className="proof-summary-meta">
              <span>
                {shortenHex(smartAccount.address, 6, 4)} · Nonce {smartAccount.nonce.toString()}
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </span>
          </summary>

          <div className="proof-body">
            <table className="b-table">
              <tbody>
                <tr>
                  <th scope="row">Smart account</th>
                  <td>
                    <span className="b-address">{shortenHex(smartAccount.address)}</span>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Post-quantum key hash</th>
                  <td>
                    <span className="b-address">
                      {shortenHex(smartAccount.pubKeyHash, 10, 8)}
                    </span>{' '}
                    <span className="b-small">
                      {holdsAccountKey
                        ? 'Matches the key in this browser'
                        : 'The key is not in this browser'}
                    </span>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Account nonce</th>
                  <td>
                    <span className="b-address">{smartAccount.nonce.toString()}</span>
                  </td>
                </tr>
                <tr>
                  <th scope="row">PQRegister</th>
                  <td>
                    <ContractLink address={PQ_REGISTER_ADDRESS} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">PQVerify</th>
                  <td>
                    <ContractLink address={PQ_VERIFY_ADDRESS} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">Sweeper</th>
                  <td>
                    <ContractLink address={SWEEPER_ADDRESS} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function formatBalance(units: bigint | undefined): string {
  return units === undefined ? '—' : formatAmount(units);
}

interface AccountAddressProps {
  address: Address;
  copyLabel: string;
}

function AccountAddress({ address, copyLabel }: AccountAddressProps) {
  return (
    <div className="account-card-addr">
      <span className="b-address">{shortenHex(address)}</span>
      <CopyAddressButton address={address} label={copyLabel} />
    </div>
  );
}
