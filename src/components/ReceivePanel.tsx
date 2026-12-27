import { QRCodeSVG } from 'qrcode.react';
import type { Address } from 'viem';
import { formatAmount } from '../lib/intent';
import { CopyAddressButton } from './CopyAddressButton';

interface ReceivePanelProps {
  eoaAddress: Address;
  tokenBalance: bigint;
}

/** The EOA wallet's full address beside its QR code, with the PQD balance of both accounts. */
export function ReceivePanel({ eoaAddress, tokenBalance }: ReceivePanelProps) {
  return (
    <>
      <div className="transfer-main receive-main">
        <div className="stack-8">
          <h2 className="b-label">Your EOA wallet address</h2>
          <div className="receive-address">
            <span className="b-address">{eoaAddress}</span>
            <CopyAddressButton address={eoaAddress} label="Copy EOA wallet address" />
          </div>
          <p className="b-small">Only send PQD on testnet to this address.</p>
        </div>

        <div className="stack-8">
          <p className="b-small">Balance</p>
          <p className="b-h2">{formatAmount(tokenBalance)} PQD</p>
        </div>
      </div>

      <div className="transfer-side receive-code">
        <QRCodeSVG
          value={eoaAddress}
          size={280}
          marginSize={2}
          bgColor="#FFFFFF"
          fgColor="#121513"
          role="img"
          title="QR code of your EOA wallet address"
        />
        <p className="b-small">Scan with a testnet wallet</p>
      </div>
    </>
  );
}
