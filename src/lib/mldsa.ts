import { createMLDSA65 } from "@oqs/liboqs-js"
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

type MlDsaSigner = Awaited<ReturnType<typeof createMLDSA65>>

let signerPromise: Promise<MlDsaSigner> | null = null

export async function generateMlDsa65(): Promise<MlDsaKeypair> {
  const signer = await getSigner()
  const generated = signer.generateKeyPair()
  try {
    if (generated.publicKey.length !== ML_DSA_65.publicKey || generated.secretKey.length !== ML_DSA_65.secretKey) {
      throw new Error("ML-DSA-65 key length does not match FIPS 204")
    }
    assertKeyPair(signer, generated.publicKey, generated.secretKey)
    return {
      publicKey: bytesToHex(generated.publicKey),
      secretKey: bytesToHex(generated.secretKey),
    }
  } finally {
    generated.secretKey.fill(0)
  }
}

export async function signMlDsa65(secretKey: Hex, digest: Hex, publicKey: Hex): Promise<Hex> {
  const signer = await getSigner()
  const secret = hexToBytes(secretKey)
  const advertised = hexToBytes(publicKey)
  try {
    const message = hexToBytes(digest)
    const signature = signer.sign(message, secret)
    if (signature.length !== ML_DSA_65.signature || !signer.verify(message, signature, advertised)) {
      throw new Error("ML-DSA-65 signature check failed")
    }
    return bytesToHex(signature)
  } finally {
    secret.fill(0)
  }
}

export async function importMlDsa65(publicKey: string, secretKey: string): Promise<MlDsaKeypair> {
  if (!isHexKey(publicKey) || !isHexKey(secretKey)) {
    throw new Error("The key file must include publicKey and secretKey values that start with 0x")
  }
  const secret = hexToBytes(secretKey as Hex)
  const advertised = hexToBytes(publicKey as Hex)
  try {
    if (advertised.length !== ML_DSA_65.publicKey || secret.length !== ML_DSA_65.secretKey) {
      throw new Error("Key length does not match ML-DSA-65")
    }
    const signer = await getSigner()
    assertKeyPair(signer, advertised, secret)
    return { publicKey: bytesToHex(advertised), secretKey: bytesToHex(secret) }
  } finally {
    secret.fill(0)
  }
}

export async function verifyMlDsa65(publicKey: Hex, digest: Hex, signature: Hex): Promise<boolean> {
  const signer = await getSigner()
  return signer.verify(hexToBytes(digest), hexToBytes(signature), hexToBytes(publicKey))
}

function getSigner(): Promise<MlDsaSigner> {
  if (!signerPromise) signerPromise = createMLDSA65()
  return signerPromise
}

function assertKeyPair(signer: MlDsaSigner, publicKey: Uint8Array, secretKey: Uint8Array): void {
  const probe = crypto.getRandomValues(new Uint8Array(32))
  const signature = signer.sign(probe, secretKey)
  if (signature.length !== ML_DSA_65.signature || !signer.verify(probe, signature, publicKey)) {
    throw new Error("Key length or public key does not match ML-DSA-65")
  }
}

function isHexKey(value: string): boolean {
  return /^0x[0-9a-fA-F]+$/.test(value)
}
