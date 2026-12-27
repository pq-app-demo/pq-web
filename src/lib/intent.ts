import {
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  hashMessage,
  keccak256,
  parseAbiParameters,
  type Address,
  type Hex,
} from 'viem';
import { DEMO_TOKEN_ADDRESS } from '../config/contracts';
import type { Intent } from './types';

/**
 * Same hashes as `SmartAccount.hashIntent`.
 * The wallet signs `innerHash` with personal_sign, which turns it into `digest`; ML-DSA-65 signs `digest`.
 */
export function hashIntent(intent: Intent): { innerHash: Hex; digest: Hex } {
  const innerHash = keccak256(
    encodeAbiParameters(
      parseAbiParameters('uint256, address, address, uint256, bytes, uint256, uint256'),
      [
        intent.chainId,
        intent.account,
        intent.target,
        intent.value,
        intent.data,
        intent.nonce,
        intent.deadline,
      ],
    ),
  );
  return { innerHash, digest: hashMessage({ raw: innerHash }) };
}

/** What the smart account has to call to send PQD. */
export function planTransfer(
  recipient: Address,
  amount: bigint,
): Pick<Intent, 'target' | 'value' | 'data'> {
  return {
    target: DEMO_TOKEN_ADDRESS,
    value: 0n,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [recipient, amount] }),
  };
}

export function shortenHex(hex: string, head = 6, tail = 4): string {
  if (hex.length <= head + tail + 1) return hex;
  return `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

/** Both demo assets (tBNB and PQD) use 18 decimals. */
export function formatAmount(units: bigint, maxDecimals = 4): string {
  const raw = formatEther(units);
  const [whole, frac = ''] = raw.split('.');
  if (!frac) return whole;
  const trimmed = frac.slice(0, maxDecimals).replace(/0+$/, '');
  return trimmed ? `${whole}.${trimmed}` : whole;
}
