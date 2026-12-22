export const TX_GAS_CAP = 16_777_216n

const GAS_BUFFER_NUMERATOR = 12n
const GAS_BUFFER_DENOMINATOR = 10n

export function bufferedGas(estimate: bigint, cap = TX_GAS_CAP): bigint {
  if (estimate <= 0n) throw new Error("Gas estimation returned an empty result.")
  if (estimate > cap) throw new Error("This transaction needs more gas than the network allows.")
  const buffered = (estimate * GAS_BUFFER_NUMERATOR) / GAS_BUFFER_DENOMINATOR
  return buffered > cap ? cap : buffered
}
