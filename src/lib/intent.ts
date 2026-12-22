import {
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  hashMessage,
  isAddress,
  keccak256,
  parseUnits,
  toBytes,
  type Address,
  type Hex,
} from "viem"
import { erc20Abi } from "./abi.ts"

export type Intent = {
  chainId: bigint
  account: Address
  target: Address
  value: bigint
  data: Hex
  nonce: bigint
  deadline: bigint
}

export function hashIntent(intent: Intent): { innerHash: Hex; digest: Hex } {
  const innerHash = keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "bytes" },
        { type: "uint256" },
        { type: "uint256" },
      ],
      [intent.chainId, intent.account, intent.target, intent.value, intent.data, intent.nonce, intent.deadline],
    ),
  )
  return { innerHash, digest: hashMessage({ raw: toBytes(innerHash) }) }
}

export function accountSalt(eoa: Address, publicKey: Hex): Hex {
  return keccak256(concat([toBytes(eoa), toBytes(publicKey)]))
}

export type ExecuteMode = "bnb" | "erc20"

export type FieldError = { id: string; message: string }

export type ExecutePlan = {
  target: Address
  value: bigint
  data: Hex
}

export function planExecute(input: {
  mode: ExecuteMode
  recipient: string
  amount: string
  token: string
  tokenDecimals: number
  tokenBalance: bigint
  nativeBalance: bigint
  minutes: string
}): { ok: true; plan: ExecutePlan; minutes: number } | { ok: false; errors: FieldError[] } {
  const errors: FieldError[] = []
  const minutes = Number(input.minutes)
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    errors.push({ id: "minutes", message: "Enter a whole number of minutes from 1 to 1440" })
  }

  if (!isAddress(input.recipient)) {
    errors.push({ id: "recipient", message: "Enter a valid recipient address" })
  }
  const decimals = input.mode === "bnb" ? 18 : input.tokenDecimals
  let amount = 0n
  let amountOk = false
  try {
    amount = parseUnits(input.amount.trim(), decimals)
    amountOk = true
    if (amount <= 0n) errors.push({ id: "amount", message: "Amount must be greater than 0" })
  } catch {
    errors.push({ id: "amount", message: "Enter a valid amount" })
  }
  if (input.mode === "bnb" && amountOk && amount > input.nativeBalance) {
    errors.push({ id: "amount", message: "The smart account does not have enough native balance" })
  }
  if (input.mode === "erc20") {
    if (!isAddress(input.token)) errors.push({ id: "token", message: "Enter a valid token contract address" })
    if (amountOk && amount > input.tokenBalance) errors.push({ id: "amount", message: "The smart account does not have enough tokens" })
  }
  if (errors.length > 0 || !isAddress(input.recipient)) return { ok: false, errors }

  if (input.mode === "bnb") {
    return { ok: true, minutes, plan: { target: input.recipient, value: amount, data: "0x" } }
  }
  if (!isAddress(input.token)) return { ok: false, errors }
  return {
    ok: true,
    minutes,
    plan: {
      target: input.token,
      value: 0n,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [input.recipient, amount] }),
    },
  }
}
