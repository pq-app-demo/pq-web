import { createPublicClient, http, type Address, type Chain, type Hex } from "viem"

export const TX_GAS_CAP = 16_777_216n

const GAS_BUFFER_NUMERATOR = 12n
const GAS_BUFFER_DENOMINATOR = 10n

export type SendTransactionGasFields = {
  from?: string
  to?: string
  data?: string
  value?: string
  gas?: string
  gasLimit?: string
}

export function bufferedGas(estimate: bigint, cap = TX_GAS_CAP): bigint {
  if (estimate <= 0n) throw new Error("Gas estimation returned an empty result.")
  if (estimate > cap) throw new Error("This transaction needs more gas than the network allows.")
  const buffered = (estimate * GAS_BUFFER_NUMERATOR) / GAS_BUFFER_DENOMINATOR
  return buffered > cap ? cap : buffered
}

export function parseGas(value: unknown): bigint | undefined {
  if (value === undefined || value === null || value === "") return undefined
  if (typeof value === "bigint") return value
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value))
  if (typeof value === "string") return BigInt(value)
  return undefined
}

export async function gasForSend(chain: Chain, tx: SendTransactionGasFields): Promise<bigint> {
  const submitted = parseGas(tx.gas ?? tx.gasLimit)
  if (submitted !== undefined && submitted > 0n && submitted <= TX_GAS_CAP) return submitted

  const reader = createPublicClient({ chain, transport: http() })
  const estimate = await reader.estimateGas({
    account: tx.from as Address | undefined,
    to: tx.to as Address | undefined,
    data: (tx.data as Hex | undefined) ?? "0x",
    value: tx.value ? BigInt(tx.value) : 0n,
  })
  return bufferedGas(estimate)
}
