import { useDemo } from '../context/DemoContext';
import { formatAmount, shortenHex } from '../lib/intent';
import type { ActivityRecord, TransferStatus } from '../lib/types';
import { ConnectWalletAction } from './ConnectWalletAction';
import { PageHero } from './PageHero';

const TYPE_TEXT: Record<ActivityRecord['type'], string> = {
  deploy: 'Create smart account',
  auto_on: 'Automatic transfer on',
  auto_off: 'Automatic transfer off',
  move: 'Move to smart account',
  send: 'Send',
};

const STATUS_TEXT: Record<TransferStatus, string> = {
  Pending: 'Pending',
  Executed: 'Success',
};

/** Transaction history: up to 20 recent actions for the sample wallet, newest first. */
export function ReceiveHistorySection() {
  const { isConnected, accountAddress, activityRecords } = useDemo();

  if (!isConnected || !accountAddress) {
    return (
      <PageHero
        titleId="history-title"
        title="See your activity"
        text="Connect your wallet to see its upgrades and transfers on testnet."
      >
        <ConnectWalletAction label="Connect wallet" />
      </PageHero>
    );
  }

  return (
    <section className="activity-layout" aria-labelledby="history-title">
      <div className="activity-header">
        <div className="stack-8">
          <h1 id="history-title" className="b-h1">
            Activity
          </h1>
          <p className="b-lead">
            Upgrades and transfers from your wallet and smart account on testnet.
          </p>
        </div>
      </div>

      <div className="b-frame">
        {activityRecords.length === 0 && (
          <div className="activity-empty" aria-live="polite">
            <h2 className="b-h4">No transactions yet</h2>
            <p className="b-body">Your upgrades and transfers will appear here.</p>
          </div>
        )}

        {activityRecords.length > 0 && (
          <div className="b-table-wrap">
            <div className="b-table-head">
              <h2 className="b-h4">Recent transactions</h2>
              <span className="b-small">Showing {activityRecords.length} on testnet</span>
            </div>

            <table className="b-table">
              <thead>
                <tr>
                  <th scope="col">Type</th>
                  <th scope="col">Amount</th>
                  <th scope="col">To</th>
                  <th scope="col">Signed with</th>
                  <th scope="col">Time</th>
                  <th scope="col">Status</th>
                  <th scope="col">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {activityRecords.map((record) => (
                  <HistoryRow key={record.txHash} record={record} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function HistoryRow({ record }: { record: ActivityRecord }) {
  const { type, amount, asset, counterparty, timestamp, status, txHash } = record;
  const isPostQuantum = type === 'send';
  const statusClass = status === 'Pending' ? 'is-pending' : '';

  return (
    <tr>
      <th scope="row">{TYPE_TEXT[type]}</th>
      <td>{amount > 0n ? `${formatAmount(amount)} ${asset}` : '—'}</td>
      <td>
        <span className="b-address">{shortenHex(counterparty)}</span>
      </td>
      <td>
        <span
          className={`b-state ${isPostQuantum ? 'new' : 'exposed'}`}
          title={isPostQuantum ? 'ECDSA + ML-DSA-65' : 'ECDSA'}
        >
          {isPostQuantum ? 'Post-quantum key' : 'Exposed key'}
        </span>
      </td>
      <td>
        {new Date(timestamp).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })}
      </td>
      <td>
        <span className={`activity-status-text ${statusClass}`}>{STATUS_TEXT[status]}</span>
      </td>
      <td>
        <span className="b-address">{shortenHex(txHash)}</span>
      </td>
    </tr>
  );
}
