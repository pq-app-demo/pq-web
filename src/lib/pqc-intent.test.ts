import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodeFunctionData,
  erc20Abi,
  keccak256,
  maxUint256,
  parseEther,
  size,
  type Hex,
} from 'viem';
import { DEMO_TOKEN_ADDRESS } from '../config/contracts';
import { createScenarioWallet, loadSampleBackup } from '../services/demoScenarios';
import * as chain from '../services/simulatedChain';
import { loadActivity, parseActivity, serializeActivity } from './activityStore';
import { getAutoTransferStatus } from './assetMoves';
import { ReadableError, explainError } from './errors';
import { hashIntent, planTransfer } from './intent';
import {
  generateMlDsa65KeyPair,
  loadPqcKeyPairFromStorage,
  parseKeyBackup,
  parseKeyPair,
  serializeKeyBackup,
  signMlDsa65,
  verifyMlDsa65,
} from './pqc';
import { ROUTE_PATHS, parseRoutePath } from './router';
import type { ActivityRecord } from './types';

const RECIPIENT = '0x2222222222222222222222222222222222222222';

describe('ML-DSA-65 keys and signatures', () => {
  it('uses the FIPS 204 sizes and rejects a changed signature or another key', () => {
    const keyPair = generateMlDsa65KeyPair();
    expect(size(keyPair.pkHex)).toBe(1952);
    expect(size(keyPair.skHex)).toBe(4032);
    expect(keyPair.pkHash).toBe(keccak256(keyPair.pkHex));

    const digest = keccak256('0x1234');
    const signature = signMlDsa65(digest, keyPair.skHex);
    expect(size(signature)).toBe(3309);
    expect(verifyMlDsa65(signature, digest, keyPair.pkHex)).toBe(true);

    const flippedByte = signature.slice(100, 102) === 'ff' ? '00' : 'ff';
    const tampered = `${signature.slice(0, 100)}${flippedByte}${signature.slice(102)}` as Hex;
    expect(verifyMlDsa65(tampered, digest, keyPair.pkHex)).toBe(false);
    expect(verifyMlDsa65(signature, digest, generateMlDsa65KeyPair().pkHex)).toBe(false);
  });
});

describe('Key backup', () => {
  it('restores the same key and refuses other files and other accounts', () => {
    const keyPair = generateMlDsa65KeyPair();
    const backup = serializeKeyBackup(RECIPIENT, keyPair);
    expect(parseKeyBackup(backup, keyPair.pkHash)).toEqual(keyPair);

    for (const text of ['', 'null', '[]', '{"publicKey":"0x"}']) {
      expect(() => parseKeyBackup(text, keyPair.pkHash)).toThrow('not a valid key backup');
    }
    expect(() => parseKeyBackup(backup, generateMlDsa65KeyPair().pkHash)).toThrow('different account');
  });
});

describe('Assets the upgrade moves', () => {
  it('reads the automatic transfer from the allowance', () => {
    expect(getAutoTransferStatus(0n, 0n)).toBe('off');
    expect(getAutoTransferStatus(4n, 5n)).toBe('low');
    expect(getAutoTransferStatus(5n, 5n)).toBe('on');
    expect(getAutoTransferStatus(1n, 0n)).toBe('on');
  });
});

describe('Transfer hash', () => {
  // Expected values come from the reference project (pq-web), which matches the deployed contract
  it('matches SmartAccount.hashIntent', () => {
    const { innerHash, digest } = hashIntent({
      chainId: 97n,
      account: '0x1111111111111111111111111111111111111111',
      target: '0x2222222222222222222222222222222222222222',
      value: 1n,
      data: '0x',
      nonce: 0n,
      deadline: 1700000000n,
    });

    expect(innerHash).toBe('0x6d0edd0f676401e196709312e269d19564336e5bc730c81e5015d71c119619a3');
    expect(digest).toBe('0x2161bf7b2f221489bdb722a3ab3e1743f7b92132f60e8f72b756f51a14a6ceff');
  });

  it('sends PQD by calling the token', () => {
    const amount = parseEther('5');
    const token = planTransfer(RECIPIENT, amount);
    expect(token.target).toBe(DEMO_TOKEN_ADDRESS);
    expect(token.value).toBe(0n);
    expect(decodeFunctionData({ abi: erc20Abi, data: token.data }).args).toEqual([
      RECIPIENT,
      amount,
    ]);
  });
});

