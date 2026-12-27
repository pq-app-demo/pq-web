import { useDemo } from '../context/DemoContext';

interface AutoTransferSectionProps {
  /** Closes the wallet menu so the page it leads to is visible. */
  onLeave: () => void;
}

/**
 * Automatic PQD transfer control inside the wallet menu.
 * Its switch only changes once the approval is confirmed.
 */
export function AutoTransferSection({ onLeave }: AutoTransferSectionProps) {
  const {
    setActiveTab,
    isUpgrading,
    isSubmittingTransfer,
    holdsAccountKey,
    isKeyBackedUp,
    downloadKeyBackup,
    autoTransferStatus,
    autoTransferAction,
    autoTransferError,
    runAutoTransferAction,
  } = useDemo();

  const isOn = autoTransferStatus !== 'off';
  const isBusy = autoTransferAction !== 'idle';
  const isLocked = isBusy || isUpgrading || isSubmittingTransfer;

  const needsKey = !isOn && !holdsAccountKey;
  const needsBackup = !isOn && holdsAccountKey && !isKeyBackedUp;
  const movesWithoutKey = isOn && !holdsAccountKey;
  const needsApproval = holdsAccountKey && autoTransferStatus === 'low';

  let note = '';
  if (isBusy) note = 'Confirm in your wallet, then wait.';
  else if (movesWithoutKey) {
    note = 'PQD still moves to your smart account, but its key is not in this browser. Restore the key, or turn this off.';
  } else if (needsBackup) {
    note = 'Back up your key first. Without it, PQD in the smart account cannot be moved out.';
  } else if (needsApproval) {
    note = 'The approved amount is too low, so nothing moves.';
  }

  const isWarning = !isBusy && (movesWithoutKey || needsApproval);

  const handleRestoreKey = () => {
    setActiveTab('upgrade');
    onLeave();
  };

  return (
    <div className="auto-transfer">
      <div className="auto-transfer-row">
        <span id="auto-transfer-title" className="auto-transfer-title">
          Automatic transfer
        </span>

        {needsKey && (
          <button type="button" className="b-link" onClick={handleRestoreKey}>
            Restore key
          </button>
        )}

        {needsBackup && (
          <button
            type="button"
            className="b-link"
            onClick={() => void downloadKeyBackup()}
          >
            Back up key
          </button>
        )}

        {!needsKey && !needsBackup && (
          <button
            type="button"
            role="switch"
            className="auto-transfer-switch"
            aria-checked={isOn}
            aria-busy={isBusy}
            aria-labelledby="auto-transfer-title"
            aria-describedby="auto-transfer-note"
            disabled={isLocked}
            onClick={() => void runAutoTransferAction(isOn ? 'turning_off' : 'turning_on')}
          >
            <span className="auto-transfer-switch-knob" aria-hidden="true" />
          </button>
        )}
      </div>

      <div id="auto-transfer-note" className="auto-transfer-note" aria-live="polite">
        {note && (
          <p className={isWarning ? 'is-error' : ''}>
            {note}
            {needsApproval && !isBusy && (
              <button
                type="button"
                className="b-link auto-transfer-inline-action"
                disabled={isLocked}
                onClick={() =>
                  void (isKeyBackedUp ? runAutoTransferAction('turning_on') : downloadKeyBackup())
                }
              >
                {isKeyBackedUp ? 'Approve again' : 'Back up key first'}
              </button>
            )}
          </p>
        )}

        {autoTransferError && (
          <p className="is-error" role="alert">
            {autoTransferError}
          </p>
        )}
      </div>
    </div>
  );
}
