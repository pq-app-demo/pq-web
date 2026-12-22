import { defineChain, type Chain } from "viem"
import { bscTestnet } from "viem/chains"

export function targetChain(): Chain {
  const configured = import.meta.env.VITE_CHAIN_ID
  const chainId = configured ? Number(configured) : bscTestnet.id
  const rpc = import.meta.env.VITE_RPC_URL
  const explorer = import.meta.env.VITE_EXPLORER

  if (chainId === bscTestnet.id) {
    return {
      ...bscTestnet,
      rpcUrls: rpc ? { default: { http: [rpc] } } : bscTestnet.rpcUrls,
    }
  }

  return defineChain({
    id: chainId,
    name: chainId === 31337 ? "Anvil" : `Chain ${chainId}`,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc || "http://127.0.0.1:8545"] } },
    blockExplorers: explorer ? { default: { name: "Explorer", url: explorer } } : undefined,
  })
}

export function nativeSymbol(chain: Chain): string {
  return chain.id === bscTestnet.id ? "tBNB" : chain.nativeCurrency.symbol
}
