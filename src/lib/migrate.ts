export type MigrateConfig = {
  native: boolean
  token: boolean
}

export function shouldMigrateNative(balance: bigint, minBalance: bigint, gasReserve: bigint): boolean {
  return balance >= minBalance && balance > gasReserve
}

export function loadMigrateConfig(): MigrateConfig {
  return {
    native: readFlag(import.meta.env.VITE_MIGRATE_NATIVE, true),
    token: readFlag(import.meta.env.VITE_MIGRATE_TOKEN, true),
  }
}

export function readFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  const normalized = value.trim().toLowerCase()
  if (normalized === "") return fallback
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") return true
  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") return false
  return fallback
}
