import { getAddress, isAddress, numberToHex, type Address, type Chain } from "viem"
import { gasForSend, type SendTransactionGasFields } from "./gas.ts"

export type EthereumProvider = {
  request: (args: { method: string; params?: readonly unknown[] | object }) => Promise<unknown>
  on?: (event: string, listener: (...args: unknown[]) => void) => void
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
}

export type WalletSession = {
  address: Address | null
  chainId: number
}

export function injectedProvider(): EthereumProvider | null {
  return window.ethereum ?? null
}

export function withCappedGas(provider: EthereumProvider, chain: Chain): EthereumProvider {
  return {
    request: async (args) => {
      if (args.method !== "eth_sendTransaction" || !Array.isArray(args.params) || args.params.length === 0) {
        return provider.request(args)
      }
      const tx = { ...(args.params[0] as SendTransactionGasFields) }
      const gas = numberToHex(await gasForSend(chain, tx))
      tx.gas = gas
      tx.gasLimit = gas
      return provider.request({ method: "eth_sendTransaction", params: [tx] })
    },
    on: provider.on?.bind(provider),
    removeListener: provider.removeListener?.bind(provider),
  }
}

export async function readSession(provider: EthereumProvider): Promise<WalletSession> {
  const accounts = (await provider.request({ method: "eth_accounts" })) as string[]
  const chainId = Number(await provider.request({ method: "eth_chainId" }))
  const first = accounts[0]
  return {
    address: first && isAddress(first) ? getAddress(first) : null,
    chainId,
  }
}

export async function connectWallet(provider: EthereumProvider): Promise<WalletSession> {
  await provider.request({ method: "eth_requestAccounts" })
  return readSession(provider)
}

export async function ensureChain(provider: EthereumProvider, chain: Chain): Promise<void> {
  const chainId = numberToHex(chain.id)
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId }],
    })
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? (error as { code?: number }).code : undefined
    if (code !== 4902) throw error
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: chain.name,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: chain.rpcUrls.default.http,
          blockExplorerUrls: chain.blockExplorers?.default.url ? [chain.blockExplorers.default.url] : undefined,
        },
      ],
    })
  }
}
