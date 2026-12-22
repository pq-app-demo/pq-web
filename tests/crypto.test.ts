import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { describe, expect, it } from "vitest"
import { hexToBytes, recoverMessageAddress } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { hashIntent, planExecute } from "../src/lib/intent.ts"
import { ML_DSA_65, generateMlDsa65, signMlDsa65 } from "../src/lib/mldsa.ts"

const vector = {
  chainId: 97n,
  account: "0x1111111111111111111111111111111111111111",
  target: "0x2222222222222222222222222222222222222222",
  value: 1n,
  data: "0x",
  nonce: 0n,
  deadline: 1700000000n,
} as const

describe("intent hash", () => {
  it("matches the Solidity vector used by the contracts", () => {
    expect(hashIntent(vector)).toEqual({
      innerHash: "0x6d0edd0f676401e196709312e269d19564336e5bc730c81e5015d71c119619a3",
      digest: "0x2161bf7b2f221489bdb722a3ab3e1743f7b92132f60e8f72b756f51a14a6ceff",
    })
  })

  it("lets personal_sign recover over the same digest the contract checks", async () => {
    const account = privateKeyToAccount(`0x${"a11ce".padStart(64, "0")}`)
    const { innerHash, digest } = hashIntent(vector)
    const signature = await account.signMessage({ message: { raw: hexToBytes(innerHash) } })
    await expect(recoverMessageAddress({ message: { raw: hexToBytes(innerHash) }, signature })).resolves.toBe(account.address)
    expect(digest).toBe("0x2161bf7b2f221489bdb722a3ab3e1743f7b92132f60e8f72b756f51a14a6ceff")
  })
})

describe("ML-DSA-65", () => {
  it("signs the execution digest and rejects a different message", () => {
    const key = generateMlDsa65()
    const { digest, innerHash } = hashIntent(vector)
    const signature = signMlDsa65(key.secretKey, digest)
    expect(hexToBytes(key.publicKey)).toHaveLength(ML_DSA_65.publicKey)
    expect(hexToBytes(key.secretKey)).toHaveLength(ML_DSA_65.secretKey)
    expect(hexToBytes(signature)).toHaveLength(ML_DSA_65.signature)
    expect(ml_dsa65.verify(hexToBytes(signature), hexToBytes(digest), hexToBytes(key.publicKey))).toBe(true)
    expect(ml_dsa65.verify(hexToBytes(signature), hexToBytes(innerHash), hexToBytes(key.publicKey))).toBe(false)
  })
})

describe("execute plan", () => {
  it("rejects an empty transfer and builds an ERC-20 transfer", () => {
    const rejected = planExecute({
      mode: "bnb",
      recipient: "not-an-address",
      amount: "",
      token: "",
      tokenDecimals: 18,
      tokenBalance: 0n,
      nativeBalance: 10n ** 18n,
      customTarget: "",
      customValue: "0",
      customData: "0x",
      minutes: "0",
    })
    expect(rejected.ok).toBe(false)
    if (!rejected.ok) {
      expect(rejected.errors.map((error) => error.id)).toEqual(expect.arrayContaining(["minutes", "recipient", "amount"]))
    }

    const accepted = planExecute({
      mode: "erc20",
      recipient: "0x2222222222222222222222222222222222222222",
      amount: "1.5",
      token: "0x3333333333333333333333333333333333333333",
      tokenDecimals: 18,
      tokenBalance: 2n * 10n ** 18n,
      nativeBalance: 0n,
      customTarget: "",
      customValue: "0",
      customData: "0x",
      minutes: "30",
    })
    expect(accepted.ok).toBe(true)
    if (accepted.ok) {
      expect(accepted.plan.target).toBe("0x3333333333333333333333333333333333333333")
      expect(accepted.plan.value).toBe(0n)
      expect(accepted.plan.data.startsWith("0xa9059cbb")).toBe(true)
    }
  })
})