describe('Stored keys', () => {
  it('reads keys saved here and by pq-web, and refuses a pair that does not belong together', () => {
    const keyPair = generateMlDsa65KeyPair();
    const { pkHex, skHex } = keyPair;

    expect(parseKeyPair(JSON.stringify(keyPair))).toEqual(keyPair);
    expect(parseKeyPair(JSON.stringify({ publicKey: pkHex, secretKey: skHex }))).toEqual(keyPair);

    const otherPublicKey = generateMlDsa65KeyPair().pkHex;
    expect(parseKeyPair(JSON.stringify({ pkHex: otherPublicKey, skHex }))).toBeNull();
    expect(parseKeyPair(JSON.stringify({ pkHex, skHex: '0x1234' }))).toBeNull();
    expect(parseKeyPair('{}')).toBeNull();
  });
});

describe('Stored activity', () => {
  const record: ActivityRecord = {
    type: 'send',
    counterparty: RECIPIENT,
    asset: 'tBNB',
    amount: parseEther('0.1'),
    timestamp: 1766400000000,
    txHash: keccak256('0x01'),
    status: 'Executed',
  };

  it('survives a reload, amounts included, and starts over when nothing usable is stored', () => {
    expect(parseActivity(serializeActivity([record]))).toEqual([record]);

    for (const raw of [null, 'not json', '{}']) expect(parseActivity(raw)).toEqual([]);
  });

});

