import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  http,
  keccak256,
  parseEther,
  publicActions,
  toBytes,
  zeroAddress,
  type Address,
  type Chain,
  type EIP1193Provider,
  type Hex,
} from "viem"
import { accountAbi, erc20Abi, factoryAbi, registerAbi } from "./lib/abi.ts"
import { nativeSymbol, targetChain } from "./lib/chain.ts"
import { explainError, explorerUrl, formatAmount, logTx, shortAddress } from "./lib/format.ts"
import { bufferedGas } from "./lib/gas.ts"
import { accountSalt, hashIntent, planExecute, type ExecuteMode, type FieldError } from "./lib/intent.ts"
import { generateMlDsa65, importMlDsa65, signMlDsa65, type MlDsaKeypair } from "./lib/mldsa.ts"
import { loadContracts, missingContractConfig } from "./lib/contracts.ts"
import { loadMigrateConfig } from "./lib/migrate.ts"
import { loadKey, saveKey } from "./lib/storage.ts"
import { connectWallet, ensureChain, injectedProvider, readSession, withCappedGas, type EthereumProvider } from "./lib/wallet.ts"

type Portfolio = {
  eoaNonce: number
  eoaNative: bigint
  account: Address | null
  accountNonce: bigint | null
  pubKey: Hex | null
  accountNative: bigint
  eoaToken: bigint
  accountToken: bigint
  tokenSymbol: string
  tokenDecimals: number
}

type Activity = { label: string; hash: Hex }

const GAS_RESERVE = parseEther("0.005")

