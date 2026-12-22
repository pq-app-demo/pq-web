import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  createWalletClient,
  custom,
  getAddress,
  isAddress,
  keccak256,
  parseUnits,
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
import { explainError, explorerUrl, formatAmount, shortAddress } from "./lib/format.ts"
import { accountSalt, hashIntent, planExecute, type ExecuteMode, type FieldError } from "./lib/intent.ts"
import { generateMlDsa65, importMlDsa65, signMlDsa65, type MlDsaKeypair } from "./lib/mldsa.ts"
import { clearKey, loadContracts, loadKey, saveContracts, saveKey, type ContractConfig } from "./lib/storage.ts"
import { connectWallet, ensureChain, injectedProvider, readSession, type EthereumProvider } from "./lib/wallet.ts"

type AddressDraft = { verify: string; register: string; factory: string; token: string }

type Portfolio = {
  eoaNonce: number
  eoaNative: bigint
  account: Address | null
  accountNonce: bigint | null
  pubKeyHash: Hex | null
  accountNative: bigint
  eoaToken: bigint
  accountToken: bigint
  tokenSymbol: string
  tokenDecimals: number
}

type Activity = { label: string; hash: Hex }

export default function App() {
  const chain = useMemo(() => targetChain(), [])
  const symbol = nativeSymbol(chain)
  const [wallet, setWallet] = useState<{ address: Address; chainId: number } | null>(null)
  const [contracts, setContracts] = useState<ContractConfig>(() => loadContracts())
  const [draft, setDraft] = useState<AddressDraft>(() => loadContracts())
  const [configOpen, setConfigOpen] = useState(() => !loadContracts().factory)
  const [keyVersion, setKeyVersion] = useState(0)
  const [storedPortfolio, setStoredPortfolio] = useState<{ key: string; value: Portfolio } | null>(null)
  const [predicted, setPredicted] = useState<{ fingerprint: Hex; address: Address } | null>(null)
  const [notice, setNotice] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [live, setLive] = useState("连接 BSC Testnet 上的 MetaMask 后开始。")
  const [activity, setActivity] = useState<Activity[]>([])
  const [replacing, setReplacing] = useState(false)
  const [executed, setExecuted] = useState(false)
  const [nativeAmount, setNativeAmount] = useState("0.01")
  const [tokenAmount, setTokenAmount] = useState("10")
  const [form, setForm] = useState<{
    mode: ExecuteMode
    recipient: string
    amount: string
    token: string
    customTarget: string
    customValue: string
    customData: string
    minutes: string
  }>({
    mode: "bnb" as ExecuteMode,
    recipient: "",
    amount: "",
    token: loadContracts().token,
    customTarget: "",
    customValue: "0",
    customData: "0x",
    minutes: "60",
  })
  const [formErrors, setFormErrors] = useState<FieldError[]>([])
  const summaryRef = useRef<HTMLDivElement>(null)
  const focusErrors = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const onChain = wallet?.chainId === chain.id
  const portfolioKey = wallet && onChain
    ? `${wallet.address}:${wallet.chainId}:${contracts.register}:${contracts.token}`
    : ""
  const view = storedPortfolio?.key === portfolioKey ? storedPortfolio.value : null
  const account = view?.account ?? null
  const loadedKey = useMemo(() => {
    if (!wallet || keyVersion < 0) return { key: null as MlDsaKeypair | null, error: "" }
    const stored = loadKey(wallet.address)
    if (!stored) return { key: null, error: "" }
    try {
      return { key: importMlDsa65(stored.publicKey, stored.secretKey), error: "" }
    } catch (error) {
      return { key: null, error: explainError(error) }
    }
  }, [wallet, keyVersion])
  const key = loadedKey.key

  useEffect(() => {
    if (!focusErrors.current || formErrors.length === 0) return
    focusErrors.current = false
    summaryRef.current?.focus()
  }, [formErrors])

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
      pubKeyHash: null,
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
        const [nonce, hash, native] = await Promise.all([
          client.readContract({ address: found, abi: accountAbi, functionName: "nonce" }),
          client.readContract({ address: found, abi: accountAbi, functionName: "pqPubKeyHash" }),
          client.getBalance({ address: found }),
        ])
        next.account = found
        next.accountNonce = nonce
        next.pubKeyHash = hash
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
        setNotice((current) => ({ ...current, assets: "ERC-20 余额读取失败，原生币余额仍然有效。" }))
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
    if (!wallet || wallet.chainId !== chain.id) return
    let ignore = false
    const requestKey = `${wallet.address}:${wallet.chainId}:${contracts.register}:${contracts.token}`
    void refresh(wallet.address)
      .then((next) => {
        if (!ignore && next) setStoredPortfolio({ key: requestKey, value: next })
      })
      .catch((error: unknown) => {
        if (!ignore) setNotice((current) => ({ ...current, risk: explainError(error) }))
      })
    return () => { ignore = true }
  }, [wallet, chain.id, contracts.register, contracts.token, refresh])

  useEffect(() => {
    if (!wallet || !onChain || !key || !contracts.factory || account) return
    const provider = injectedProvider()
    if (!provider) return
    const publicKey = key.publicKey
    const nextFingerprint = keccak256(publicKey)
    let ignore = false
    const client = makeClient(provider, wallet.address, chain)
    void client.readContract({
      address: contracts.factory,
      abi: factoryAbi,
      functionName: "computeAddress",
      args: [wallet.address, 1, publicKey, accountSalt(wallet.address, publicKey)],
    }).then((value) => {
      if (!ignore) setPredicted({ fingerprint: nextFingerprint, address: value })
    }).catch(() => {
      if (!ignore) setPredicted(null)
    })
    return () => { ignore = true }
  }, [wallet, onChain, key, contracts.factory, account, chain])

  async function reload() {
    if (!wallet || !onChain) return
    const next = await refresh(wallet.address)
    if (next) setStoredPortfolio({ key: portfolioKey, value: next })
  }

  async function run(section: string, label: string, action: () => Promise<Hex>) {
    const provider = injectedProvider()
    if (!provider || !wallet || !onChain) {
      setNotice((current) => ({ ...current, [section]: onChain ? "请先连接钱包。" : `请先切换到 ${chain.name}。` }))
      return
    }
    setBusy(section)
    setNotice((current) => ({ ...current, [section]: "" }))
    try {
      const hash = await action()
      setActivity((items) => [{ label, hash }, ...items].slice(0, 6))
      setLive(`${label}已确认。`)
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
      setNotice((current) => ({ ...current, wallet: "没有检测到浏览器钱包。安装 MetaMask 后刷新页面。" }))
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

  async function onGenerate() {
    if (!wallet) return
    setBusy("key")
    setNotice((current) => ({ ...current, key: "" }))
    setLive("正在浏览器内生成 ML-DSA-65 密钥对。")
    try {
      await new Promise((resolve) => setTimeout(resolve, 30))
      const next = generateMlDsa65()
      saveKey(wallet.address, next)
      setKeyVersion((version) => version + 1)
      setReplacing(false)
      setLive("密钥只保存在这台浏览器。")
    } catch (error) {
      setNotice((current) => ({ ...current, key: explainError(error) }))
    } finally {
      setBusy(null)
    }
  }

  async function onImport(file: File) {
    if (!wallet) return
    setBusy("key")
    try {
      const parsed = JSON.parse(await file.text()) as { publicKey?: string; secretKey?: string }
      const next = importMlDsa65(parsed.publicKey ?? "", parsed.secretKey ?? "")
      saveKey(wallet.address, next)
      setKeyVersion((version) => version + 1)
      setReplacing(false)
      setNotice((current) => ({ ...current, key: "" }))
      setLive("已导入 ML-DSA-65 密钥。")
    } catch (error) {
      setNotice((current) => ({ ...current, key: explainError(error) }))
    } finally {
      setBusy(null)
    }
  }

  function onSaveContracts() {
    const saved: ContractConfig = { verify: "", register: "", factory: "", token: "" }
    for (const field of ["verify", "register", "factory", "token"] as const) {
      const raw = draft[field].trim()
      if (!raw) continue
      if (!isAddress(raw)) {
        setNotice((current) => ({ ...current, config: `${fieldLabel(field)}不是有效地址。` }))
        return
      }
      saved[field] = getAddress(raw)
    }
    if (!saved.register || !saved.factory || !saved.verify) {
      setNotice((current) => ({ ...current, config: "注册表、验签合约和工厂都需要填写。" }))
      return
    }
    saveContracts(saved)
    setContracts(saved)
    setDraft(saved)
    setForm((current) => ({ ...current, token: current.token || saved.token }))
    setNotice((current) => ({ ...current, config: "" }))
    setLive("合约地址已保存在这台浏览器。")
  }

  async function onDeploy() {
    if (!wallet || !key || !contracts.factory) return
    const publicKey = key.publicKey
    const salt = accountSalt(wallet.address, publicKey)
    await run("deploy", "智能账户部署", async () => {
      const client = requireClient(wallet.address, chain)
      setLive("正在用 CREATE2 部署 SmartAccount，工厂会写入注册表。")
      const hash = await client.writeContract({
        address: contracts.factory as Address,
        abi: factoryAbi,
        functionName: "createAccount",
        args: [wallet.address, 1, publicKey, salt],
        account: wallet.address,
      })
      await client.waitForTransactionReceipt({ hash })
      return hash
    })
  }

  async function onMigrateNative() {
    if (!wallet || !account) return
    let value = 0n
    try {
      value = parseUnits(nativeAmount.trim(), 18)
      if (value <= 0n) throw new Error("数量要大于 0")
    } catch (error) {
      setNotice((current) => ({ ...current, migrate: explainError(error) }))
      return
    }
    await run("migrate", `${symbol} 迁入`, async () => {
      const client = requireClient(wallet.address, chain)
      setLive(`正在把 ${symbol} 从 EOA 转入智能账户。`)
      const hash = await client.sendTransaction({ account: wallet.address, to: account, value })
      await client.waitForTransactionReceipt({ hash })
      return hash
    })
  }

  async function onFaucet() {
    if (!wallet || !contracts.token) return
    await run("migrate", "领取测试币", async () => {
      const client = requireClient(wallet.address, chain)
      const hash = await client.writeContract({
        address: contracts.token as Address,
        abi: erc20Abi,
        functionName: "faucet",
        args: [],
        account: wallet.address,
      })
      await client.waitForTransactionReceipt({ hash })
      return hash
    })
  }

  async function onMigrateToken() {
    if (!wallet || !account || !contracts.token) return
    let amount = 0n
    try {
      amount = parseUnits(tokenAmount.trim(), view?.tokenDecimals ?? 18)
      if (amount <= 0n) throw new Error("数量要大于 0")
    } catch (error) {
      setNotice((current) => ({ ...current, migrate: explainError(error) }))
      return
    }
    await run("migrate", "ERC-20 迁入", async () => {
      const client = requireClient(wallet.address, chain)
      setLive("正在把 ERC-20 转入智能账户。")
      const hash = await client.writeContract({
        address: contracts.token as Address,
        abi: erc20Abi,
        functionName: "transfer",
        args: [account, amount],
        account: wallet.address,
      })
      await client.waitForTransactionReceipt({ hash })
      return hash
    })
  }

  function onExecute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!wallet || !onChain) {
      focusErrors.current = true
      setFormErrors([{ id: "wallet", message: "先连接正确网络上的钱包" }])
      return
    }
    const errors: FieldError[] = []
    if (!key) errors.push({ id: "keys", message: "先生成或导入 ML-DSA-65 密钥" })
    if (!account) errors.push({ id: "deploy", message: "先部署智能账户" })
    const planned = planExecute({
      ...form,
      token: form.token || contracts.token,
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
    if (!publicKey || !secretKey || !account) return
    setFormErrors([])
    void run("execute", "轨道 B 执行", async () => {
      const client = requireClient(wallet.address, chain)
      setLive("正在读取 nonce，并计算意图摘要。")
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
      setLive("正在对照合约里的 hashIntent。")
      const onchain = await client.readContract({
        address: account,
        abi: accountAbi,
        functionName: "hashIntent",
        args: [plan.target, plan.value, plan.data, deadline],
      })
      if (onchain[0] !== local.innerHash || onchain[1] !== local.digest) {
        throw new Error("本地摘要和合约 hashIntent 不一致，已停止签名。")
      }
      setLive("请在 MetaMask 确认 ECDSA。它签的是 32 字节内部摘要。")
      const ecdsaSig = await client.signMessage({ account: wallet.address, message: { raw: toBytes(local.innerHash) } })
      setLive("正在本地对 digest 做 ML-DSA-65 签名。")
      const pqSignature = signMlDsa65(secretKey, local.digest)
      setLive("正在发送 execute。失败会整笔回滚，不会进入等待队列。")
      const hash = await client.writeContract({
        address: account,
        abi: accountAbi,
        functionName: "execute",
        args: [plan.target, plan.value, plan.data, deadline, ecdsaSig, publicKey, pqSignature],
        account: wallet.address,
      })
      await client.waitForTransactionReceipt({ hash })
      setExecuted(true)
      return hash
    })
  }

  const vulnerable = onChain && (view?.eoaNonce ?? 0) > 0
  const fingerprint = key ? keccak256(key.publicKey) : null
  const shownPredicted = predicted && fingerprint && predicted.fingerprint === fingerprint ? predicted.address : null
  const steps = [
    { href: "#wallet", label: "连接", done: Boolean(wallet && onChain) },
    { href: "#risk", label: "探测", done: Boolean(onChain && view) },
    { href: "#keys", label: "密钥", done: Boolean(key) },
    { href: "#deploy", label: "部署", done: Boolean(account) },
    { href: "#migrate", label: "迁入", done: Boolean(account && ((view?.accountNative ?? 0n) > 0n || (view?.accountToken ?? 0n) > 0n)) },
    { href: "#assets", label: "查询", done: Boolean(account && view) },
    { href: "#execute", label: "执行", done: executed },
  ]
  const current = steps.find((step) => !step.done)?.href ?? "#execute"
  const deployHint = !wallet
    ? "先连接钱包。"
    : !onChain
      ? `先切换到 ${chain.name}。`
      : !key
        ? "先生成 ML-DSA-65 密钥。"
        : !contracts.factory
          ? "先保存工厂、注册表和验签合约地址。"
          : account
            ? "注册表里已经有这个 EOA 的智能账户。"
            : ""

  return (
    <>
      <a className="skip" href="#main">跳到操作区</a>
      <header className="top">
        <div className="brand">
          <p className="mark">PQ-BSC</p>
          <div>
            <h1>混合后量子账户</h1>
            <p className="lede">ECDSA + ML-DSA-65 · 只执行轨道 B</p>
          </div>
        </div>
        <div className="top-actions">
          <p className={wallet && !onChain ? "pill warn" : "pill"}>Chain {wallet?.chainId ?? chain.id}</p>
          {wallet ? <p className="mono">{shortAddress(wallet.address)}</p> : null}
          {!wallet ? (
            <button type="button" className="primary" onClick={() => void onConnect()} disabled={busy !== null}>连接 MetaMask</button>
          ) : null}
          {wallet && !onChain ? (
            <button type="button" className="primary" onClick={() => void onSwitch()} disabled={busy !== null}>切换到 {chain.name}</button>
          ) : null}
        </div>
      </header>

      {vulnerable ? (
        <section className="banner danger" aria-labelledby="vuln-title">
          <h2 id="vuln-title">Quantum-Vulnerable</h2>
          <p>这个 EOA 的 nonce 是 {view?.eoaNonce.toString()}，已经有历史交易，ECDSA 公钥存在暴露线索。把资产迁入智能账户，之后的支出走双签。</p>
        </section>
      ) : null}
      {onChain && view && !vulnerable ? (
        <section className="banner" aria-labelledby="fresh-title">
          <h2 id="fresh-title">尚未检测到历史交易</h2>
          <p>nonce 仍是 0。可以提前生成密钥、部署智能账户，再把资产迁进去。</p>
        </section>
      ) : null}

      <div className="shell">
        <nav aria-label="操作步骤">
          <ol className="steps">
            {steps.map((step, index) => (
              <li key={step.href}>
                <a href={step.href} aria-current={step.href === current ? "step" : undefined}>
                  <span className="index">{String(index + 1).padStart(2, "0")}</span>
                  {step.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <main id="main" className="stack">
          <Section id="wallet" index="01" title="连接钱包">
            <p className="hint">目标网络是 {chain.name}（chain id {chain.id}）。风险判断只在这个网络上做，避免把别的链的 nonce 当成暴露证据。</p>
            <Alert>{notice.wallet ?? ""}</Alert>
            <details open={configOpen} onToggle={(event) => setConfigOpen(event.currentTarget.open)}>
              <summary>合约地址</summary>
              <div className="grid-2">
                <Field id="cfg-register" label="PQRegister">
                  <input id="cfg-register" value={draft.register} autoComplete="off" spellCheck={false} onChange={(event) => setDraft({ ...draft, register: event.target.value })} />
                </Field>
                <Field id="cfg-verify" label="PQVerify">
                  <input id="cfg-verify" value={draft.verify} autoComplete="off" spellCheck={false} onChange={(event) => setDraft({ ...draft, verify: event.target.value })} />
                </Field>
                <Field id="cfg-factory" label="SmartAccountFactory">
                  <input id="cfg-factory" value={draft.factory} autoComplete="off" spellCheck={false} onChange={(event) => setDraft({ ...draft, factory: event.target.value })} />
                </Field>
                <Field id="cfg-token" label="DemoERC20，可留空">
                  <input id="cfg-token" value={draft.token} autoComplete="off" spellCheck={false} onChange={(event) => setDraft({ ...draft, token: event.target.value })} />
                </Field>
              </div>
              <div className="actions">
                <button type="button" className="secondary" onClick={onSaveContracts}>保存地址</button>
              </div>
              <Alert>{notice.config ?? ""}</Alert>
            </details>
          </Section>

          <Section id="risk" index="02" title="风险探测">
            <p className="hint">读取 <span className="mono">eth_getTransactionCount(eoa)</span>。nonce 大于 0 时标记为 Quantum-Vulnerable，并继续开放迁移。</p>
            {view ? <p>当前 nonce：<strong className="mono">{view.eoaNonce.toString()}</strong></p> : <p className="hint">连接目标网络后显示。</p>}
            <Alert>{notice.risk ?? ""}</Alert>
          </Section>

          <Section id="keys" index="03" title="ML-DSA-65 密钥">
            <p className="hint">密钥对在浏览器本地生成，符合 FIPS 204。私钥写入 localStorage，不会发给服务器。导出文件等同于账户控制权。</p>
            {fingerprint ? (
              <>
                <p>公钥哈希，与合约 <span className="mono">pqPubKeyHash</span> 对照</p>
                <p className="mono">{fingerprint}</p>
                {view?.pubKeyHash ? (
                  <p className={view.pubKeyHash === fingerprint ? "ok" : "hint"}>
                    {view.pubKeyHash === fingerprint ? "和已部署账户一致。" : `链上绑定的是 ${view.pubKeyHash}。`}
                  </p>
                ) : null}
              </>
            ) : <p className="hint">还没有这把 EOA 的本地密钥。</p>}
            <Alert>{notice.key || loadedKey.error}</Alert>
            {replacing ? (
              <div className="alert" role="alert">
                <p>替换密钥后，已经部署的智能账户不会改绑公钥。旧账户的 execute 仍要求原来的公钥。</p>
                <div className="actions">
                  <button type="button" className="primary" onClick={() => void onGenerate()} disabled={busy !== null}>确认替换</button>
                  <button type="button" className="secondary" onClick={() => setReplacing(false)}>取消</button>
                </div>
              </div>
            ) : (
              <div className="actions">
                <button type="button" className="primary" disabled={!wallet || busy !== null} onClick={() => key ? setReplacing(true) : void onGenerate()}>
                  {busy === "key" ? "正在生成…" : key ? "生成新密钥" : "生成 ML-DSA-65 密钥"}
                </button>
                <button type="button" className="secondary" disabled={!wallet || busy !== null} onClick={() => fileRef.current?.click()}>导入密钥</button>
                {key ? (
                  <button type="button" className="secondary" onClick={() => downloadKey(wallet?.address ?? "account", key)}>导出密钥</button>
                ) : null}
                {key && wallet ? (
                  <button type="button" className="ghost" onClick={() => { clearKey(wallet.address); setKeyVersion((version) => version + 1) }}>从浏览器删除</button>
                ) : null}
              </div>
            )}
            {!wallet ? <p className="hint">先连接钱包。密钥按 EOA 分开保存。</p> : null}
            <input
              ref={fileRef}
              hidden
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void onImport(file)
              }}
            />
          </Section>

          <Section id="deploy" index="04" title="部署智能账户">
            <p className="hint">调用工厂 <span className="mono">createAccount</span>。工厂克隆最小代理并初始化，然后登记 EOA 和智能账户的双向映射。</p>
            {account ? <AddressLine chain={chain} label="注册表中的智能账户" value={account} /> : null}
            {!account && shownPredicted ? <AddressLine chain={chain} label="预计地址" value={shownPredicted} /> : null}
            <Alert>{notice.deploy ?? ""}</Alert>
            <div className="actions">
              <button type="button" className="primary" disabled={Boolean(deployHint) || busy !== null} onClick={() => void onDeploy()}>
                {busy === "deploy" ? "正在部署…" : "部署 SmartAccount"}
              </button>
            </div>
            {deployHint ? <p className="hint">{deployHint}</p> : null}
          </Section>

          <Section id="migrate" index="05" title="迁入资产">
            <p className="hint">从 EOA 把 {symbol} 和 ERC-20 转到智能账户。迁移交易本身仍由 EOA 签名并支付 gas。</p>
            <div className="grid-2">
              <Field id="native-amount" label={`迁入 ${symbol}`}>
                <input id="native-amount" inputMode="decimal" value={nativeAmount} onChange={(event) => setNativeAmount(event.target.value)} />
              </Field>
              <Field id="token-amount" label={`迁入 ${view?.tokenSymbol ?? "ERC-20"}`}>
                <input id="token-amount" inputMode="decimal" value={tokenAmount} onChange={(event) => setTokenAmount(event.target.value)} />
              </Field>
            </div>
            <Alert>{notice.migrate ?? ""}</Alert>
            <div className="actions">
              <button type="button" className="primary" disabled={!account || busy !== null} onClick={() => void onMigrateNative()}>迁入 {symbol}</button>
              <button type="button" className="secondary" disabled={!wallet || !contracts.token || busy !== null} onClick={() => void onFaucet()}>领取测试币</button>
              <button type="button" className="secondary" disabled={!account || !contracts.token || busy !== null} onClick={() => void onMigrateToken()}>迁入代币</button>
            </div>
            {!account ? <p className="hint">部署完成后再迁入。代币按钮还需要 DemoERC20 地址。</p> : null}
          </Section>

          <Section id="assets" index="06" title="统一查询">
            <p className="hint">先调用 <span className="mono">pq-register.getSmartAccount(eoa)</span>，再用返回的合约地址读余额。EOA 余额只作对照。</p>
            <div className="stats">
              <Stat label={`EOA ${symbol}`} value={view ? formatAmount(view.eoaNative) : "—"} />
              <Stat label={`智能账户 ${symbol}`} value={account && view ? formatAmount(view.accountNative) : "—"} />
              <Stat label={`EOA ${view?.tokenSymbol ?? "代币"}`} value={contracts.token && view ? formatAmount(view.eoaToken, view.tokenDecimals) : "—"} />
              <Stat label={`智能账户 ${view?.tokenSymbol ?? "代币"}`} value={account && contracts.token && view ? formatAmount(view.accountToken, view.tokenDecimals) : "—"} />
            </div>
            {!account ? <p className="hint">注册表里还没有这个 EOA 的智能账户。</p> : null}
            <Alert>{notice.assets ?? ""}</Alert>
            <div className="actions">
              <button type="button" className="secondary" disabled={!onChain || busy !== null} onClick={() => void reload().catch((error: unknown) => setNotice((current) => ({ ...current, assets: explainError(error) })))}>刷新持仓</button>
            </div>
          </Section>

          <Section id="execute" index="07" title="轨道 B 执行">
            <p className="hint">同一笔交易里先验证 ECDSA，再调用 pqverify 同步 STATICCALL，通过后才增加 nonce 并执行 calldata。</p>
            <ol className="order">
              <li>ECDSA 恢复出的地址必须是 eoaOwner</li>
              <li>pqverify 向节点预编译做 STATICCALL</li>
              <li>nonce 加一，然后执行目标调用</li>
            </ol>
            <p className="status" aria-live="polite">{live}</p>
            <form onSubmit={onExecute}>
              {formErrors.length > 0 ? (
                <div className="error-summary" role="alert" tabIndex={-1} ref={summaryRef}>
                  <h3>还不能执行</h3>
                  <ul>
                    {formErrors.map((error) => (
                      <li key={`${error.id}-${error.message}`}><a href={`#${error.id}`}>{error.message}</a></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <fieldset className="modes">
                <legend>执行内容</legend>
                <label><input type="radio" name="mode" value="bnb" checked={form.mode === "bnb"} onChange={() => setForm({ ...form, mode: "bnb" })} />转出 {symbol}</label>
                <label><input type="radio" name="mode" value="erc20" checked={form.mode === "erc20"} onChange={() => setForm({ ...form, mode: "erc20" })} />转出 ERC-20</label>
                <label><input type="radio" name="mode" value="custom" checked={form.mode === "custom"} onChange={() => setForm({ ...form, mode: "custom" })} />自定义 calldata</label>
              </fieldset>
              {form.mode === "custom" ? (
                <>
                  <Field id="custom-target" label="目标地址">
                    <input id="custom-target" value={form.customTarget} autoComplete="off" spellCheck={false} aria-invalid={hasError(formErrors, "custom-target")} onChange={(event) => setForm({ ...form, customTarget: event.target.value })} />
                  </Field>
                  <Field id="custom-value" label={`${symbol} 数量`}>
                    <input id="custom-value" inputMode="decimal" value={form.customValue} aria-invalid={hasError(formErrors, "custom-value")} onChange={(event) => setForm({ ...form, customValue: event.target.value })} />
                  </Field>
                  <Field id="custom-data" label="calldata">
                    <textarea id="custom-data" value={form.customData} spellCheck={false} aria-invalid={hasError(formErrors, "custom-data")} onChange={(event) => setForm({ ...form, customData: event.target.value })} />
                  </Field>
                </>
              ) : (
                <>
                  {form.mode === "erc20" ? (
                    <Field id="token" label="ERC-20 合约">
                      <input id="token" value={form.token} autoComplete="off" spellCheck={false} aria-invalid={hasError(formErrors, "token")} onChange={(event) => setForm({ ...form, token: event.target.value })} />
                    </Field>
                  ) : null}
                  <Field id="recipient" label="收款地址">
                    <input id="recipient" value={form.recipient} autoComplete="off" spellCheck={false} aria-invalid={hasError(formErrors, "recipient")} onChange={(event) => setForm({ ...form, recipient: event.target.value })} />
                  </Field>
                  <Field id="amount" label="数量">
                    <input id="amount" inputMode="decimal" value={form.amount} aria-invalid={hasError(formErrors, "amount")} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
                  </Field>
                </>
              )}
              <Field id="minutes" label="有效期（分钟）">
                <input id="minutes" inputMode="numeric" value={form.minutes} aria-invalid={hasError(formErrors, "minutes")} onChange={(event) => setForm({ ...form, minutes: event.target.value })} />
              </Field>
              <Alert>{notice.execute ?? ""}</Alert>
              <div className="actions">
                <button type="submit" className="primary" disabled={busy !== null}>{busy === "execute" ? "正在执行…" : "双签并执行"}</button>
              </div>
            </form>
            <p className="hint">ML-DSA-65 公钥约 1.95 KB，签名约 3.3 KB。预编译不存在时，这笔交易会回滚，页面不会改用别的执行路径。</p>
          </Section>

          {activity.length > 0 ? (
            <section className="card" aria-labelledby="activity-title">
              <h2 id="activity-title">最近交易</h2>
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
      </div>
    </>
  )
}

function makeClient(provider: EthereumProvider, address: Address, chain: Chain) {
  return createWalletClient({
    account: address,
    chain,
    transport: custom(provider as EIP1193Provider),
  }).extend(publicActions)
}

function requireClient(address: Address, chain: Chain) {
  const provider = injectedProvider()
  if (!provider) throw new Error("没有检测到浏览器钱包。")
  return makeClient(provider, address, chain)
}

function downloadKey(name: string, key: MlDsaKeypair) {
  const blob = new Blob([JSON.stringify({ algorithm: "ML-DSA-65", publicKey: key.publicKey, secretKey: key.secretKey }, null, 2)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `ml-dsa-65-${name.slice(2, 8)}.json`
  link.click()
  URL.revokeObjectURL(url)
}

function fieldLabel(field: keyof ContractConfig): string {
  if (field === "register") return "PQRegister"
  if (field === "verify") return "PQVerify"
  if (field === "factory") return "SmartAccountFactory"
  return "DemoERC20"
}

function hasError(errors: FieldError[], id: string): boolean {
  return errors.some((error) => error.id === id)
}

function Section({ id, index, title, children }: { id: string; index: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card" aria-labelledby={`${id}-title`}>
      <header className="card-head">
        <span className="index">{index}</span>
        <h2 id={`${id}-title`}>{title}</h2>
      </header>
      {children}
    </section>
  )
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

function AddressLine({ chain, label, value }: { chain: Chain; label: string; value: string }) {
  const href = explorerUrl(chain, "address", value)
  const [copied, setCopied] = useState(false)
  return (
    <p className="address-line">
      <span>{label}</span>
      <code title={value}>{shortAddress(value)}</code>
      {href ? <a href={href} target="_blank" rel="noreferrer">在浏览器打开</a> : null}
      <button
        type="button"
        className="ghost"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1200)
          })
        }}
      >
        {copied ? "已复制" : "复制"}
      </button>
    </p>
  )
}
