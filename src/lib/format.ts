import { formatUnits, isAddress, type Address, type Chain } from "viem"

export function formatAmount(value: bigint, decimals = 18): string {
  const text = formatUnits(value, decimals)
  if (!text.includes(".")) return text
  const trimmed = text.replace(/0+$/, "").replace(/\.$/, "")
  return trimmed === "" ? "0" : trimmed
}

export function shortAddress(value: string): string {
  if (value.length < 12) return value
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

export function explorerUrl(chain: Chain, kind: "tx" | "address", value: string): string | undefined {
  const base = chain.blockExplorers?.default.url
  if (!base) return undefined
  return `${base}/${kind}/${value}`
}

export function readAddress(value: string | undefined | null): Address | "" {
  if (!value) return ""
  return isAddress(value) ? value : ""
}

export function logTx(label: string, fields: Record<string, unknown>): void {
  console.log(`[pq-web] ${label}`, serializeLog(fields))
}

function serializeLog(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString()
  if (Array.isArray(value)) return value.map(serializeLog)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, serializeLog(entry)]))
  }
  return value
}

export function explainError(error: unknown): string {
  if (typeof error === "object" && error && "code" in error && (error as { code?: number }).code === 4001) {
    return "Cancelled in the wallet."
  }
  const raw =
    typeof error === "object" && error
      ? (error as { shortMessage?: string; message?: string }).shortMessage ||
        (error as { message?: string }).message ||
        "The action failed"
      : "The action failed"
  const message = raw.replace(/^The contract function .*? reverted with the following reason:\s*/i, "").trim()
  if (message.includes("Invalid PQ signature")) return "The signature was not accepted. The transaction was cancelled."
  if (message.includes("Invalid ECDSA signature")) return "The wallet signature was not accepted. The transaction was cancelled."
  if (message.includes("Invalid PQ public key")) return "The current key does not match this account."
  if (message.includes("Expired")) return "This request has expired. Confirm it again."
  if (/gas limit too high/i.test(message)) return "The network rejected this transaction because the gas limit was too high."
  if (/user rejected|user denied/i.test(message)) return "Cancelled in the wallet."
  return message.length > 360 ? `${message.slice(0, 360)}…` : message
}
