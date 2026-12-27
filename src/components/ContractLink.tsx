import { BSC_TESTNET_EXPLORER_URL } from '../config/contracts';
import { shortenHex } from '../lib/intent';

/** Links a deployed contract to BscScan. Sample addresses and hashes do not exist there. */
export function ContractLink({ address }: { address: string }) {
  return (
    <a
      href={`${BSC_TESTNET_EXPLORER_URL}/address/${address}`}
      target="_blank"
      rel="noreferrer"
      className="hash-link"
    >
      {shortenHex(address)}
    </a>
  );
}
