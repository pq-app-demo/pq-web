import type { Address, Hex } from 'viem';

export type ActiveTab = 'threat' | 'upgrade' | 'send' | 'activity';

/** The state a sample wallet starts in. */
export type DemoScenario = 'exposed' | 'unused' | 'upgraded' | 'key_missing';

export type RiskScanState = 'idle' | 'scanning' | 'vulnerable' | 'unexposed';

export type AssetSymbol = 'tBNB' | 'PQD';

/** The steps of a migration, in order. Steps with nothing to do are skipped. */
export type UpgradeStep = 'keygen' | 'deploying' | 'approving' | 'moving_token';

export type UpgradeStage = 'idle' | UpgradeStep | 'completed' | 'failed';

/** Which way the automatic PQD transfer is being switched right now. */
export type AutoTransferAction = 'idle' | 'turning_on' | 'turning_off';

export type TransferStatus = 'Pending' | 'Executed';

export type SigningPhase = 'idle' | 'preparing' | 'mldsa_signing' | 'ecdsa_signing' | 'submitting';

export interface PqcKeyPair {
  pkHex: Hex;
  skHex: Hex;
  pkHash: Hex;
  pkByteLength: number;
  skByteLength: number;
}

export interface SmartAccountState {
  address: Address;
  nonce: bigint;
  pubKeyHash: Hex;
  native: bigint;
  token: bigint;
}

/** What the simulated chain knows about one wallet: the EOA itself and the smart account registered for it. */
export interface Portfolio {
  eoaNonce: number;
  eoaNative: bigint;
  eoaToken: bigint;
  /** How much PQD the Sweeper may still move out of the EOA. */
  sweepAllowance: bigint;
  account: SmartAccountState | null;
}

export interface Intent {
  chainId: bigint;
  account: Address;
  target: Address;
  value: bigint;
  data: Hex;
  nonce: bigint;
  deadline: bigint;
}

export interface TransferRecord {
  txHash: Hex;
  intent: Intent;
  /** The 32 bytes both keys sign. */
  digest: Hex;
  recipient: Address;
  amount: bigint;
  status: TransferStatus;
}

export interface ActivityRecord {
  type: 'deploy' | 'auto_on' | 'auto_off' | 'move' | 'send';
  counterparty: Address;
  asset: AssetSymbol;
  amount: bigint;
  timestamp: number;
  txHash: Hex;
  status: TransferStatus;
}

export interface UpgradeProgress {
  stage: UpgradeStage;
  failedStep?: UpgradeStep;
  error?: string;
}

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  description?: string;
}
