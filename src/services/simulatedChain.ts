import { bytesToHex, getAddress, isAddressEqual, parseEther, type Address, type Hex } from 'viem';
import { readStored, removeStored, writeStored } from '../lib/storage';
import type { Intent, Portfolio, SmartAccountState } from '../lib/types';

/**
 * Stands in for the wallet and BSC Testnet, so the demo runs without either: nothing here opens a
 * wallet or uses the network. Balances live in localStorage and survive a reload.
 */

const CURRENT_WALLET_KEY = 'pq-demo:current-wallet';
const WALLET_PREFIX = 'pq-demo:wallet:';

const READ_MS = 300;
const WALLET_MS = 700;
const BLOCK_MS = 1_100;

/** What a transaction costs the sample wallet. */
const GAS_FEE = parseEther('0.00003');

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomHex(byteLength: number): Hex {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export function randomAddress(): Address {
  return getAddress(randomHex(20));
}

export function randomHash(): Hex {
  return randomHex(32);
}

function saveWallet(owner: Address, portfolio: Portfolio): void {
  const text = JSON.stringify(portfolio, (_key, value) =>
    typeof value === 'bigint' ? `${value}n` : value,
  );
  writeStored(WALLET_PREFIX + owner, text);
}

function readWallet(owner: Address): Portfolio {
  return JSON.parse(readStored(WALLET_PREFIX + owner)!, (_key, value) =>
    typeof value === 'string' && /^\d+n$/.test(value) ? BigInt(value.slice(0, -1)) : value,
  );
}

/** Starts over with a new sample wallet that holds what `portfolio` says. */
export function createSampleWallet(portfolio: Portfolio): Address {
  const owner = randomAddress();
  saveWallet(owner, portfolio);
  writeStored(CURRENT_WALLET_KEY, owner);
  return owner;
}

/** The sample wallet from an earlier visit, if there is one and its data can still be read. */
export function loadSampleWallet(): Address | null {
  const owner = readStored(CURRENT_WALLET_KEY) as Address | null;
  if (!owner) return null;

  try {
    return readWallet(owner) ? owner : null;
  } catch {
    return null;
  }
}

export function forgetSampleWallet(): void {
  removeStored(CURRENT_WALLET_KEY);
}

export async function readPortfolio(owner: Address): Promise<Portfolio> {
  await wait(READ_MS);
  return readWallet(owner);
}

/** Resolves once the transaction is "sent"; `waitForReceipt` waits for its block. */
async function sendTransaction(owner: Address, apply: (wallet: Portfolio) => void): Promise<Hex> {
  await wait(WALLET_MS);
  const wallet = readWallet(owner);
  apply(wallet);
  wallet.eoaNonce += 1;
  wallet.eoaNative = wallet.eoaNative > GAS_FEE ? wallet.eoaNative - GAS_FEE : 0n;

  // With automatic transfer on, PQD never stays in the old wallet
  if (wallet.account && wallet.sweepAllowance > 0n) {
    wallet.account.token += wallet.eoaToken;
    wallet.eoaToken = 0n;
  }

  saveWallet(owner, wallet);
  return randomHash();
}

function requireAccount(wallet: Portfolio): SmartAccountState {
  if (!wallet.account) throw new Error('The sample wallet has no smart account');
  return wallet.account;
}

export function deployAccount(owner: Address, pubKeyHash: Hex): Promise<Hex> {
  return sendTransaction(owner, (wallet) => {
    wallet.account = {
      address: randomAddress(),
      nonce: 0n,
      pubKeyHash,
      native: 0n,
      token: 0n,
    };
  });
}

/** An amount of 0 turns automatic transfer off. */
export function approveSweeper(owner: Address, amount: bigint): Promise<Hex> {
  return sendTransaction(owner, (wallet) => {
    wallet.sweepAllowance = amount;
  });
}

export function moveToken(owner: Address, amount: bigint): Promise<Hex> {
  return sendTransaction(owner, (wallet) => {
    wallet.eoaToken -= amount;
    requireAccount(wallet).token += amount;
  });
}

/** The wallet's ECDSA signature. Only the wait is simulated, because nothing checks the result. */
export function signWithWallet(): Promise<void> {
  return wait(WALLET_MS);
}

export function executeTransfer(
  owner: Address,
  intent: Intent,
  recipient: Address,
  amount: bigint,
): Promise<Hex> {
  return sendTransaction(owner, (wallet) => {
    const account = requireAccount(wallet);
    account.token -= amount;
    account.nonce = intent.nonce + 1n;

    if (isAddressEqual(recipient, account.address)) account.token += amount;
    if (isAddressEqual(recipient, owner)) wallet.eoaToken += amount;
  });
}

export function waitForReceipt(): Promise<void> {
  return wait(BLOCK_MS);
}
