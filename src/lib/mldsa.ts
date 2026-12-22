import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { bytesToHex, hexToBytes, type Hex } from "viem"

export const ML_DSA_65 = {
  algo: 1,
  publicKey: 1952,
  secretKey: 4032,
  signature: 3309,
} as const

export type MlDsaKeypair = {
  publicKey: Hex
  secretKey: Hex
}

export function generateMlDsa65(): MlDsaKeypair {
  const seedLength = ml_dsa65.lengths.seed ?? 32
  const seed = crypto.getRandomValues(new Uint8Array(seedLength))
  try {
    const generated = ml_dsa65.keygen(seed)
    const derived = ml_dsa65.getPublicKey(generated.secretKey)
    if (!equalBytes(derived, generated.publicKey)) {
      throw new Error("ML-DSA-65 公钥派生不一致")
    }
    if (generated.publicKey.length !== ML_DSA_65.publicKey || generated.secretKey.length !== ML_DSA_65.secretKey) {
      throw new Error("ML-DSA-65 密钥长度不符合 FIPS 204")
    }
    return {
      publicKey: bytesToHex(generated.publicKey),
      secretKey: bytesToHex(generated.secretKey),
    }
  } finally {
    seed.fill(0)
  }
}

export function signMlDsa65(secretKey: Hex, digest: Hex): Hex {
  const secret = hexToBytes(secretKey)
  try {
    const message = hexToBytes(digest)
    const signature = ml_dsa65.sign(message, secret)
    const publicKey = ml_dsa65.getPublicKey(secret)
    if (signature.length !== ML_DSA_65.signature || !ml_dsa65.verify(signature, message, publicKey)) {
      throw new Error("ML-DSA-65 签名自检失败")
    }
    return bytesToHex(signature)
  } finally {
    secret.fill(0)
  }
}

export function importMlDsa65(publicKey: string, secretKey: string): MlDsaKeypair {
  if (!isHexKey(publicKey) || !isHexKey(secretKey)) {
    throw new Error("密钥文件需要包含 0x 开头的 publicKey 和 secretKey")
  }
  const secret = hexToBytes(secretKey as Hex)
  const advertised = hexToBytes(publicKey as Hex)
  try {
    const derived = ml_dsa65.getPublicKey(secret)
    if (advertised.length !== ML_DSA_65.publicKey || secret.length !== ML_DSA_65.secretKey || !equalBytes(derived, advertised)) {
      throw new Error("密钥长度或公钥不匹配 ML-DSA-65")
    }
    return { publicKey: bytesToHex(advertised), secretKey: bytesToHex(secret) }
  } finally {
    secret.fill(0)
  }
}

function isHexKey(value: string): boolean {
  return /^0x[0-9a-fA-F]+$/.test(value)
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) diff |= left[index]! ^ right[index]!
  return diff === 0
}
