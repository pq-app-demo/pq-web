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

export function explainError(error: unknown): string {
  if (typeof error === "object" && error && "code" in error && (error as { code?: number }).code === 4001) {
    return "已在钱包里取消。"
  }
  const raw =
    typeof error === "object" && error
      ? (error as { shortMessage?: string; message?: string }).shortMessage ||
        (error as { message?: string }).message ||
        "操作失败"
      : "操作失败"
  const message = raw.replace(/^The contract function .*? reverted with the following reason:\s*/i, "").trim()
  if (message.includes("Invalid PQ signature")) {
    return "PQ 验签没有通过，整笔交易已回滚。轨道 B 不会改走单签或异步队列；请确认节点预编译可用，且签名覆盖的是合约返回的 digest。"
  }
  if (message.includes("Invalid ECDSA signature")) return "ECDSA 验签失败，交易已回滚，nonce 没有增加。"
  if (message.includes("Invalid PQ public key")) return "提交的 ML-DSA 公钥和账户绑定时的公钥哈希不一致。"
  if (message.includes("Expired")) return "这笔意图已过期。请重新签名。"
  if (/user rejected|user denied/i.test(message)) return "已在钱包里取消。"
  return message.length > 360 ? `${message.slice(0, 360)}…` : message
}
