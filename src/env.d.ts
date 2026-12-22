import type { EthereumProvider } from "./lib/wallet.ts"

declare global {
  interface Window {
    ethereum?: EthereumProvider
  }
}

export {}
