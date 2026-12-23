import type { Address } from "viem"
import type { MlDsaKeypair } from "./mldsa.ts"

export type SweepStatus = "off" | "low" | "on"

/** "low" means the user approved a limited amount that no longer covers the wallet balance. */
export function sweepStatus(allowance: bigint, balance: bigint): SweepStatus {
  if (allowance === 0n) return "off"
  return allowance < balance ? "low" : "on"
}

export function backupJson(address: Address, key: MlDsaKeypair): string {
  return `${JSON.stringify({ address, algorithm: "ML-DSA-65", publicKey: key.publicKey, secretKey: key.secretKey }, null, 2)}\n`
}

export function parseBackup(text: string): { publicKey: string; secretKey: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error("This file is not a key backup.")
  }
  const { publicKey, secretKey } = (parsed ?? {}) as Record<string, unknown>
  if (typeof publicKey !== "string" || typeof secretKey !== "string") throw new Error("This file is not a key backup.")
  return { publicKey, secretKey }
}

export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
