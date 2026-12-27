/** `low`: the wallet approved a limited amount that no longer covers its balance. */
export type AutoTransferStatus = 'off' | 'low' | 'on';

export function getAutoTransferStatus(allowance: bigint, balance: bigint): AutoTransferStatus {
  if (allowance === 0n) return 'off';
  return allowance < balance ? 'low' : 'on';
}