export default function App() {
  const chain = useMemo(() => targetChain(), [])
  const symbol = nativeSymbol(chain)
  const contracts = useMemo(() => loadContracts(), [])
  const migrate = useMemo(() => loadMigrateConfig(), [])
  const configMissing = missingContractConfig(contracts)
  const [wallet, setWallet] = useState<{ address: Address; chainId: number } | null>(null)
  const [keyVersion, setKeyVersion] = useState(0)
  const [loadedKey, setLoadedKey] = useState<{ key: MlDsaKeypair | null; error: string; ready: boolean }>({
    key: null,
    error: "",
    ready: true,
  })
  const [storedPortfolio, setStoredPortfolio] = useState<{ key: string; value: Portfolio } | null>(null)
  const [portfolioReady, setPortfolioReady] = useState(false)
  const [notice, setNotice] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [live, setLive] = useState("Connect a wallet to start.")
  const [activity, setActivity] = useState<Activity[]>([])
  const [upgradeConfirm, setUpgradeConfirm] = useState(false)
  const [form, setForm] = useState<{
    mode: ExecuteMode
    recipient: string
    amount: string
    minutes: string
  }>({
    mode: "bnb" as ExecuteMode,
    recipient: "",
    amount: "",
    minutes: "60",
  })
  const [formErrors, setFormErrors] = useState<FieldError[]>([])
  const summaryRef = useRef<HTMLDivElement>(null)
  const focusErrors = useRef(false)
  const onChain = wallet?.chainId === chain.id
  const portfolioKey = wallet && onChain
    ? `${wallet.address}:${wallet.chainId}:${contracts.register}:${contracts.token}`
    : ""
  const view = storedPortfolio?.key === portfolioKey ? storedPortfolio.value : null
  const account = view?.account ?? null
  const key = loadedKey.key
  const keyMatches = Boolean(key && view?.pubKey && key.publicKey.toLowerCase() === view.pubKey.toLowerCase())

  useEffect(() => {
    if (!focusErrors.current || formErrors.length === 0) return
    focusErrors.current = false
    summaryRef.current?.focus()
  }, [formErrors])

  useEffect(() => {
    if (!wallet) {
      setLoadedKey({ key: null, error: "", ready: true })
      return
    }
    const stored = loadKey(wallet.address)
    if (!stored) {
      setLoadedKey({ key: null, error: "", ready: true })
      return
    }
    let ignore = false
    setLoadedKey({ key: null, error: "", ready: false })
    void importMlDsa65(stored.publicKey, stored.secretKey)
      .then((imported) => {
        if (!ignore) setLoadedKey({ key: imported, error: "", ready: true })
      })
      .catch((error: unknown) => {
        if (!ignore) setLoadedKey({ key: null, error: explainError(error), ready: true })
      })
    return () => { ignore = true }
  }, [wallet, keyVersion])

  const refresh = useCallback(async (address: Address): Promise<Portfolio | null> => {
    const provider = injectedProvider()
    if (!provider) return null
    const client = makeClient(provider, address, chain)
    const [eoaNonce, eoaNative] = await Promise.all([
      client.getTransactionCount({ address, blockTag: "latest" }),
      client.getBalance({ address }),
    ])
    const next: Portfolio = {
      eoaNonce,
      eoaNative,
      account: null,
      accountNonce: null,
      pubKey: null,
      accountNative: 0n,
      eoaToken: 0n,
      accountToken: 0n,
      tokenSymbol: "PQD",
      tokenDecimals: 18,
    }
    if (contracts.register) {
      const found = await client.readContract({
        address: contracts.register,
        abi: registerAbi,
        functionName: "getSmartAccount",
        args: [address],
      })
      if (found !== zeroAddress) {
        const [nonce, storedKey, native] = await Promise.all([
          client.readContract({ address: found, abi: accountAbi, functionName: "nonce" }),
          client.readContract({ address: found, abi: accountAbi, functionName: "pqPubKey" }),
          client.getBalance({ address: found }),
        ])
        next.account = found
        next.accountNonce = nonce
        next.pubKey = storedKey
        next.accountNative = native
      }
    }
    if (contracts.token) {
      try {
        const token = contracts.token
        const [decimals, tokenSymbol, eoaToken, accountToken] = await Promise.all([
          client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
          client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
          client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
          next.account
            ? client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [next.account] })
            : Promise.resolve(0n),
        ])
        next.tokenDecimals = Number(decimals)
        next.tokenSymbol = tokenSymbol
        next.eoaToken = eoaToken
        next.accountToken = accountToken
      } catch {
        setNotice((current) => ({ ...current, assets: "Token balances could not be loaded. Native balances are still shown." }))
      }
    }
    return next
  }, [chain, contracts.register, contracts.token])

  useEffect(() => {
    const provider = injectedProvider()
    if (!provider) return
    let ignore = false
    const sync = async () => {
      try {
        const session = await readSession(provider)
        if (ignore) return
        setWallet(session.address ? { address: session.address, chainId: session.chainId } : null)
      } catch (error) {
        if (!ignore) setNotice((current) => ({ ...current, wallet: explainError(error) }))
      }
    }
    void sync()
    const onChange = () => { void sync() }
    provider.on?.("accountsChanged", onChange)
    provider.on?.("chainChanged", onChange)
    return () => {
      ignore = true
      provider.removeListener?.("accountsChanged", onChange)
      provider.removeListener?.("chainChanged", onChange)
    }
  }, [])

  useEffect(() => {
    if (!wallet || wallet.chainId !== chain.id) {
      setPortfolioReady(false)
      return
    }
    let ignore = false
    const requestKey = `${wallet.address}:${wallet.chainId}:${contracts.register}:${contracts.token}`
    setPortfolioReady(false)
    void refresh(wallet.address)
      .then((next) => {
        if (!ignore && next) setStoredPortfolio({ key: requestKey, value: next })
      })
      .catch((error: unknown) => {
        if (!ignore) setNotice((current) => ({ ...current, assets: explainError(error) }))
      })
      .finally(() => {
        if (!ignore) setPortfolioReady(true)
      })
    return () => { ignore = true }
  }, [wallet, chain.id, contracts.register, contracts.token, refresh])

  async function reload() {
    if (!wallet || !onChain) return
    const next = await refresh(wallet.address)
    if (next) setStoredPortfolio({ key: portfolioKey, value: next })
  }

  async function run(section: string, label: string, action: () => Promise<Hex>) {
    const provider = injectedProvider()
    if (!provider || !wallet || !onChain) {
      setNotice((current) => ({ ...current, [section]: onChain ? "Connect a wallet first." : `Switch to ${chain.name} first.` }))
      return
    }
    setBusy(section)
    setNotice((current) => ({ ...current, [section]: "" }))
    try {
      const hash = await action()
      setActivity((items) => [{ label, hash }, ...items].slice(0, 6))
      setLive(`${label} confirmed.`)
      await reload()
    } catch (error) {
      setNotice((current) => ({ ...current, [section]: explainError(error) }))
      setLive(explainError(error))
    } finally {
      setBusy(null)
    }
  }

  async function onConnect() {
    const provider = injectedProvider()
    if (!provider) {
      setNotice((current) => ({ ...current, wallet: "No browser wallet found. Install MetaMask and refresh the page." }))
      return
    }
    setBusy("wallet")
    try {
      const session = await connectWallet(provider)
      setWallet(session.address ? { address: session.address, chainId: session.chainId } : null)
      setNotice((current) => ({ ...current, wallet: "" }))
    } catch (error) {
      setNotice((current) => ({ ...current, wallet: explainError(error) }))
    } finally {
      setBusy(null)
    }
  }

  async function onSwitch() {
    const provider = injectedProvider()
    if (!provider) return
    setBusy("wallet")
    try {
      await ensureChain(provider, chain)
      const session = await readSession(provider)
      setWallet(session.address ? { address: session.address, chainId: session.chainId } : null)
      setNotice((current) => ({ ...current, wallet: "" }))
    } catch (error) {
      setNotice((current) => ({ ...current, wallet: explainError(error) }))
    } finally {
      setBusy(null)
    }
  }

  async function onUpgrade() {
    if (!wallet || !onChain || !contracts.factory || !contracts.register) return
    setUpgradeConfirm(false)
    setBusy("upgrade")
    setNotice((current) => ({ ...current, upgrade: "" }))
    try {
      const client = requireClient(wallet.address, chain)
      let activeKey = key
      if (!activeKey) {
        const stored = loadKey(wallet.address)
        if (stored) {
          setLive("Loading the account key.")
          activeKey = await importMlDsa65(stored.publicKey, stored.secretKey)
        } else {
          setLive("Creating an account key.")
          activeKey = await generateMlDsa65()
          saveKey(wallet.address, activeKey)
          setKeyVersion((version) => version + 1)
        }
      }

      let target = account
      const reader = makeReader(chain)
      if (!target) {
        setLive("Confirm account creation in the wallet.")
        const createArgs = [wallet.address, 1, activeKey.publicKey, accountSalt(wallet.address, activeKey.publicKey)] as const
        const gas = bufferedGas(await reader.estimateContractGas({
          address: contracts.factory,
          abi: factoryAbi,
          functionName: "createAccount",
          args: createArgs,
          account: wallet.address,
        }))
        const hash = await client.writeContract({
          address: contracts.factory,
          abi: factoryAbi,
          functionName: "createAccount",
          args: createArgs,
          account: wallet.address,
          gas,
        })
        await client.waitForTransactionReceipt({ hash })
        setActivity((items) => [{ label: "Account upgrade", hash }, ...items].slice(0, 6))
        target = await client.readContract({
          address: contracts.register,
          abi: registerAbi,
          functionName: "getSmartAccount",
          args: [wallet.address],
        })
        if (target === zeroAddress) throw new Error("The smart account was not registered.")
      }

      if (migrate.token && contracts.token) {
        const tokenBalance = await client.readContract({
          address: contracts.token,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [wallet.address],
        })
        if (tokenBalance > 0n) {
          setLive("Confirm the token transfer in the wallet.")
          const gas = bufferedGas(await reader.estimateContractGas({
            address: contracts.token,
            abi: erc20Abi,
            functionName: "transfer",
            args: [target, tokenBalance],
            account: wallet.address,
          }))
          const hash = await client.writeContract({
            address: contracts.token,
            abi: erc20Abi,
            functionName: "transfer",
            args: [target, tokenBalance],
            account: wallet.address,
            gas,
          })
          await client.waitForTransactionReceipt({ hash })
          setActivity((items) => [{ label: "Token upgrade", hash }, ...items].slice(0, 6))
        }
      }

      if (migrate.native) {
        const nativeBalance = await client.getBalance({ address: wallet.address })
        if (nativeBalance > GAS_RESERVE) {
          setLive(`Confirm the ${symbol} transfer in the wallet.`)
          const value = nativeBalance - GAS_RESERVE
          const gas = bufferedGas(await reader.estimateGas({
            account: wallet.address,
            to: target,
            value,
          }))
          const hash = await client.sendTransaction({
            account: wallet.address,
            to: target,
            value,
            gas,
          })
          await client.waitForTransactionReceipt({ hash })
          setActivity((items) => [{ label: `${symbol} upgrade`, hash }, ...items].slice(0, 6))
        }
      }

      setLive("Account upgrade complete.")
      await reload()
    } catch (error) {
      setNotice((current) => ({ ...current, upgrade: explainError(error) }))
      setLive(explainError(error))
    } finally {
      setBusy(null)
    }
  }

  function onExecute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!wallet || !onChain) {
      focusErrors.current = true
      setFormErrors([{ id: "wallet", message: "Connect a wallet on the correct network" }])
      return
    }
    const errors: FieldError[] = []
    if (configMissing) errors.push({ id: "wallet", message: "Contract addresses are missing from the project configuration" })
    if (!view) {
      errors.push({
        id: "wallet",
        message: portfolioReady ? "Balances could not be loaded" : "Balances are still loading",
      })
    } else if (!loadedKey.ready) {
      errors.push({ id: "upgrade", message: "The account key is still loading" })
    } else if (!account) {
      errors.push({ id: "upgrade", message: "Upgrade this account first" })
    } else if (!key) {
      errors.push({ id: "upgrade", message: "The account key is missing in this browser" })
    } else if (!keyMatches) {
      errors.push({ id: "upgrade", message: "The current key does not match this account" })
    }
    if (form.mode === "erc20" && !contracts.token) errors.push({ id: "execute", message: "The token contract is missing from the project configuration" })
    const planned = planExecute({
      ...form,
      token: contracts.token,
      tokenDecimals: view?.tokenDecimals ?? 18,
      tokenBalance: view?.accountToken ?? 0n,
      nativeBalance: view?.accountNative ?? 0n,
    })
    if (!planned.ok || errors.length > 0) {
      focusErrors.current = true
      setFormErrors(errors.concat(planned.ok ? [] : planned.errors))
      return
    }
    const { plan, minutes } = planned
    const publicKey = key?.publicKey
    const secretKey = key?.secretKey
    if (!publicKey || !secretKey || !account || !keyMatches) return
    setFormErrors([])
    void run("execute", "Transfer", async () => {
      const client = requireClient(wallet.address, chain)
      setLive("Preparing the transfer.")
      const nonce = await client.readContract({ address: account, abi: accountAbi, functionName: "nonce" })
      const deadline = BigInt(Math.floor(Date.now() / 1000) + minutes * 60)
      const local = hashIntent({
        chainId: BigInt(chain.id),
        account,
        target: plan.target,
        value: plan.value,
        data: plan.data,
        nonce,
        deadline,
      })
      const onchain = await client.readContract({
        address: account,
        abi: accountAbi,
        functionName: "hashIntent",
        args: [plan.target, plan.value, plan.data, deadline],
      })
      if (onchain[0] !== local.innerHash || onchain[1] !== local.digest) {
        throw new Error("The transfer details did not match. Signing was stopped.")
      }
      logTx("send intent", {
        chainId: chain.id,
        from: wallet.address,
        account,
        mode: form.mode,
        recipient: form.recipient,
        amount: form.amount,
        minutes,
        target: plan.target,
        value: plan.value,
        data: plan.data,
        nonce,
        deadline,
        innerHash: local.innerHash,
        digest: local.digest,
      })
      setLive("Confirm in the wallet.")
      const ecdsaSig = await client.signMessage({ account: wallet.address, message: { raw: toBytes(local.innerHash) } })
      const pqSignature = await signMlDsa65(secretKey, local.digest, publicKey)
      const calldata = encodeFunctionData({
        abi: accountAbi,
        functionName: "execute",
        args: [plan.target, plan.value, plan.data, deadline, ecdsaSig, pqSignature],
      })
      const executeArgs = [plan.target, plan.value, plan.data, deadline, ecdsaSig, pqSignature] as const
      const estimate = await makeReader(chain).estimateContractGas({
        address: account,
        abi: accountAbi,
        functionName: "execute",
        args: executeArgs,
        account: wallet.address,
      })
      const gas = bufferedGas(estimate)
      logTx("send execute", {
        to: account,
        from: wallet.address,
        functionName: "execute",
        target: plan.target,
        value: plan.value,
        data: plan.data,
        deadline,
        ecdsaSig,
        pqSignature,
        calldata,
        calldataHash: keccak256(calldata),
        estimate,
        gas,
      })
      setLive("Submitting the transfer.")
      const hash = await client.writeContract({
        address: account,
        abi: accountAbi,
        functionName: "execute",
        args: executeArgs,
        account: wallet.address,
        gas,
      })
      logTx("send submitted", { hash })
      await client.waitForTransactionReceipt({ hash })
      return hash
    })
  }

  const needsUpgrade = Boolean(onChain && view && view.eoaNonce > 0 && !account)
  const accountSecure = Boolean(onChain && view && account)

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <div className="brand">
          <p className="mark">PQ-BSC</p>
          <div>
            <h1>Smart account</h1>
            <p className="lede">Hold and send assets from a dedicated account.</p>
          </div>
        </div>
        <div className="top-actions">
          <p className={wallet && !onChain ? "pill warn" : "pill"}>Chain {wallet?.chainId ?? chain.id}</p>
          {wallet ? <p className="mono">{shortAddress(wallet.address)}</p> : null}
          {!wallet ? (
            <button type="button" className="primary" onClick={() => void onConnect()} disabled={busy !== null}>Connect wallet</button>
          ) : null}
          {wallet && !onChain ? (
            <button type="button" className="primary" onClick={() => void onSwitch()} disabled={busy !== null}>Switch to {chain.name}</button>
          ) : null}
        </div>
      </header>

      <main id="main" className="page">
        {wallet && onChain ? (
          <section id="assets" className="assets-top" aria-label="Balances">
            <div className="stats">
              <Stat label={`Wallet ${symbol}`} value={view ? formatAmount(view.eoaNative) : "—"} />
              <Stat label={`Account ${symbol}`} value={account && view ? formatAmount(view.accountNative) : "—"} />
              <Stat label={`Wallet ${view?.tokenSymbol ?? "token"}`} value={contracts.token && view ? formatAmount(view.eoaToken, view.tokenDecimals) : "—"} />
              <Stat label={`Account ${view?.tokenSymbol ?? "token"}`} value={account && contracts.token && view ? formatAmount(view.accountToken, view.tokenDecimals) : "—"} />
            </div>
            <Alert>{notice.assets ?? ""}</Alert>
          </section>
        ) : null}

        <section id="wallet" className="status" aria-live="polite">
          {configMissing ? <p className="alert" role="alert">Contract addresses are missing. Set them in the project environment and restart.</p> : null}
          {!wallet ? <p>Connect a wallet to view balances.</p> : null}
          {wallet && !onChain ? <p>Switch to {chain.name} to continue.</p> : null}
          <Alert>{notice.wallet ?? ""}</Alert>
          <Alert>{loadedKey.error}</Alert>
        </section>

        {view && account && loadedKey.ready && !keyMatches ? (
          <section id="upgrade" className="card" aria-labelledby="key-title">
            <h2 id="key-title">Account key unavailable</h2>
            <p>This browser does not have a matching key for the smart account. Sending stays blocked until that key is available.</p>
          </section>
        ) : null}

        {needsUpgrade ? (
          <section id="upgrade" className="upgrade" aria-labelledby="upgrade-title">
            <h2 id="upgrade-title">This wallet is not quantum-resistant</h2>
            <p>Complete the account upgrade to protect this wallet.</p>
            {upgradeConfirm ? (
              <div className="upgrade-confirm">
                <p>Confirm upgrade? A smart account will be created if needed, and remaining assets will move into it.</p>
                <div className="actions">
                  <button type="button" className="primary" disabled={busy !== null || configMissing} onClick={() => void onUpgrade()}>
                    {busy === "upgrade" ? "Upgrading…" : "Confirm upgrade"}
                  </button>
                  <button type="button" className="secondary" disabled={busy !== null} onClick={() => setUpgradeConfirm(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="actions">
                <button type="button" className="primary" disabled={busy !== null || configMissing} onClick={() => setUpgradeConfirm(true)}>Upgrade account</button>
              </div>
            )}
            <Alert>{notice.upgrade ?? ""}</Alert>
          </section>
        ) : null}

        {accountSecure ? (
          <section id="secure" className="secure" aria-labelledby="secure-title">
            <h2 id="secure-title">This account is secure</h2>
            <p>This smart account has post-quantum (PQ) capability.</p>
          </section>
        ) : null}

        <section id="execute" className="card" aria-labelledby="send-title">
          <h2 id="send-title">Send</h2>
          <p className="status-line" aria-live="polite">{live}</p>
          <form onSubmit={onExecute}>
            {formErrors.length > 0 ? (
              <div className="error-summary" role="alert" tabIndex={-1} ref={summaryRef}>
                <h3>Cannot send yet</h3>
                <ul>
                  {formErrors.map((error) => (
                    <li key={`${error.id}-${error.message}`}><a href={`#${error.id}`}>{error.message}</a></li>
                  ))}
                </ul>
              </div>
            ) : null}
            <fieldset className="modes">
              <legend>What to send</legend>
              <label><input type="radio" name="mode" value="bnb" checked={form.mode === "bnb"} onChange={() => setForm({ ...form, mode: "bnb" })} />{symbol}</label>
              <label><input type="radio" name="mode" value="erc20" checked={form.mode === "erc20"} onChange={() => setForm({ ...form, mode: "erc20" })} />Token</label>
            </fieldset>
            <Field id="recipient" label="Recipient">
              <input id="recipient" value={form.recipient} autoComplete="off" spellCheck={false} aria-invalid={hasError(formErrors, "recipient")} onChange={(event) => setForm({ ...form, recipient: event.target.value })} />
            </Field>
            <Field id="amount" label="Amount">
              <input id="amount" inputMode="decimal" value={form.amount} aria-invalid={hasError(formErrors, "amount")} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
            </Field>
            <Field id="minutes" label="Valid for (minutes)">
              <input id="minutes" inputMode="numeric" value={form.minutes} aria-invalid={hasError(formErrors, "minutes")} onChange={(event) => setForm({ ...form, minutes: event.target.value })} />
            </Field>
            <Alert>{notice.execute ?? ""}</Alert>
            <div className="actions">
              <button type="submit" className="primary" disabled={busy !== null || (Boolean(wallet && onChain) && (!view || !loadedKey.ready))}>{busy === "execute" ? "Sending…" : "Confirm and send"}</button>
            </div>
          </form>
        </section>

        {activity.length > 0 ? (
          <section className="card" aria-labelledby="activity-title">
            <h2 id="activity-title">Recent activity</h2>
            <ul className="log-list">
              {activity.map((item) => {
                const href = explorerUrl(chain, "tx", item.hash)
                return (
                  <li key={item.hash}>
                    {item.label}{" "}
                    {href ? <a href={href} target="_blank" rel="noreferrer">{shortAddress(item.hash)}</a> : <span className="mono">{shortAddress(item.hash)}</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}
      </main>
    </>
  )
}

function makeClient(provider: EthereumProvider, address: Address, chain: Chain) {
  return createWalletClient({
    account: address,
    chain,
    transport: custom(withCappedGas(provider, chain) as EIP1193Provider),
  }).extend(publicActions)
}

function makeReader(chain: Chain) {
  return createPublicClient({
    chain,
    transport: http(),
  })
}

function requireClient(address: Address, chain: Chain) {
  const provider = injectedProvider()
  if (!provider) throw new Error("No browser wallet found.")
  return makeClient(provider, address, chain)
}

function hasError(errors: FieldError[], id: string): boolean {
  return errors.some((error) => error.id === id)
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {children}
    </label>
  )
}

function Alert({ children }: { children: string }) {
  if (!children) return null
  return <p className="alert" role="alert">{children}</p>
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="stat">
      <p className="stat-label">{label}</p>
      <strong>{value}</strong>
    </article>
  )
}