describe('Simulated chain', () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    };
    vi.stubGlobal('window', { localStorage });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const run = async <T>(call: Promise<T>): Promise<T> => {
    await vi.runAllTimersAsync();
    return call;
  };

  const send = async (owner: Hex, recipient: Hex, amount: bigint) => {
    const { account } = await run(chain.readPortfolio(owner));
    const intent = {
      chainId: 97n,
      account: account!.address,
      ...planTransfer(recipient, amount),
      nonce: account!.nonce,
      deadline: 1n,
    };
    await run(chain.executeTransfer(owner, intent, recipient, amount));
    return run(chain.readPortfolio(owner));
  };

  it('moves the assets through an upgrade and a transfer, and keeps them for a reload', async () => {
    const owner = createScenarioWallet('exposed');
    const pubKeyHash = keccak256('0x01');
    await run(chain.deployAccount(owner, pubKeyHash));
    await run(chain.approveSweeper(owner, maxUint256));

    const upgraded = await run(chain.readPortfolio(owner));
    expect(upgraded).toMatchObject({ eoaNonce: 14, eoaToken: 0n, sweepAllowance: maxUint256 });
    expect(upgraded.account).toMatchObject({
      pubKeyHash,
      nonce: 0n,
      native: 0n,
      token: parseEther('1000'),
    });

    const { account } = await send(owner, RECIPIENT, parseEther('25'));
    expect(account).toMatchObject({ nonce: 1n, token: parseEther('975') });
    expect(chain.loadSampleWallet()).toBe(owner);
  });

  it('starts a wallet in each state the demo offers', async () => {
    const unused = createScenarioWallet('unused');
    expect(await run(chain.readPortfolio(unused))).toMatchObject({ eoaNonce: 0, account: null });

    const upgraded = createScenarioWallet('upgraded');
    const { account, eoaNonce } = await run(chain.readPortfolio(upgraded));
    expect(account?.token).toBe(parseEther('1000'));
    expect(loadPqcKeyPairFromStorage(upgraded)?.pkHash).toBe(account?.pubKeyHash);
    expect(loadActivity(upgraded).at(-1)?.type).toBe('deploy');
    expect(eoaNonce).toBe(12 + loadActivity(upgraded).length);

    const keyMissing = createScenarioWallet('key_missing');
    const { account: locked } = await run(chain.readPortfolio(keyMissing));
    expect(loadPqcKeyPairFromStorage(keyMissing)).toBeNull();
    expect(parseKeyBackup(loadSampleBackup(keyMissing)!, locked!.pubKeyHash).pkHash).toBe(
      locked!.pubKeyHash,
    );
  });

  it('keeps PQD that is sent to the sample wallet itself', async () => {
    const owner = createScenarioWallet('exposed');
    await run(chain.deployAccount(owner, keccak256('0x01')));
    await run(chain.moveToken(owner, parseEther('1000')));

    const toWallet = await send(owner, owner, parseEther('10'));
    expect(toWallet.eoaToken).toBe(parseEther('10'));
    expect(toWallet.account?.token).toBe(parseEther('990'));

    const toAccount = await send(owner, toWallet.account!.address, parseEther('10'));
    expect(toAccount.account?.token).toBe(parseEther('990'));
  });

  it('never takes more gas than the wallet holds', async () => {
    const owner = createScenarioWallet('exposed');
    const walletKey = `pq-demo:wallet:${owner}`;
    const wallet = JSON.parse(window.localStorage.getItem(walletKey)!);
    window.localStorage.setItem(walletKey, JSON.stringify({ ...wallet, eoaNative: '1n' }));
    await run(chain.deployAccount(owner, keccak256('0x01')));

    expect((await run(chain.readPortfolio(owner))).eoaNative).toBe(0n);
  });

  it('counts as not connected when the stored wallet is missing or damaged', () => {
    const owner = createScenarioWallet('exposed');
    const walletKey = `pq-demo:wallet:${owner}`;

    window.localStorage.setItem(walletKey, '{broken');
    expect(chain.loadSampleWallet()).toBeNull();

    window.localStorage.removeItem(walletKey);
    expect(chain.loadSampleWallet()).toBeNull();
  });

  it('works for the visit when the browser blocks storage', async () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('Access is denied for this document.');
      },
    });
    expect(chain.loadSampleWallet()).toBeNull();

    const owner = createScenarioWallet('upgraded');
    const { account } = await send(owner, RECIPIENT, parseEther('25'));
    expect(account?.token).toBe(parseEther('975'));
    expect(loadPqcKeyPairFromStorage(owner)?.pkHash).toBe(account?.pubKeyHash);
    expect(loadActivity(owner).length).toBeGreaterThan(0);

    chain.forgetSampleWallet();
    expect(chain.loadSampleWallet()).toBeNull();
  });
});

describe('Errors', () => {
  it('shows our own messages, but never the text of a library', () => {
    expect(explainError(new ReadableError('Written for the user.'))).toBe('Written for the user.');

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const libraryErrors = [
      { shortMessage: 'Missing or invalid parameters.\nDouble check you have provided the correct parameters.' },
      new TypeError("Cannot read properties of undefined (reading 'x')"),
      {},
    ];
    for (const error of libraryErrors) {
      expect(explainError(error)).toBe(
        'Something went wrong. Try again in a moment, or reload the page.',
      );
    }
    warn.mockRestore();
  });
});

describe('Routes', () => {
  it('maps canonical paths, trailing slashes, uppercase, and unknown paths', () => {
    expect(parseRoutePath('/')).toBe('threat');
    expect(parseRoutePath('/upgrade')).toBe('upgrade');
    expect(parseRoutePath('/send/')).toBe('send');
    expect(parseRoutePath('/ACTIVITY')).toBe('activity');
    expect(parseRoutePath('/unknown/path')).toBe('threat');
    expect(ROUTE_PATHS.threat).toBe('/');
  });
});
