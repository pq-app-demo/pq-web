import { keccak256, type Address, type Hex } from "viem"
import type { MlDsaKeypair } from "./mldsa.ts"

function keyName(address: Address): string {
  return `pq-web:mldsa65:${address.toLowerCase()}`
}

export function loadKey(address: Address): MlDsaKeypair | null {
  try {
    const raw = localStorage.getItem(keyName(address))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<MlDsaKeypair>
    if (!parsed.publicKey || !parsed.secretKey) return null
    return { publicKey: parsed.publicKey, secretKey: parsed.secretKey }
  } catch {
    return null
  }
}

export function saveKey(address: Address, key: MlDsaKeypair): void {
  localStorage.setItem(keyName(address), JSON.stringify(key))
}

export function clearKey(address: Address): void {
  localStorage.removeItem(keyName(address))
}

function backupName(address: Address): string {
  return `pq-web:backup:${address.toLowerCase()}`
}

/** Remembers which key was downloaded, so a new key needs a new backup. */
export function markBackup(address: Address, publicKey: Hex): void {
  localStorage.setItem(backupName(address), keccak256(publicKey))
}

export function hasBackup(address: Address, publicKey: Hex): boolean {
  try {
    return localStorage.getItem(backupName(address)) === keccak256(publicKey)
  } catch {
    return false
  }
}
