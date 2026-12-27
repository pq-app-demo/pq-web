import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isAddress, maxUint256, parseEther, type Address, type Hex } from 'viem';
import {
  BSC_TESTNET_CHAIN_ID,
  FACTORY_ADDRESS,
  SWEEPER_ADDRESS,
} from '../config/contracts';
import {
  MAX_ACTIVITY_RECORDS,
  loadActivity,
  saveActivity,
} from '../lib/activityStore';
import { getAutoTransferStatus, type AutoTransferStatus } from '../lib/assetMoves';
import { ReadableError, explainError } from '../lib/errors';
import { formatAmount, hashIntent, planTransfer } from '../lib/intent';
import {
  generateMlDsa65KeyPair,
  loadBackedUpKeyHash,
  loadPqcKeyPairFromStorage,
  markKeyBackedUp,
  parseKeyBackup,
  savePqcKeyPairToStorage,
  serializeKeyBackup,
  signMlDsa65,
  verifyMlDsa65,
} from '../lib/pqc';
import { useAppRoute } from '../lib/router';
import type {
  ActiveTab,
  ActivityRecord,
  AutoTransferAction,
  DemoScenario,
  Intent,
  Portfolio,
  PqcKeyPair,
  RiskScanState,
  SigningPhase,
  SmartAccountState,
  ToastNotice,
  TransferRecord,
  UpgradeProgress,
  UpgradeStep,
} from '../lib/types';
import { createScenarioWallet } from '../services/demoScenarios';
import * as chain from '../services/simulatedChain';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadJson(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Defer revoke: browsers start reading the blob URL asynchronously after click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface TransferRequest {
  recipient: string;
  amount: string;
  deadlineMinutes: number;
}

export interface DemoContextValue {
  // Navigation
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;

  // Sample wallet
  isConnected: boolean;
  accountAddress: Address | null;
  /**
   * Starts the demo with a new sample wallet, one with an exposed key by default, and opens the
   * upgrade page. No real wallet is involved.
   */
  startDemo: (scenario?: DemoScenario) => void;
  /** Goes back to the home page with no wallet connected. */
  disconnectWallet: () => void;

  // What the simulated chain knows about this wallet
  portfolio: Portfolio | null;
  riskState: RiskScanState;
  smartAccount: SmartAccountState | null;
  isUpgraded: boolean;
  /** PQD in the EOA and the smart account together, so none seems lost before it moves. */
  tokenBalance: bigint;
  /** The old wallet still holds assets that nothing will move on its own. */
  hasAssetsToMove: boolean;

  // Local ML-DSA-65 key
  localKeyPair: PqcKeyPair | null;
  /** False when the smart account is bound to a key this browser does not hold. */
  holdsAccountKey: boolean;
  isKeyBackedUp: boolean;
  /** Creates the key first if this wallet has none yet. Null when there is no backup to download. */
  downloadKeyBackup: () => Promise<PqcKeyPair | null>;
  /** Throws a readable error when the file does not hold this account's key. */
  restoreKeyBackup: (file: File) => Promise<void>;

  // Automatic PQD transfer
  autoTransferStatus: AutoTransferStatus;
  autoTransferAction: AutoTransferAction;
  autoTransferError: string | null;
  dismissAutoTransferError: () => void;
  runAutoTransferAction: (action: Exclude<AutoTransferAction, 'idle'>) => Promise<void>;

  // Migration
  upgradeProgress: UpgradeProgress;
  isUpgrading: boolean;
  /** Safe to call again after a failure: it continues from what is already on-chain. */
  startUpgrade: () => Promise<void>;

  // Transfers from the smart account
  transfers: TransferRecord[];
  activeTransfer: TransferRecord | null;
  /** Puts the last result away, so the form shows again. */
  startNewTransfer: () => void;
  isSubmittingTransfer: boolean;
  submitError: string | null;
  signingPhase: SigningPhase;
  sendTransfer: (request: TransferRequest) => Promise<void>;

  // Activity history (max 20 shown)
  activityRecords: ActivityRecord[];

  // Toasts
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useAppRoute();

  // Wallet
  const [accountAddress, setAccountAddress] = useState<Address | null>(chain.loadSampleWallet);
  const isConnected = accountAddress !== null;

  // Toasts
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...notice, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  // Everything below belongs to the connected account and resets with it
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [localKeyPair, setLocalKeyPair] = useState<PqcKeyPair | null>(null);
  const [backedUpKeyHash, setBackedUpKeyHash] = useState<string | null>(null);
  const [autoTransferAction, setAutoTransferAction] = useState<AutoTransferAction>('idle');
  const [autoTransferError, setAutoTransferError] = useState<string | null>(null);
  const [upgradeProgress, setUpgradeProgress] = useState<UpgradeProgress>({ stage: 'idle' });
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [activeTransferHash, setActiveTransferHash] = useState<Hex | null>(null);
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);
  const [signingPhase, setSigningPhase] = useState<SigningPhase>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Carries its owner, so one account's records are never saved under another
  const [activity, setActivity] = useState<{ owner: Address | null; records: ActivityRecord[] }>({
    owner: null,
    records: [],
  });

  // Changes with the account, so late answers for the previous one are dropped
  const accountEpochRef = useRef(0);

  let riskState: RiskScanState = 'idle';
  if (isScanning) riskState = 'scanning';
  else if (portfolio) riskState = portfolio.eoaNonce > 0 ? 'vulnerable' : 'unexposed';

  const smartAccount = portfolio?.account ?? null;
  const isUpgraded = smartAccount !== null;
  const tokenBalance = (portfolio?.eoaToken ?? 0n) + (smartAccount?.token ?? 0n);
  const autoTransferStatus = getAutoTransferStatus(
    portfolio?.sweepAllowance ?? 0n,
    portfolio?.eoaToken ?? 0n,
  );
  const hasAssetsToMove =
    portfolio !== null && portfolio.eoaToken > 0n && autoTransferStatus !== 'on';
  const holdsAccountKey = smartAccount !== null && localKeyPair?.pkHash === smartAccount.pubKeyHash;
  const isKeyBackedUp = localKeyPair !== null && localKeyPair.pkHash === backedUpKeyHash;
  const isUpgrading = !['idle', 'completed', 'failed'].includes(upgradeProgress.stage);
  const activeTransfer =
    transfers.find((item) => item.txHash === activeTransferHash) ?? null;

  const scanAccount = useCallback(async (owner: Address, epoch: number) => {
    setIsScanning(true);
    const next = await chain.readPortfolio(owner);
    if (accountEpochRef.current !== epoch) return;

    setPortfolio(next);
    setIsScanning(false);
  }, []);

  useEffect(() => {
    accountEpochRef.current += 1;

    setPortfolio(null);
    setIsScanning(false);
    setAutoTransferAction('idle');
    setAutoTransferError(null);
    setUpgradeProgress({ stage: 'idle' });
    setTransfers([]);
    setActiveTransferHash(null);
    setIsSubmittingTransfer(false);
    setSigningPhase('idle');
    setSubmitError(null);
    setActivity({
      owner: accountAddress,
      records: accountAddress ? loadActivity(accountAddress) : [],
    });
    setLocalKeyPair(accountAddress ? loadPqcKeyPairFromStorage(accountAddress) : null);
    setBackedUpKeyHash(accountAddress ? loadBackedUpKeyHash(accountAddress) : null);

    if (accountAddress) void scanAccount(accountAddress, accountEpochRef.current);
  }, [accountAddress, scanAccount]);

  /** Re-reads balances after a transaction without showing the whole page as loading. */
  const refreshBalances = useCallback(async (owner: Address, epoch: number) => {
    const next = await chain.readPortfolio(owner);
    if (accountEpochRef.current === epoch) setPortfolio(next);
  }, []);

  const startDemo = useCallback(
    (scenario: DemoScenario = 'exposed') => {
      setAccountAddress(createScenarioWallet(scenario));
      setActiveTab('upgrade');
    },
    [setActiveTab],
  );

  const disconnectWallet = useCallback(() => {
    chain.forgetSampleWallet();
    setAccountAddress(null);
    setActiveTab('threat');
  }, [setActiveTab]);

  /** Waits for the block and marks the history row (and the transfer, if it is one) as done. */
  const settleTransaction = useCallback(async (txHash: Hex) => {
    await chain.waitForReceipt();
    setActivity((prev) => ({
      ...prev,
      records: prev.records.map((item) =>
        item.txHash === txHash ? { ...item, status: 'Executed' } : item,
      ),
    }));
    setTransfers((prev) =>
      prev.map((item) => (item.txHash === txHash ? { ...item, status: 'Executed' } : item)),
    );
  }, []);

  const addPendingActivity = useCallback(
    (entry: Omit<ActivityRecord, 'timestamp' | 'status'>) => {
      setActivity((prev) => ({
        ...prev,
        records: [
          { ...entry, timestamp: Date.now(), status: 'Pending' as const },
          ...prev.records,
        ].slice(0, MAX_ACTIVITY_RECORDS),
      }));
    },
    [],
  );

  useEffect(() => {
    if (activity.owner) saveActivity(activity.owner, activity.records);
  }, [activity]);

  // The page may have closed before these were done
  useEffect(() => {
    if (!accountAddress) return;
    for (const record of loadActivity(accountAddress)) {
      if (record.status === 'Pending') void settleTransaction(record.txHash);
    }
  }, [accountAddress, settleTransaction]);

  const downloadKeyBackup = useCallback(async (): Promise<PqcKeyPair | null> => {
    if (!accountAddress) return null;
    try {
      // Keep key creation and link.click() in the same click turn so browsers do not block the download
      let keyPair = localKeyPair;
      if (!keyPair) {
        keyPair = generateMlDsa65KeyPair();
        savePqcKeyPairToStorage(accountAddress, keyPair);
        setLocalKeyPair(keyPair);
      }

      downloadJson(`pq-key-${accountAddress}.json`, serializeKeyBackup(accountAddress, keyPair));
      markKeyBackedUp(accountAddress, keyPair.pkHash);
      setBackedUpKeyHash(keyPair.pkHash);
      return keyPair;
    } catch (error) {
      pushToast({ tone: 'danger', title: 'Could not back up the key', description: explainError(error) });
      return null;
    }
  }, [accountAddress, localKeyPair, pushToast]);

  const restoreKeyBackup = useCallback(
    async (file: File) => {
      if (!accountAddress || !smartAccount) return;
      const epoch = accountEpochRef.current;
      const text = await file.text();
      if (accountEpochRef.current !== epoch) return;

      const keyPair = parseKeyBackup(text, smartAccount.pubKeyHash);
      savePqcKeyPairToStorage(accountAddress, keyPair);
      markKeyBackedUp(accountAddress, keyPair.pkHash);
      setLocalKeyPair(keyPair);
      setBackedUpKeyHash(keyPair.pkHash);
    },
    [accountAddress, smartAccount],
  );

  const dismissAutoTransferError = useCallback(() => setAutoTransferError(null), []);

  const runAutoTransferAction = useCallback(
    async (action: Exclude<AutoTransferAction, 'idle'>) => {
      if (!accountAddress || !smartAccount) return;
      if (isUpgrading || autoTransferAction !== 'idle') return;

      const owner = accountAddress;
      const epoch = accountEpochRef.current;
      const isStale = () => accountEpochRef.current !== epoch;

      setAutoTransferAction(action);
      setAutoTransferError(null);
      try {
        const isTurningOn = action === 'turning_on';
        const txHash = await chain.approveSweeper(owner, isTurningOn ? maxUint256 : 0n);
        if (isStale()) return;
        addPendingActivity({
          type: isTurningOn ? 'auto_on' : 'auto_off',
          counterparty: SWEEPER_ADDRESS,
          asset: 'PQD',
          amount: 0n,
          txHash,
        });
        await settleTransaction(txHash);
      } catch (error) {
        if (isStale()) return;
        // Ends the waiting together with showing the error, so the two never show at once
        setAutoTransferError(explainError(error));
        setAutoTransferAction('idle');
        return;
      }

      if (isStale()) return;
      await refreshBalances(owner, epoch);
      if (!isStale()) setAutoTransferAction('idle');
    },
    [
      accountAddress,
      addPendingActivity,
      autoTransferAction,
      isUpgrading,
      refreshBalances,
      settleTransaction,
      smartAccount,
    ],
  );

  const startUpgrade = useCallback(async () => {
    if (!accountAddress || isUpgrading) return;

    const owner = accountAddress;
    const epoch = accountEpochRef.current;
    const isStale = () => accountEpochRef.current !== epoch;

    // Part of a new upgrade, also when it continues. Moving the rest later is a one-time transfer,
    // so it never turns automatic transfer back on for someone who turned it off.
    const { failedStep } = upgradeProgress;
    const setsUpAutoTransfer =
      !portfolio?.account || failedStep === 'deploying' || failedStep === 'approving';

    // A new upgrade downloads the backup first, in the click itself so browsers do not block it. It uses
    // the returned key: `localKeyPair` is still the old value here, and the account must get the saved key.
    let keyPair = localKeyPair;
    if (setsUpAutoTransfer && !failedStep) {
      setUpgradeProgress({ stage: 'keygen' }); // Set in the click, so a double click cannot start two upgrades
      keyPair = await downloadKeyBackup();
      if (isStale()) return;

      if (!keyPair) {
        setUpgradeProgress({ stage: 'idle' });
        return;
      }
    }

    // Continuing starts at the first step that is still open, so finished ones stay ticked
    let step: UpgradeStep = 'keygen';
    if (portfolio?.account) {
      step = setsUpAutoTransfer ? 'approving' : 'moving_token';
    } else if (keyPair) {
      step = 'deploying';
    }
    const enter = (next: UpgradeStep) => {
      step = next;
      setUpgradeProgress({ stage: next });
    };

    enter(step);
    try {
      let current = await chain.readPortfolio(owner);
      if (isStale()) return;
      setPortfolio(current);

      if (!keyPair || (current.account && keyPair.pkHash !== current.account.pubKeyHash)) {
        throw new ReadableError('Your post-quantum key is not in this browser, so nothing was moved.');
      }

      if (!current.account) {
        enter('deploying');
        const deployHash = await chain.deployAccount(owner, keyPair.pkHash);
        if (isStale()) return;
        addPendingActivity({
          type: 'deploy',
          counterparty: FACTORY_ADDRESS,
          asset: 'tBNB',
          amount: 0n,
          txHash: deployHash,
        });
        await settleTransaction(deployHash);
        if (isStale()) return;
        current = await chain.readPortfolio(owner); // The new account exists even if a later step stops
        if (isStale()) return;
        setPortfolio(current);
      }

      // Assets only move to the address the register confirms
      const account = current.account?.address;
      if (!account) throw new ReadableError('The new smart account is not ready yet. Wait a moment, then continue.');

      const tokenStatus = getAutoTransferStatus(current.sweepAllowance, current.eoaToken);
      if (setsUpAutoTransfer && tokenStatus !== 'on') {
        enter('approving');
        const txHash = await chain.approveSweeper(owner, maxUint256);
        if (isStale()) return;
        addPendingActivity({
          type: 'auto_on',
          counterparty: SWEEPER_ADDRESS,
          asset: 'PQD',
          amount: 0n,
          txHash,
        });
        await settleTransaction(txHash);
        if (isStale()) return;
      } else if (current.eoaToken > 0n && tokenStatus !== 'on') {
        enter('moving_token');
        const amount = current.eoaToken;
        const txHash = await chain.moveToken(owner, amount);
        if (isStale()) return;
        addPendingActivity({
          type: 'move',
          counterparty: account,
          asset: 'PQD',
          amount,
          txHash,
        });
        await settleTransaction(txHash);
        if (isStale()) return;
      }

      await refreshBalances(owner, epoch);
      if (isStale()) return;
      setUpgradeProgress({ stage: 'completed' });
    } catch (error) {
      if (isStale()) return;
      setUpgradeProgress({ stage: 'failed', failedStep: step, error: explainError(error) });
    }
  }, [
    accountAddress,
    addPendingActivity,
    downloadKeyBackup,
    isUpgrading,
    localKeyPair,
    portfolio,
    refreshBalances,
    settleTransaction,
    upgradeProgress,
  ]);

  const startNewTransfer = useCallback(() => {
    setActiveTransferHash(null);
    setSubmitError(null);
  }, []);

  const sendTransfer = useCallback(
    async ({ recipient, amount: amountText, deadlineMinutes }: TransferRequest) => {
      if (!accountAddress || !smartAccount || !localKeyPair) return;
      startNewTransfer();

      if (!isAddress(recipient)) {
        setSubmitError('Enter a full recipient address: 0x followed by 40 characters.');
        return;
      }

      let amount: bigint;
      try {
        amount = parseEther(amountText.trim());
      } catch {
        setSubmitError('Enter the amount as a number, such as 12.5.');
        return;
      }
      if (amount <= 0n) {
        setSubmitError('Enter an amount above 0.');
        return;
      }

      if (amount > smartAccount.token) {
        setSubmitError(`Your smart account holds only ${formatAmount(smartAccount.token)} PQD.`);
        return;
      }

      const owner = accountAddress;
      const epoch = accountEpochRef.current;
      const isStale = () => accountEpochRef.current !== epoch;

      setIsSubmittingTransfer(true);
      setSigningPhase('preparing');
      try {
        const { account } = await chain.readPortfolio(owner);
        if (isStale() || !account) return;

        const intent: Intent = {
          chainId: BigInt(BSC_TESTNET_CHAIN_ID),
          account: account.address,
          ...planTransfer(recipient, amount),
          nonce: account.nonce,
          deadline: BigInt(Math.floor(Date.now() / 1000) + deadlineMinutes * 60),
        };
        const { digest } = hashIntent(intent);

        setSigningPhase('mldsa_signing');
        await sleep(320); // Lets the browser paint before the synchronous signature
        if (isStale()) return;

        const pqSignature = signMlDsa65(digest, localKeyPair.skHex);
        if (!verifyMlDsa65(pqSignature, digest, localKeyPair.pkHex)) {
          throw new ReadableError('The post-quantum signature failed its check in this browser. Nothing was sent.');
        }

        setSigningPhase('ecdsa_signing');
        await chain.signWithWallet();
        if (isStale()) return;

        setSigningPhase('submitting');
        const txHash = await chain.executeTransfer(owner, intent, recipient, amount);
        if (isStale()) return;

        const record: TransferRecord = {
          txHash,
          intent,
          digest,
          recipient,
          amount,
          status: 'Pending',
        };
        setTransfers((prev) => [record, ...prev]);
        setActiveTransferHash(txHash);
        setSigningPhase('idle');
        addPendingActivity({
          type: 'send',
          counterparty: recipient,
          asset: 'PQD',
          amount,
          txHash,
        });

        await settleTransaction(txHash);
        if (isStale()) return;
        await refreshBalances(owner, epoch);
      } catch (error) {
        if (isStale()) return;
        setSubmitError(explainError(error));
      } finally {
        if (!isStale()) {
          setIsSubmittingTransfer(false);
          setSigningPhase('idle');
        }
      }
    },
    [
      accountAddress,
      addPendingActivity,
      localKeyPair,
      refreshBalances,
      settleTransaction,
      smartAccount,
      startNewTransfer,
    ],
  );

  const value: DemoContextValue = {
    activeTab,
    setActiveTab,
    isConnected,
    accountAddress,
    startDemo,
    disconnectWallet,
    portfolio,
    riskState,
    smartAccount,
    isUpgraded,
    tokenBalance,
    hasAssetsToMove,
    localKeyPair,
    holdsAccountKey,
    isKeyBackedUp,
    downloadKeyBackup,
    restoreKeyBackup,
    autoTransferStatus,
    autoTransferAction,
    autoTransferError,
    dismissAutoTransferError,
    runAutoTransferAction,
    upgradeProgress,
    isUpgrading,
    startUpgrade,
    transfers,
    activeTransfer,
    startNewTransfer,
    isSubmittingTransfer,
    submitError,
    signingPhase,
    sendTransfer,
    activityRecords: activity.records,
    toasts,
    dismissToast,
  };

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error('useDemo must be used inside DemoProvider');
  }
  return ctx;
}
