import type { Address } from "viem"
import { readAddress } from "./format.ts"
import type { MlDsaKeypair } from "./mldsa.ts"

export type ContractConfig = {
  verify: Address | ""
  register: Address | ""
  factory: Address | ""
  token: Address | ""
}

const CONTRACTS_KEY = "pq-web:contracts"

export function loadContracts(): ContractConfig {
  const fromEnv: ContractConfig = {
    verify: readAddress(import.meta.env.VITE_PQ_VERIFY),
    register: readAddress(import.meta.env.VITE_PQ_REGISTER),
    factory: readAddress(import.meta.env.VITE_FACTORY),
    token: readAddress(import.meta.env.VITE_DEMO_TOKEN),
  }
  try {
    const raw = localStorage.getItem(CONTRACTS_KEY)
    if (!raw) return fromEnv
    const saved = JSON.parse(raw) as Partial<Record<keyof ContractConfig, string>>
    return {
      verify: pick(saved.verify, fromEnv.verify),
      register: pick(saved.register, fromEnv.register),
      factory: pick(saved.factory, fromEnv.factory),
      token: pick(saved.token, fromEnv.token),
    }
  } catch {
    return fromEnv
  }
}

export function saveContracts(config: ContractConfig): void {
  localStorage.setItem(CONTRACTS_KEY, JSON.stringify(config))
}

function pick(saved: string | undefined, fallback: Address | ""): Address | "" {
  if (saved === undefined) return fallback
  if (saved.trim() === "") return ""
  return readAddress(saved) || fallback
}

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
