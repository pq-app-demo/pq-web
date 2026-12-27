import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatEther } from 'viem';
import { useDemo } from '../context/DemoContext';
import { formatAmount, shortenHex } from '../lib/intent';
import type { SigningPhase, TransferRecord, TransferStatus } from '../lib/types';
import { PageHero } from './PageHero';
import { ReceivePanel } from './ReceivePanel';
import { TransferSignatures } from './TransferSignatures';

/** Filled in, so the first transfer takes one click. */
const SAMPLE_RECIPIENT = '0x5b8e2f4c91d7a36e08f1c2b94d6a7e350f9c1d82';
const SAMPLE_AMOUNT = '25';

type TransferView = 'send' | 'receive';

const TRANSFER_VIEWS: Array<{ id: TransferView; label: string }> = [
  { id: 'send', label: 'Send' },
  { id: 'receive', label: 'Receive' },
];

const DEADLINE_OPTIONS = [5, 15, 30, 60] as const;

const PHASE_LABELS: Record<SigningPhase, string> = {
  preparing: 'Preparing transfer…',
  mldsa_signing: 'Signing in this browser…',
  ecdsa_signing: 'Sign in your wallet…',
  submitting: 'Confirm in your wallet…',
  idle: 'Waiting for confirmation…',
};

const SUMMARIES: Record<SigningPhase, string> = {
  preparing: 'Checking the transfer before anything is signed.',
  mldsa_signing: 'Your post-quantum key signs first.',
  ecdsa_signing: 'Sign the message so your wallet key approves the transfer too.',
  submitting: 'This transaction carries both signatures to your smart account.',
  idle: 'The transaction is sent. Your smart account checks both signatures.',
};

