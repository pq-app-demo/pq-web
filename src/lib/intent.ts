import {
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  hashMessage,
  isAddress,
  isHex,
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

export type ExecuteMode = "bnb" | "erc20" | "custom"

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
  customTarget: string
  customValue: string
  customData: string
  minutes: string
}): { ok: true; plan: ExecutePlan; minutes: number } | { ok: false; errors: FieldError[] } {
  const errors: FieldError[] = []
  const minutes = Number(input.minutes)
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    errors.push({ id: "minutes", message: "有效期请填 1 到 1440 之间的整数分钟" })
  }

  if (input.mode === "custom") {
    const data = (input.customData.trim() || "0x") as Hex
    let value = 0n
    let valueOk = true
    try {
      value = parseUnits(input.customValue.trim() || "0", 18)
    } catch {
      valueOk = false
      errors.push({ id: "custom-value", message: "tBNB 数量格式不正确" })
    }
    if (!isAddress(input.customTarget)) {
      errors.push({ id: "custom-target", message: "填写有效的目标合约地址" })
    }
    if (valueOk && value > input.nativeBalance) {
      errors.push({ id: "custom-value", message: "智能账户的 tBNB 余额不够" })
    }
    if (!isHex(data) || (data.length > 2 && data.length % 2 !== 0)) {
      errors.push({ id: "custom-data", message: "calldata 需要是偶数字节的十六进制，空调用填 0x" })
    }
    if (errors.length > 0 || !isAddress(input.customTarget) || !isHex(data)) {
      return { ok: false, errors }
    }
    return { ok: true, minutes, plan: { target: input.customTarget, value, data } }
  }

  if (!isAddress(input.recipient)) {
    errors.push({ id: "recipient", message: "填写有效的收款地址" })
  }
  const decimals = input.mode === "bnb" ? 18 : input.tokenDecimals
  let amount = 0n
  let amountOk = false
  try {
    amount = parseUnits(input.amount.trim(), decimals)
    amountOk = true
    if (amount <= 0n) errors.push({ id: "amount", message: "转出数量要大于 0" })
  } catch {
    errors.push({ id: "amount", message: "数量格式不正确" })
  }
  if (input.mode === "bnb" && amountOk && amount > input.nativeBalance) {
    errors.push({ id: "amount", message: "智能账户的 tBNB 余额不够" })
  }
  if (input.mode === "erc20") {
    if (!isAddress(input.token)) errors.push({ id: "token", message: "填写有效的 ERC-20 合约地址" })
    if (amountOk && amount > input.tokenBalance) errors.push({ id: "amount", message: "智能账户的代币余额不够" })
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
