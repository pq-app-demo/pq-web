import type { Address } from 'viem';
import { readStored, writeStored } from './storage';
import type { ActivityRecord } from './types';

/** The page shows this many, so no more are kept. */
export const MAX_ACTIVITY_RECORDS = 20;

const STORAGE_PREFIX = 'pq-demo:activity:';

export function serializeActivity(records: ActivityRecord[]): string {
  return JSON.stringify(records.map((record) => ({ ...record, amount: record.amount.toString() })));
}

export function parseActivity(raw: string | null): ActivityRecord[] {
  try {
    const stored = JSON.parse(raw ?? '') as Array<
      Omit<ActivityRecord, 'amount'> & { amount: string }
    >;
    return stored.map((record) => ({ ...record, amount: BigInt(record.amount) }));
  } catch {
    return [];
  }
}

export function saveActivity(owner: Address, records: ActivityRecord[]): void {
  writeStored(STORAGE_PREFIX + owner, serializeActivity(records));
}

export function loadActivity(owner: Address): ActivityRecord[] {
  return parseActivity(readStored(STORAGE_PREFIX + owner));
}
