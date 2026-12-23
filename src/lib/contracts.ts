import type { Address } from "viem"
import { readAddress } from "./format.ts"

export type ContractConfig = {
  verify: Address | ""
  register: Address | ""
  factory: Address | ""
  token: Address | ""
  /** Optional. Without it, automatic transfers are hidden. */
  sweeper: Address | ""
}

const LEGACY_CONTRACTS_KEY = "pq-web:contracts"

export function loadContracts(): ContractConfig {
  try {
    localStorage.removeItem(LEGACY_CONTRACTS_KEY)
  } catch {
    // Ignore storage access errors; addresses still come from the project env.
  }
  return {
    verify: readAddress(import.meta.env.VITE_PQ_VERIFY),
    register: readAddress(import.meta.env.VITE_PQ_REGISTER),
    factory: readAddress(import.meta.env.VITE_FACTORY),
    token: readAddress(import.meta.env.VITE_DEMO_TOKEN),
    sweeper: readAddress(import.meta.env.VITE_SWEEPER),
  }
}

export function missingContractConfig(config: ContractConfig): boolean {
  return !config.verify || !config.register || !config.factory
}
