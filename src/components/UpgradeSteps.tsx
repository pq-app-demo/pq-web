import type { ReactNode } from 'react';
import { useDemo } from '../context/DemoContext';
import type { UpgradeStep } from '../lib/types';

const STEP_INDEX: Record<UpgradeStep, number> = {
  keygen: 0,
  deploying: 1,
  approving: 2,
  moving_token: 2,
};

const STEP_TEXT: Record<UpgradeStep, string> = {
  keygen:
    'Creating your post-quantum key (ML-DSA-65) in this browser. It is never sent to us.',
  deploying:
    'Confirm one transaction in your wallet. It creates the smart account and links it to your wallet address.',
  approving:
    'Approve the Sweeper contract once, and PQD in your wallet moves to your smart account by itself. The contract cannot send it anywhere else.',
  moving_token: 'Confirm the transfer of your PQD to the smart account.',
};

type StepState = 'planned' | 'done' | 'running' | 'failed' | 'locked';

interface UpgradeStepsProps {
  currentStep: UpgradeStep | null;
  canContinue: boolean;
  onStart: () => void;
}

const STATE_LABEL: Record<StepState, string> = {
  planned: 'Planned',
  done: 'Done',
  running: 'In progress',
  failed: 'Stopped',
  locked: 'Waiting',
};

/** Upgrade flow as steps with a 3px bar on the left. */
export function UpgradeSteps({
  currentStep,
  canContinue,
  onStart,
}: UpgradeStepsProps) {
  const {
    isKeyBackedUp: hasBackup,
    downloadKeyBackup,
    upgradeProgress,
  } = useDemo();

  const isPreview = currentStep === null;
  const isKeyBackedUp = hasBackup && !isPreview;
  const hasFailed = upgradeProgress.stage === 'failed';

  const stateOf = (index: number): StepState => {
    if (currentStep === null) return 'planned';

    const currentIndex = STEP_INDEX[currentStep];
    if (index < currentIndex) return 'done';
    if (index > currentIndex) return 'locked';
    return hasFailed ? 'failed' : 'running';
  };

  const [keyState, accountState, tokenState] = [stateOf(0), stateOf(1), stateOf(2)];

  let tokenTitle = 'Move your PQD';
  let tokenText = STEP_TEXT.moving_token;
  if (currentStep !== 'moving_token') {
    tokenTitle = 'Approve automatic transfer';
    tokenText = STEP_TEXT.approving;
    if (currentStep !== 'approving') {
      tokenText += ' Your tBNB stays in your wallet to pay for gas.';
    }
  }

  const failure = (
    <div className="stack-16">
      <div className="b-message error" role="alert">
        <p className="b-message-title">The upgrade stopped</p>
        <p className="b-small">
          {upgradeProgress.error}
        </p>
      </div>
      {canContinue && (
        <div>
          <button
            type="button"
            className="b-button"
            onClick={onStart}
          >
            Continue
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="upgrade-steps-panel">
      <ol className="upgrade-steps-list" aria-label="Upgrade steps">
        <Step
          state={isPreview ? 'running' : keyState}
          displayState={keyState}
          title={keyState === 'done' ? 'Post-quantum key created' : 'Create your post-quantum key'}
          aside={
            isKeyBackedUp && (
              <button
                type="button"
                className="b-link"
                onClick={() => void downloadKeyBackup()}
              >
                Download again
              </button>
            )
          }
        >
          {isPreview && (
            <p className="b-body">
              It signs every transfer together with your wallet key. Keep the backup file: without
              this key, assets cannot be moved out.
            </p>
          )}
          {keyState === 'done' && (
            <p className="b-body">
              {isKeyBackedUp
                ? 'The backup file is not encrypted, so keep it where only you can open it. Without the key, assets cannot be moved out.'
                : 'Stored only in this browser, with no backup yet. Without the key, assets cannot be moved out.'}
            </p>
          )}
          {keyState === 'running' && <p className="b-body">{STEP_TEXT.keygen}</p>}
          {keyState === 'failed' && failure}
        </Step>

        <Step
          state={accountState}
          displayState={accountState}
          title={accountState === 'done' ? 'Smart account created' : 'Create your smart account'}
        >
          {accountState === 'done' && (
            <p className="b-body">
              Linked to your wallet address. Every transfer from it needs both of your keys.
            </p>
          )}
          {accountState === 'failed' && failure}
          {accountState !== 'done' && accountState !== 'failed' && (
            <p className="b-body">{STEP_TEXT.deploying}</p>
          )}
        </Step>

        <Step state={tokenState} displayState={tokenState} title={tokenTitle}>
          {tokenState === 'failed' ? failure : <p className="b-body">{tokenText}</p>}
        </Step>
      </ol>

      {isPreview && (
        <div>
          <button
            type="button"
            className="b-button"
            onClick={onStart}
          >
            Upgrade my account
          </button>
        </div>
      )}
    </div>
  );
}

interface StepProps {
  state: StepState;
  displayState: StepState;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}

function Step({ state, displayState, title, aside, children }: StepProps) {
  const railClass =
    state === 'failed'
      ? 'error'
      : state === 'running'
        ? 'active'
        : state === 'done'
          ? 'done'
          : '';

  const isCurrent = displayState === 'running' || displayState === 'failed';

  return (
    <li className={`b-step ${railClass}`} aria-current={isCurrent ? 'step' : undefined}>
      <div className="upgrade-step-head">
        <h2 className="b-h4">{title}</h2>
        <div className="action-row">
          {aside}
          {displayState !== 'planned' && (
            <span className="upgrade-step-status">{STATE_LABEL[displayState]}</span>
          )}
        </div>
      </div>
      {children}
    </li>
  );
}
