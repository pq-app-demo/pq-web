import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { bytesToHex, hexToBytes, isHex, keccak256, size, type Address, type Hex } from 'viem';
import { ReadableError } from './errors';
import { readStored, writeStored } from './storage';
import type { PqcKeyPair } from './types';

export const ML_DSA_65_PK_BYTES = 1952;
export const ML_DSA_65_SK_BYTES = 4032;
export const ML_DSA_65_SIG_BYTES = 3309;

/** Not the site's name on purpose: renaming it would lose the keys people already have. */
const STORAGE_PREFIX = 'quantumshield:mldsa65:';
/** pq-web keeps its keys here; accounts created there stay usable when both run on the same origin. */
const PQ_WEB_STORAGE_PREFIX = 'pq-web:mldsa65:';

/** Remembers which key was downloaded, so a new key needs a new backup. */
const BACKUP_STORAGE_PREFIX = 'quantumshield:backup:';

function getStorageKey(account: Address): string {
  return `${STORAGE_PREFIX}${account.toLowerCase()}`;
}

export function generateMlDsa65KeyPair(): PqcKeyPair {
  const { publicKey, secretKey } = ml_dsa65.keygen();
  const pkHex = bytesToHex(publicKey);
  const skHex = bytesToHex(secretKey);
  const pkHash = keccak256(pkHex);

  return {
    pkHex,
    skHex,
    pkHash,
    pkByteLength: publicKey.length,
    skByteLength: secretKey.length,
  };
}

export function signMlDsa65(messageDigestHex: Hex, skHex: Hex): Hex {
  return bytesToHex(ml_dsa65.sign(hexToBytes(messageDigestHex), hexToBytes(skHex)));
}

export function verifyMlDsa65(sigHex: Hex, messageDigestHex: Hex, pkHex: Hex): boolean {
  try {
    const sigBytes = hexToBytes(sigHex);
    const msgBytes = hexToBytes(messageDigestHex);
    const pkBytes = hexToBytes(pkHex);
    return ml_dsa65.verify(sigBytes, msgBytes, pkBytes);
  } catch {
    return false;
  }
}

export function savePqcKeyPairToStorage(account: Address, keyPair: PqcKeyPair): void {
  writeStored(getStorageKey(account), JSON.stringify(keyPair));
}

export function loadPqcKeyPairFromStorage(account: Address): PqcKeyPair | null {
  try {
    const own = readStored(getStorageKey(account));
    if (own) return parseKeyPair(own);

    const fromPqWeb = readStored(`${PQ_WEB_STORAGE_PREFIX}${account.toLowerCase()}`);
    return fromPqWeb ? parseKeyPair(fromPqWeb) : null;
  } catch {
    return null;
  }
}

/** The same file pq-web writes, so either site can restore it. */
export function serializeKeyBackup(account: Address, { pkHex, skHex }: PqcKeyPair): string {
  const backup = { address: account, algorithm: 'ML-DSA-65', publicKey: pkHex, secretKey: skHex };
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function parseKeyBackup(text: string, accountPkHash: Hex): PqcKeyPair {
  let keyPair: PqcKeyPair | null = null;
  try {
    keyPair = parseKeyPair(text);
  } catch {
    // Not JSON: reported below like any other wrong file
  }
  if (!keyPair) throw new ReadableError('This file is not a valid key backup.');
  if (keyPair.pkHash !== accountPkHash) throw new ReadableError('This backup belongs to a different account.');
  return keyPair;
}

export function markKeyBackedUp(account: Address, pkHash: Hex): void {
  writeStored(`${BACKUP_STORAGE_PREFIX}${account.toLowerCase()}`, pkHash);
}

/** The hash of the key that was last backed up for this account. */
export function loadBackedUpKeyHash(account: Address): string | null {
  return readStored(`${BACKUP_STORAGE_PREFIX}${account.toLowerCase()}`);
}

/** Reads this app's format (`pkHex`, `skHex`) and pq-web's (`publicKey`, `secretKey`). */
export function parseKeyPair(raw: string): PqcKeyPair | null {
  const stored = JSON.parse(raw) as Record<string, unknown>;
  const pkHex = stored.pkHex ?? stored.publicKey;
  const skHex = stored.skHex ?? stored.secretKey;
  if (!isHex(pkHex) || !isHex(skHex)) return null;

  const pkByteLength = size(pkHex);
  const skByteLength = size(skHex);
  if (pkByteLength !== ML_DSA_65_PK_BYTES || skByteLength !== ML_DSA_65_SK_BYTES) return null;

  // An account must never be bound to a public key whose private half is something else
  const probe = keccak256(pkHex);
  if (!verifyMlDsa65(signMlDsa65(probe, skHex), probe, pkHex)) return null;

  return { pkHex, skHex, pkHash: keccak256(pkHex), pkByteLength, skByteLength };
}