/** Transfer view: send PQD with hybrid signatures, or display the EOA address to receive it. */
export function SendSection() {
  const {
    isConnected,
    accountAddress,
    setActiveTab,
    riskState,
    smartAccount,
    tokenBalance,
    holdsAccountKey,
    activeTransfer,
    startNewTransfer,
    isSubmittingTransfer,
    signingPhase,
    submitError,
    sendTransfer,
  } = useDemo();

  const [transferView, setTransferView] = useState<TransferView>('send');
  const [recipient, setRecipient] = useState(SAMPLE_RECIPIENT);
  const [amount, setAmount] = useState(SAMPLE_AMOUNT);
  const [deadlineMinutes, setDeadlineMinutes] = useState<number>(15);
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeTransfer || activeTransfer.status === 'Pending') return;
    resultRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [activeTransfer?.txHash, activeTransfer?.status]);

  if (!accountAddress || !smartAccount) {
    let emptyTitle = 'Upgrade your account first';
    if (isConnected && riskState === 'scanning') emptyTitle = 'Looking up your smart account';

    const isChecked = riskState === 'vulnerable' || riskState === 'unexposed';

    return (
      <PageHero
        titleId="transfer-empty-title"
        title={emptyTitle}
        text="Every transfer needs your wallet key and your post-quantum key. Upgrading creates the smart account that uses both."
        label={isChecked ? 'No smart account yet' : undefined}
      >
        <button type="button" className="b-button" onClick={() => setActiveTab('upgrade')}>
          Go to upgrade
        </button>
      </PageHero>
    );
  }

  const result = isSubmittingTransfer ? null : activeTransfer;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isSubmittingTransfer) return;

    void sendTransfer({ recipient: recipient.trim(), amount, deadlineMinutes });
  };

  return (
    <div className="transfer-layout">
      <div className="transfer-intro">
        <h1 className="b-h1">Transfer</h1>
        <p className="b-lead">
          {transferView === 'send'
            ? 'Send from your smart account. Every transfer needs both of your keys.'
            : 'Share this address to receive PQD. With automatic transfer on, it moves to your smart account by itself.'}
        </p>
        <div className="b-tabs" role="tablist" aria-label="Transfer direction">
          {TRANSFER_VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={transferView === id}
              onClick={() => setTransferView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="transfer-panel">
        {transferView === 'receive' ? (
          <ReceivePanel eoaAddress={accountAddress} tokenBalance={tokenBalance} />
        ) : (
          <>
            <div className="transfer-main">
              <div ref={resultRef} className="transfer-result" aria-live="polite">
                {result && <TransferResult transfer={result} />}
              </div>

              {result ? (
                <>
                  {submitError && <SubmitError message={submitError} />}

                  <div className="action-row">
                    <button
                      type="button"
                      className="b-button"
                      onClick={() => setActiveTab('activity')}
                    >
                      View activity
                    </button>
                    <button type="button" className="b-button second" onClick={startNewTransfer}>
                      Send another
                    </button>
                  </div>
                </>
              ) : (
                <form onSubmit={handleSubmit} className="stack-24">
                  {!holdsAccountKey && (
                    <div className="b-message error" role="alert">
                      <p className="b-message-title">Your post-quantum key is not in this browser</p>
                      <p className="b-small">
                        Restore it from your backup file on the Upgrade page, or open the browser
                        that created it.
                      </p>
                      <div>
                        <button
                          type="button"
                          className="b-link"
                          onClick={() => setActiveTab('upgrade')}
                        >
                          Restore key
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="b-field">
                    <div className="b-field-head">
                      <label htmlFor="pqc-amount">Amount</label>
                      <span className="transfer-balance">
                        {formatAmount(smartAccount.token)} PQD available
                        <button
                          type="button"
                          className="b-link"
                          onClick={() => setAmount(formatEther(smartAccount.token))}
                          disabled={isSubmittingTransfer || smartAccount.token === 0n}
                        >
                          Use all
                        </button>
                      </span>
                    </div>
                    <input
                      id="pqc-amount"
                      type="text"
                      inputMode="decimal"
                      className="input-sans"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      autoComplete="off"
                      disabled={isSubmittingTransfer}
                    />
                  </div>

                  <div className="b-field">
                    <label htmlFor="pqc-recipient">Recipient address</label>
                    <input
                      id="pqc-recipient"
                      type="text"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="0x…"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={isSubmittingTransfer}
                    />
                  </div>

                  <div className="b-field">
                    <span className="b-label" id="deadline-label">
                      Expires after
                    </span>
                    <div className="deadline-group" role="group" aria-labelledby="deadline-label">
                      {DEADLINE_OPTIONS.map((minutes) => (
                        <button
                          key={minutes}
                          type="button"
                          className={`deadline-option ${deadlineMinutes === minutes ? 'active' : ''}`}
                          aria-pressed={deadlineMinutes === minutes}
                          onClick={() => setDeadlineMinutes(minutes)}
                          disabled={isSubmittingTransfer}
                        >
                          {minutes} min
                        </button>
                      ))}
                    </div>
                    <span className="note">After this time, the transfer can no longer go through.</span>
                  </div>

                  {submitError && <SubmitError message={submitError} />}

                  <div className="transfer-submit">
                    <button
                      type="submit"
                      className="b-button"
                      disabled={isSubmittingTransfer || !holdsAccountKey}
                    >
                      {isSubmittingTransfer ? PHASE_LABELS[signingPhase] : 'Send with two keys'}
                    </button>
                    <p className="b-small" aria-live="polite">
                      {isSubmittingTransfer && SUMMARIES[signingPhase]}
                    </p>
                  </div>
                </form>
              )}
            </div>

            <TransferSignatures
              isSubmitting={isSubmittingTransfer}
              signingPhase={signingPhase}
              result={result}
            />
          </>
        )}
      </div>
    </div>
  );
}

const RESULT_TONE: Record<TransferStatus, string> = {
  Executed: 'new',
  Pending: '',
};

function TransferResult({ transfer }: { transfer: TransferRecord }) {
  const { heading, summary } = describeResult(transfer);

  return (
    <>
      <div className={`b-message ${RESULT_TONE[transfer.status]}`}>
        <h2 className="b-subhead">{heading}</h2>
        <p className="b-body">{summary}</p>
      </div>

      <dl className="account-specs">
        <div className="account-spec-row">
          <dt>Amount</dt>
          <dd>{formatAmount(transfer.amount)} PQD</dd>
        </div>
        <div className="account-spec-row">
          <dt>Recipient</dt>
          <dd>
            <span className="b-address">{shortenHex(transfer.recipient)}</span>
          </dd>
        </div>
        <div className="account-spec-row">
          <dt>Transaction</dt>
          <dd>
            <span className="b-address">{shortenHex(transfer.txHash)}</span>
          </dd>
        </div>
        <div className="account-spec-row">
          <dt>Signed hash</dt>
          <dd>
            <span className="b-address">{shortenHex(transfer.digest)}</span>
          </dd>
        </div>
        <div className="account-spec-row">
          <dt>Account nonce</dt>
          <dd>{transfer.intent.nonce.toString()}</dd>
        </div>
      </dl>
    </>
  );
}

function SubmitError({ message }: { message: string }) {
  return (
    <div className="b-message error" role="alert">
      <p className="b-message-title">Transfer not sent</p>
      <p className="b-small">{message}</p>
    </div>
  );
}

function describeResult({ status }: TransferRecord) {
  if (status === 'Executed') {
    return {
      heading: 'Your transfer went through',
      summary: 'Your smart account accepted both signatures and sent the PQD.',
    };
  }
  return {
    heading: 'Sent, waiting for confirmation',
    summary: 'Your smart account is checking both signatures.',
  };
}
