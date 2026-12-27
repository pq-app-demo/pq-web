import { maxUint256, parseEther, type Address } from 'viem';
import { FACTORY_ADDRESS, SWEEPER_ADDRESS } from '../config/contracts';
import { saveActivity } from '../lib/activityStore';
import {
  generateMlDsa65KeyPair,
  savePqcKeyPairToStorage,
  serializeKeyBackup,
} from '../lib/pqc';
import { readStored, writeStored } from '../lib/storage';
import type { ActivityRecord, DemoScenario, Portfolio } from '../lib/types';
import { createSampleWallet, randomAddress, randomHash } from './simulatedChain';

const BACKUP_PREFIX = 'pq-demo:sample-backup:';

/** How many transactions a used wallet sent before its upgrade. */
const USED_WALLET_NONCE = 12;

const NEW_WALLET: Portfolio = {
  eoaNonce: 0,
  eoaNative: parseEther('2.5'),
  eoaToken: parseEther('1000'),
  sweepAllowance: 0n,
  account: null,
};

/** Creates a sample wallet that is already in the chosen state, and makes it the current one. */
export function createScenarioWallet(scenario: DemoScenario): Address {
  if (scenario === 'unused') return createSampleWallet(NEW_WALLET);
  if (scenario === 'exposed') return createSampleWallet({ ...NEW_WALLET, eoaNonce: USED_WALLET_NONCE });

  const keyPair = generateMlDsa65KeyPair();
  const account = randomAddress();
  const records = upgradeRecords();
  const owner = createSampleWallet({
    eoaNonce: USED_WALLET_NONCE + records.length,
    eoaNative: NEW_WALLET.eoaNative,
    eoaToken: 0n,
    sweepAllowance: maxUint256,
    account: {
      address: account,
      nonce: 0n,
      pubKeyHash: keyPair.pkHash,
      native: 0n,
      token: NEW_WALLET.eoaToken,
    },
  });
  saveActivity(owner, records);

  if (scenario === 'upgraded') {
    savePqcKeyPairToStorage(owner, keyPair);
  } else {
    // Without this file the visitor could never get past the "key is missing" page
    writeStored(BACKUP_PREFIX + owner, serializeKeyBackup(owner, keyPair));
  }
  return owner;
}

/** The backup that belongs to a "key missing" wallet. Other wallets have none. */
export function loadSampleBackup(owner: Address): string | null {
  return readStored(BACKUP_PREFIX + owner);
}

/** What the upgrade would have left in the history, newest first. */
function upgradeRecords(): ActivityRecord[] {
  const records: Array<Pick<ActivityRecord, 'type' | 'counterparty' | 'asset' | 'amount'>> = [
    { type: 'deploy', counterparty: FACTORY_ADDRESS, asset: 'tBNB', amount: 0n },
    { type: 'auto_on', counterparty: SWEEPER_ADDRESS, asset: 'PQD', amount: 0n },
  ];

  const now = Date.now();
  return records.reverse().map((record, index) => ({
    ...record,
    timestamp: now - index * 1_000,
    txHash: randomHash(),
    status: 'Executed',
  }));
}
