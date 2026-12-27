# BSC Testnet 混合后量子签名（ECDSA + ML-DSA-65）演示 —— 需求文档

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.6（现行流程见第 0 节） |
| 编写日期 | 2026-12-21 |
| 来源 | 《BSC Testnet 混合后量子签名（ECDSA + ML-DSA-65）演示完整方案》（下称“方案”）第 1–7 节；需求方补充的业务流程图与 v0.2 调整意见 |
| 目标网络 | BSC Testnet，Chain ID `97`（`0x61`） |
| 密码学标准 | ECDSA（secp256k1）+ ML-DSA-65（FIPS 204） |
| 账户形态 | 独立智能账户 + `PQRegister` 映射（v0.6 起；不再使用 EIP-7702） |
| 前端技术栈 | React + TypeScript，链交互使用 wagmi + viem（需求方指定；其余实现方式由前端团队决定） |

> **标注约定**：未加标注的需求直接来自方案原文或需求方意见；标 **【补充】** 的条目是方案没有写明、但实现时必须定下来的细节，属于本文档提出的建议，评审时请重点确认；标 **【待确认】** 的条目见第 13 节。

### 变更记录

| 版本 | 变更 |
| --- | --- |
| v0.1 | 根据方案 PDF 整理初版。 |
| v0.2 | 1. 链交互库确定为 wagmi + viem。2. 前端明确三大功能：**升级钱包（核心）**、发送抗量子交易、收款与最近 20 笔交易记录。3. 新增视觉与动效需求（第 7 节）。4. 新增业务流程图（5.1）。5. 根据 wagmi / viem 文档，把“MetaMask 无法为自定义合约签 7702 授权”从“不确定”升级为**阻塞项**，并给出可选方案（R-1、Q-1）。 |
| v0.3 | 1. 依据 MetaMask 开源代码（`MetaMask/core`）确认：网页无法让 MetaMask 把账户 7702 委托到指定合约（R-1）。2. 新增源码中发现的另外两条 MetaMask 限制：网页不能让 MetaMask 向钱包内账户发送带调用数据的交易；EIP-712 的 `verifyingContract` 不能是钱包内账户（R-9）。3. 据此调整 EIP-712 domain（SIGN-6、10.1）、`rotatePk` 授权方式（BIND-9）、交易发送方（Q-8）与 PoC 清单（12.1）。 |
| v0.4 | 1. R-1 补充 Rabby 源码证据与 OKX 待实测项。2. 新增替代方案“抗量子合约账户”（Q-1 方案 E，附录 C），适用于只用插件钱包、不导入私钥的场景。 |
| v0.5 | 1. 按需求方意见，本文只规定需求，不规定前端实现：第 6、7 节改为功能范围与“必须传达的信息 + 约束”，删除配色、动画库、页面形态、组件写法等实现细节（原 Q-10、Q-12、HIST-7、10.4 一并删除）。2. 新增模拟演示模式需求（8.12）与验收项 AC-16。 |
| v0.6 | 按需求方最新方案（2026-12-22）改流程：不再使用 EIP-7702，改为“部署独立智能账户 → 写入 `PQRegister` → 迁移资产 → 双签转账”。需求方确认模拟与真实模式统一走轨道 B（单笔 `execute`），窃贼伪造演示只放在模拟模式。新增第 0 节，与其冲突的旧条目以第 0 节为准。 |
| v0.7 | 2026-12-22，需求方决定不再做模拟数据：移除模拟模式、演示控制台和窃贼伪造演示，全部使用真实钱包与 BSC Testnet。改用重新部署的合约：公钥存于账户的 `pqPubKey`，`execute` 不再传公钥。 |
| v0.8 | 2026-12-26，需求方决定改为全部模拟，让评委无需钱包即可体验：移除真实钱包连接和所有 RPC 调用，钱包、余额和交易均为浏览器内的模拟数据。见 0.0。 |

---

## 0. 现行流程（v0.6）

本节描述页面现在的行为。**后文与本节冲突的内容，以本节为准。**

### 0.0 模拟演示（v0.8）

**本小节优先于 0.1–0.4。** 其余小节描述的是 v0.7 的真实链上流程，保留作合约说明。

- 点击 “Connect wallet” 或 “Check my wallet” 不打开钱包，直接生成一个示例钱包（2.5 tBNB、1000 PQD、已发送 12 笔交易）并进入 `/upgrade`。
- 升级、自动转账开关和双签转账都由 `src/services/simulatedChain.ts` 模拟，不访问 RPC，也不需要确认。授权后 PQD 立即转入智能账户。
- 仍然真实执行的部分：浏览器内生成 ML-DSA-65 密钥、对转账哈希签名并验签。ECDSA 签名只模拟等待，不产生签名。
- 示例钱包、余额和记录存于 `localStorage`，刷新后保留；浏览器禁用存储或存储已满时改存内存，刷新后重新开始；钱包数据读不出来时按未连接处理；账号菜单中的 “Disconnect wallet” 退出示例钱包并回到首页，再次连接会得到一个新的示例钱包。
- 页面右侧边缘有收起的浅灰色小箭头（“Demo setup”），展开后可切换示例钱包的状态：未连接、有过交易、从未交易、已升级、已升级但密钥不在浏览器中。选“未连接”会清除当前示例钱包并回到首页，其余选项会换一个新的示例钱包并进入 `/upgrade`。密钥缺失的钱包附带一份示例备份，点 “Restore from backup” 直接恢复，不用选文件。
- 不使用环境变量：Chain ID、区块浏览器和合约地址固定写在 `src/config/contracts.ts`。升级固定为 3 步，只转移 PQD；tBNB 全部留在 EOA 作 Gas，不执行 0.1 中的 tBNB 转移。
- 点 “Upgrade my account” 时自动下载密钥备份，升级后可重新下载。
- Send 预填示例收款地址和数额。
- 页面文案只写 “testnet”，不出现 “BSC”。
- 操作性文案与真实流程保持一致，不提示“模拟”；只有标识性文案标明 “simulated demo”：LOGO 旁的标签、首页按钮下的说明、页脚和页面描述。模拟的地址和交易哈希不链接到区块浏览器，只有真实部署的合约保留链接。

### 0.1 流程

```mermaid
flowchart TD
    A["连接钱包，校验 BSC Testnet（97）"] --> B["读取 EOA nonce，并查询 PQRegister.getSmartAccount(eoa)"]
    B --> C["浏览器本地生成 ML-DSA-65 密钥，并自动下载备份"]
    C --> D["钱包交易 1：SmartAccountFactory.createAccount<br/>部署账户并写入 PQRegister"]
    D --> E["钱包交易 2：授权 Sweeper，由 pq-keeper 把现有和以后收到的 PQD 转入智能账户"]
    E --> F["钱包交易 3：余额不少于 1 tBNB 时转入智能账户，保留 0.005 作 Gas"]
    F --> G["转账：先 ML-DSA-65 签名，再钱包 personal_sign"]
    G --> H["钱包交易：SmartAccount.execute，一笔内完成双签校验与转出"]
    H --> I["任一校验失败则整笔回滚，不降级为 ECDSA 单签"]
```

- 已有智能账户时跳过部署；没有余额的资产跳过迁移；中途失败可从链上现状继续。
- 不足 1 tBNB 时，tBNB 全部留在 EOA 作 Gas，不影响升级。
- 自动转 PQD：升级时对 `Sweeper` 授权一次（额度无上限），之后由后台服务 `pq-keeper` 调用 `sweep`。`Sweeper` 只会转入 `PQRegister` 登记的智能账户。右上角的账号菜单里可开启、关闭（授权改为 0）、手动 “Move now”；钱包连接后每 10 秒重读余额，与是否开启无关。tBNB 不包含在内。
- 页面只看授权额度，不知道 `pq-keeper` 是否在运行；没运行时 PQD 留在 EOA，可用 “Move now”。`pq-keeper` 发出的转账不是钱包自己的交易，不列入交易记录。
- 已升级的账户点 “Move the rest” 只转一次 PQD，不会开启自动转账。
- 开启自动转账前必须先下载密钥备份。点一次 “Upgrade my account” 就会生成密钥、下载备份，并依次发起后面的钱包交易，每笔仍需用户在钱包里确认。生成备份出错时不发起交易；网页无法得知浏览器是否拦截了下载，可点 “Download again” 重新下载。备份是未加密的 JSON，与 pq-web 格式相同，两边可互相恢复；公钥与账户不符时拒绝恢复。
- 两把钥匙签的是同一个哈希：`innerHash = keccak256(abi.encode(chainId, account, target, value, data, nonce, deadline))`，钱包对它做 `personal_sign`，ML-DSA-65 签 `personal_sign` 之后的摘要。
- 交易记录从链上读取：逐块查询钱包 nonce 的变化，定位钱包最近 30 笔交易，只列出与新账户有关的（创建账户、搬资产、双签转账，含失败的），最多显示 20 条。`localStorage` 只是缓存，之后只查新增的交易。需要 RPC 支持历史状态查询。他人转入的资产不列出。
- 交易历史是一张普通列表：类型、数额、对方地址、签名方式、时间、状态、交易哈希。不再展开详情（取代 HIST-4）。
- 浏览器里已有 pq-web 生成的密钥（同一来源的 `localStorage`）时直接沿用。
- 转账页只有一张卡片，顶部可切换 “Send”（默认）与 “Receive”。Send 的填写、签名和结果都在卡片中显示，不再另开结果面板。
- Send 只支持 PQD，不能发送 tBNB；升级时转入智能账户的 tBNB 无法从页面转出（取代 SIGN-1 的 tBNB 转账）。
- Receive 显示智能账户地址的二维码和完整地址，地址可复制。
- 卡片里的两把钥匙显示各自的签名状态与是否通过；哈希、nonce 和验签方收在 “Transfer details” 中。

### 0.2 合约（BSC Testnet）

| 合约 | 地址 |
| --- | --- |
| `PQVerify` | `0x801Bf600f74e2aAcD204a14c31D7Eb736008E3c7` |
| `PQRegister` | `0x7AD025d237E0219Cf783609f3B099C53DEb04776` |
| `SmartAccountFactory` | `0x4Aff64D2c1d91532dEDC23b532aB11E9252cfb9b` |
| `Sweeper` | `0x65c63De995900D978E24da6D55a9bc5eaFE9dA23` |
| `DemoERC20`（PQD） | `0x91585057ae8FDD07e640716964E59b89651dE2C1` |

### 0.3 已知限制（页面与讲解都不能隐瞒）

1. **ML-DSA-65 是否真的在链上校验，取决于用哪套合约**：2026-12-25 用 `eth_call` 直接调用 `PQVerify` 实测，0.2 所列的合约（经预编译 `0x71`）只放行正确的签名，篡改、换公钥、换哈希或长度不对的都会拒绝。此前的旧合约（`PQVerify` 为 `0x4eED0878aD3C18a6D05652fD55015739361208B6`）只是占位，全部放行。页面不再说明“模拟校验”，因此不能改回旧合约。浏览器在发送前仍会自行验签。
2. **交易 gas 上限为 16,777,216**：MetaMask 自行估算的上限会被网络拒绝，因此每笔交易都由页面估算、加 20% 并封顶后传给钱包。
3. **合约不支持更换 ML-DSA 公钥**：私钥只存在创建它的浏览器 `localStorage` 中，丢失后账户内资产无法转出。
4. **旧钱包不受保护**：留在或再次转入 EOA 的资产仍然只需 ECDSA 一把钥匙。

### 0.4 被取代的条目

| 旧条目 | 现状 |
| --- | --- |
| 8.4（BIND）、9.1：7702 委托、`initializeWithPk`、`rotatePk` | 由部署智能账户 + `PQRegister` 取代；没有密钥轮换 |
| 8.5（SIGN）、10.1、10.2：EIP-712 `HybridIntent` 与 `pqcMessage` | 由 0.1 的哈希取代 |
| 8.6–8.8（SUBMIT / ATTEST / EXEC）、9.2、9.3、第 11 节状态机 | 由单笔 `execute` 取代；状态只有 Pending / Executed / Reverted |
| 1.4 红线 1、2，R-1、R-9，附录 A 的“本期不实现” | 不再适用 |
| 2.2 第 5 条：不支持 ERC-20 | 现支持 PQD |
| 8.12（SIM）、模拟模式验收项 | 已取消，只保留真实模式 |
| FX-7、收款提醒 | 没有索引服务，收到的转账不会出现在记录里，余额刷新后更新 |

1.4 红线 3（不得误导资产已完全抗量子）与红线 4（禁止降级）继续有效。

---

## 1. 背景与目标

### 1.1 一句话说明

做一个跑在 BSC 测试网上、视觉和动效有冲击力的 Web 演示：用户先把自己的钱包**“升级”**为抗量子混合签名账户（EIP-7702 委托到 `Hybrid7702SmartAccount` 并写入 ML-DSA-65 公钥）；升级后，账户发出的交易**除了常规的 ECDSA 签名，还要再附一份 ML-DSA-65 签名**，两份都校验通过才执行；账户仍能正常收款，并能查看最近 20 笔交易记录。

### 1.2 为什么要做

- 现有以太坊类账户（EOA，即由一把私钥控制的普通钱包地址）使用 ECDSA 签名。只要账户发过一笔交易，它的公钥就公开在链上，未来足够强的量子计算机可以从公钥反推私钥。
- ML-DSA-65 是 NIST 标准化的后量子签名算法（FIPS 204）。目前 EVM、BSC 节点和 MetaMask 都不能原生校验它。
- 本演示要证明：在“链上不能直接验 ML-DSA”的现实约束下，依然可以搭出一条**可演示、可审计、安全边界清楚**的混合签名闭环，并为将来节点原生支持后的简化架构留好路径。

### 1.3 业务目标

| 编号 | 目标 | 来源 |
| --- | --- | --- |
| G-1 | 风险探测：连接 MetaMask、校验网络，根据 EOA 交易计数标记量子脆弱风险 | 方案 1.1-1 |
| G-2 | **升级钱包（核心流程）**：通过 EIP-7702 把 EOA 委托给 `Hybrid7702SmartAccount`，在同一笔交易里执行 `initializeWithPk` 写入 ML-DSA-65 公钥，并提供查询接口 | 方案 1.1-2、v0.2 意见 |
| G-3 | 发送抗量子交易：升级后发起一笔转账，先本地生成 ML-DSA 签名并把其哈希写入意图，再由钱包做 ECDSA 签名，走完“提交 → 链下验签 → 执行” | 方案 1.1-3 / 1.1-4、v0.2 意见 |
| G-4 | 收款与交易记录：升级后的账户能正常接收 tBNB，页面可查看最近 20 笔交易记录 | v0.2 意见 |
| G-5 | 视觉与动效：界面有科技感，关键步骤有动效，让观众看懂“升级”和“双签”发生了什么 | v0.2 意见 |

> 【待确认 Q-11】v0.2 意见中“升级后可以发送更新抗量子的交易”，本文档理解为“升级后发送一笔受 ECDSA + ML-DSA 双签保护的转账”。“可以接受和查看前 20 笔交易记录”理解为“账户能接收转账，并能查看最近 20 笔交易记录”。如理解有偏差请指出。

### 1.4 安全红线（必须在设计、实现、UI、文档中同时体现）

1. **交易不能“暂停等回调”**：一笔 EVM 交易是同步原子执行的，因此流程必须拆成 Request → Attest → Execute 三步，不能在一笔交易里等链下结果。
2. **验证器回执不能靠 ML-DSA 私钥自签**：否则“用被验证的东西证明它自己”形成循环依赖。回执的可信度来自独立的验证者（演示阶段为白名单 Attestor；后续可换 ZK 证明，此时公开陈述为 `Verify(pkHash, intentHash, sig) = true`）。
3. **绑定公钥 ≠ 资产已抗量子**：只要账户资产仍可通过 ECDSA 单签路径动用，经典签名风险依然存在。UI 与文档必须明确区分“身份双签绑定演示”和“资产完全抗量子迁移”。**动效再炫，也不能让用户误以为“升级后资产已经完全抗量子”。**
4. **禁止降级**：ML-DSA 验签失败、被拒或版本过期时必须 `revert`，不允许退化为“只有 ECDSA 也能执行”。

---

## 2. 范围

### 2.1 本期范围（In Scope）

1. Web 演示前端（React + TypeScript，链交互使用 wagmi + viem），包含三个功能区：升级钱包、发送抗量子交易、收款与交易记录；以及配套视觉与动效。
2. 两份合约：`Hybrid7702SmartAccount.sol`（委托实现合约）、`PQCVerifier.sol`（验签请求与回执状态机），部署到 BSC Testnet 并在区块浏览器完成源码验证。
3. 链下验证器服务（Attestor）：监听验签请求事件、拉取原文、执行 ML-DSA-65 验签并回写结果。
4. DA / 索引层：存放体积较大的 ML-DSA 公钥与签名原文，供验证器和前端拉取（具体载体见 Q-3）；交易记录的数据来源（见 Q-9）。
5. 轨道 A（现状）完整闭环：升级 → 双签 → 提交 → 验证回写 → 执行 / 撤回，以及密钥轮换 `rotatePk`。
6. 演示文档与 UI 风险提示（含信任假设说明）。

### 2.2 不在本期范围（Out of Scope）

1. 轨道 B（远期）的实现：`executeHybrid()` 单笔原子验签依赖 BSC 节点原生 PQ 预编译，目前不存在，本期仅在文档中描述演进架构（见附录 A）。
2. ZK 证明回调、多方门限签名、TEE Attestation 等生产级回执方案（本期只用单个白名单 Attestor，并在 UI 中标注其信任假设）。
3. 主网部署、真实资产迁移、生产级私钥托管。
4. 大签名对高频链影响的压测与协议层改造（方案第 6 节为评估与设计取舍，本期只作为文档内容交付）。
5. 除 tBNB 以外的资产（ERC-20 / NFT）的发送与收款展示。
6. 交易记录的分页、筛选、导出（只展示最近 20 笔）。

---

## 3. 术语表

| 术语 | 一句话解释 |
| --- | --- |
| EOA | 由一把 ECDSA 私钥控制的普通钱包地址，例如 MetaMask 中的账户。 |
| 升级钱包 | 本文档对“EIP-7702 委托到 `Hybrid7702SmartAccount` + `initializeWithPk` 写入 ML-DSA 公钥”这一组操作的产品叫法；地址不变，账户获得合约能力。 |
| nonce（账户） | EOA 已发出的交易数量，通过 `eth_getTransactionCount(eoa, "latest")` 读取；大于 0 说明公钥已在链上暴露。 |
| nonce（意图） | 本系统内每个意图的一次性序号，用于防重放；与账户交易 nonce 是两回事。 |
| ML-DSA-65 | FIPS 204 定义的格基后量子签名算法；公钥 1952 字节、签名 3309 字节、私钥 4032 字节。 |
| EIP-7702 | 允许 EOA 通过一笔 Type 4（`0x04`）交易把自己的代码“指向”某个合约实现，之后对该 EOA 的调用会执行这份合约代码；委托后 EOA 的 code 为 `0xef0100` + 实现合约地址。 |
| 7702 授权（Authorization） | EOA 私钥对“委托到哪个合约”所做的签名，放在 Type 4 交易的 `authorizationList` 中。 |
| 本地账户（Local Account） | viem 中由页面直接持有私钥的账户，区别于 MetaMask 这类“JSON-RPC 账户”（私钥在钱包里，页面只能请求它签名）。 |
| ERC-7201 | 一种命名空间存储布局规范，用固定算法计算存储槽起点，避免委托合约之间的存储冲突。 |
| EIP-712 | 结构化数据签名标准，钱包会把字段逐项展示给用户确认，并通过 domain（含 `chainId`、`verifyingContract`）防止跨链、跨合约重放。 |
| 意图（Intent） | 用户想执行的一次链上操作（调用哪个合约、带多少 BNB、调用数据等）的结构化描述，结构名为 `HybridIntent`。 |
| `pqcSig` / `pqcSigHash` | 对意图做的 ML-DSA-65 签名，及其 `keccak256` 哈希。链上只存哈希，原文放 DA。 |
| DA（Data Availability） | 存放大体积原文（公钥、签名）的数据可用层，可以是事件日志、链下存储或专用 DA 服务。 |
| Attestor / 验证器 | 链下服务，负责执行 ML-DSA-65 验签并把结果写回 `PQCVerifier`。 |
| CEI | Checks-Effects-Interactions：先校验、再改状态、最后做外部调用，用于防重入攻击。 |
| 预编译（Precompile） | 节点内置的固定地址“系统合约”，能以较低 Gas 执行特定密码学运算；BSC 目前没有 ML-DSA 预编译。 |

---

## 4. 角色

| 角色 | 说明 |
| --- | --- |
| 演示用户 | 持有测试 EOA，在 Web 页面完成风险探测、升级钱包、发送抗量子交易、查看记录。 |
| 观众 | 观看演示的人，需要通过界面和动效看懂每一步发生了什么。 |
| Attestor（验证器运营方） | 运行链下验证器，持有白名单回执账户私钥（ECDSA），仅用于调用 `attestIntent`。 |
| 部署者 | 部署合约、配置 Attestor 白名单、完成源码验证。 |
| 任意第三方 | 可向账户转账、调用 `cancelExpiredIntent` 等无权限函数，也可能是攻击者（抢跑、重放、重入）。 |

---

## 5. 端到端流程

### 5.1 业务流程图

依据需求方提供的流程图整理：

```mermaid
flowchart TD
    A["用户访问 Web Demo<br/>MetaMask 连接 BSC Testnet（Chain ID 97）"] --> B["查询 eth_getTransactionCount(EOA)"]
    B --> C{"nonce > 0 ?"}
    C -- "是：已暴露 ECDSA 公钥线索" --> D["标记 Exposed key"]
    C -- "否：仅提示未来首笔交易风险" --> E["提示提前绑定 PQC 身份"]
    D --> F["前端本地生成 ML-DSA-65 密钥对 pk, sk"]
    E --> F
    F --> G["签发 EIP-7702 Type 4 授权<br/>委托 EOA → Hybrid7702SmartAccount"]
    G --> H["原子初始化 initializeWithPk(pk, verifier)<br/>ERC-7201 存储 + pkHash / 版本 + Event / DA 留存"]
    H --> I["对外查询接口<br/>getPkInfo / getMlDsaPubKeyHash / getMlDsaPubKey"]
    I --> J["构造意图参数<br/>target, value, data, nonce, deadline, pkVersion"]
    J --> K["本地 ML-DSA-65 签名生成 pqcSig<br/>计算 pqcSigHash 与 daUri"]
    K --> L["MetaMask 签 EIP-712 ECDSA（含 pqcSigHash）"]
    L --> M["阶段 1 Request：submitIntent()<br/>校验 ECDSA / nonce / deadline / pkVersion<br/>写入 PendingIntent 并锁 nonce"]
    M --> N["PQCVerifier.requestVerification()<br/>状态 → Pending，发出 PqcVerifyRequested"]
    N --> O["链下验证器读取事件与 DA 原文<br/>校验 pkHash / pqcSigHash 与 ML-DSA-65 验签"]
    O --> P{"验签是否通过？"}
    P -- "否" --> Q["attestIntent(intentId, false)<br/>状态 → Rejected，禁止降级放行"]
    P -- "是" --> R["attestIntent(intentId, true)<br/>状态 → Verified（可接 ZK / 多签 / TEE 回执）"]
    R --> S{"执行前复核<br/>deadline 未过期 且 pkVersion 一致？"}
    S -- "否" --> T["拒绝执行 / 失效拦截<br/>支持 cancelExpiredIntent 撤回"]
    S -- "是" --> U["阶段 3 Execute：executeVerifiedIntent()<br/>消费 Verified 凭证，执行目标调用，状态 → Executed"]
    U --> V["安全边界说明<br/>仅身份绑定 ≠ 资金抗量子迁移；链下回执有信任假设"]
```

### 5.2 时序图

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant FE as Web 前端
    participant MM as MetaMask
    participant ACC as EOA（委托至 Hybrid7702SmartAccount）
    participant V as PQCVerifier
    participant DA as DA / 索引层
    participant AT as 链下验证器

    Note over U,FE: 升级钱包：探测、委托与公钥绑定
    FE->>MM: 连接钱包并切换到 Chain ID 97
    FE->>FE: eth_getTransactionCount → 风险标记
    FE->>FE: 浏览器本地生成 ML-DSA-65 (pk, sk)
    FE->>DA: 留存 pk 原文
    U->>ACC: Type 4 交易：7702 授权 + initializeWithPk(pk, verifier)（签名方式见 Q-1）

    Note over U,FE: 发送抗量子交易：双签与 Request
    FE->>FE: 构造意图，计算 pqcSig、pqcSigHash
    FE->>DA: 留存 pqcSig 原文，确认可拉取
    FE->>MM: EIP-712 签名（含 pqcSigHash）
    MM-->>FE: ecdsaSig
    FE->>ACC: submitIntent(...)
    ACC->>V: requestVerification(...)
    V-->>AT: 事件 PqcVerifyRequested

    Note over AT,V: Attest
    AT->>DA: 拉取 pk、pqcSig、意图原文
    AT->>AT: 核对哈希 + ML-DSA-65 验签
    AT->>V: attestIntent(intentId, passed)

    Note over U,ACC: Execute / Cancel
    FE->>ACC: executeVerifiedIntent(intentId)
    ACC->>ACC: 复核状态 / 期限 / 版本 → 置 Executed → 外部调用
```

---

## 6. 前端功能范围

前端包含三个功能区，**升级钱包是核心流程**。页面如何组织、如何导航由前端团队决定，本文只规定功能与进入条件。

| 功能区 | 优先级 | 进入条件 | 需要覆盖的内容 |
| --- | --- | --- | --- |
| ① 升级钱包（核心） | P0 | 连接钱包且网络正确 | 连接 → 风险探测 → 生成 ML-DSA 密钥 → 签授权并升级 → 升级完成 |
| ② 发送抗量子交易 | P0 | 已升级（委托到本合约且已初始化） | 填写转账 → 双签 → 提交 → 等待链下验签 → 执行或撤回，全程可见当前状态 |
| ③ 收款与交易记录 | P0 | 已连接钱包 | 收款地址、余额、最近 20 笔交易记录及详情 |

- 任何页面都能看到：钱包连接状态、网络状态、账户是否已升级。
- 未升级时进入 ②，需引导用户先完成升级，不能出现空白页。

---

## 7. 体验与动效要求（UI-FX）

**目标**：观众不懂密码学，也能看懂“钱包为什么有风险”“升级做了什么”“这笔交易被两种签名保护”“验签失败会被拦截”。需求方要求界面炫酷、有丰富的交互动效；**视觉风格、动效形式与实现方式由设计与前端团队决定**，本节只规定必须传达的信息和必须遵守的约束。

### 7.1 必须传达的信息

| 编号 | 优先级 | 场景 | 用户必须能看懂的内容 |
| --- | --- | --- | --- |
| FX-1 | P0 | 两类签名 | ECDSA（经典签名）与 ML-DSA-65（抗量子签名）在全站有一致、可区分的视觉标识，并同时配有文字说明，不只靠颜色区分。 |
| FX-2 | P0 | 风险探测 | 检测进行中、检测结果（已暴露 / 未暴露）及其含义。 |
| FX-3 | P0 | 生成密钥 | 抗量子密钥是在本地生成的，以及公钥的规模（1952 字节）。 |
| FX-4 | P0 | 升级钱包 | 升级的每个阶段（授权、交易广播、区块确认、链上校验）以及“账户已获得抗量子身份”这一结果；完成后可看到账户代码（`0xef0100…`）与 `pkVersion`。 |
| FX-5 | P0 | 双签构造 | ML-DSA 签名先生成，其摘要 `pqcSigHash` 被放进 ECDSA 签名的内容中，两者绑定成一笔意图。 |
| FX-6 | P0 | 意图状态 | 意图当前处于提交、验签中、通过、未通过、已执行、已撤回中的哪一步；验签未通过时明确显示“已拦截，不会降级为仅 ECDSA 执行”。 |
| FX-7 | P1 | 收款与记录 | 新到账、新记录、状态变化发生时，用户能注意到。 |

### 7.2 约束

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| FX-20 | P0 | 动效不得拖慢或掩盖真实结果：结果到达后信息立即可读。 | 关闭动效后，流程与信息完全一致。 |
| FX-21 | P0 | 不做假进度：进度只能由真实事件（或模拟模式下的模拟事件）推进。 | 请求失败或用户拒签时，进度停在失败步骤并显示原因，不会显示“成功”。 |
| FX-22 | P0 | 尊重系统“减少动态效果”设置。 | 开启该设置后，大幅动画被关闭或弱化，功能不受影响。 |
| FX-23 | P0 | 无闪烁类刺激（每秒闪烁不超过 3 次）。 | 人工检查。 |
| FX-24 | P1 | 主流程动效流畅，无明显卡顿；内容加载时页面不跳动。 | 在常见桌面与手机浏览器中走查主流程。 |

---

## 8. 功能需求

优先级：**P0** = 演示闭环必需；**P1** = 验收清单要求的异常路径与体验；**P2** = 可选增强。

### 8.1 钱包连接与网络（FE-NET）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| FE-NET-1 | P0 | 连接 MetaMask 并读取当前账户地址。 | 未安装 MetaMask 时给出可读提示和安装指引；用户拒绝连接时页面不报错，可重试。 |
| FE-NET-2 | P0 | 校验当前网络为 BSC Testnet（Chain ID 97），否则引导切换；钱包未添加该网络时引导添加。 | 在其他网络下所有链上操作按钮不可用，并显示“请切换到 BSC Testnet”。 |
| FE-NET-3 | P0 | 监听账户切换、网络切换事件，状态随之刷新。 | 切换账户后风险标记、升级状态、意图与交易记录全部按新账户重新加载，不残留旧账户数据。 |

### 8.2 量子风险探测（FE-RISK）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| FE-RISK-1 | P0 | 调用 `eth_getTransactionCount(eoa, "latest")` 获取账户 nonce。 | 加载中、失败（含重试入口）两种状态均有界面反馈。 |
| FE-RISK-2 | P0 | `nonce > 0`：标记 **Exposed key**，说明“公钥已在链上暴露”。 | 标记同时使用文字和图标，不只靠颜色区分。 |
| FE-RISK-3 | P0 | `nonce == 0`：提示“当前公钥未通过交易暴露，但未来首笔交易会暴露公钥，建议提前绑定 PQC 身份”。 | 文案与 FE-RISK-2 明显区分。 |

### 8.3 ML-DSA 密钥管理（FE-KEY）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| FE-KEY-1 | P0 | 在浏览器本地生成 ML-DSA-65 密钥对。 | 生成的 `pk` 长度为 1952 字节。 |
| FE-KEY-2 | P0 | 私钥 `sk` **只留在浏览器内存**或演示级加密存储中，**严禁上传后端**。 | 抓包检查所有网络请求中不出现 `sk`；代码评审确认无上传路径。 |
| FE-KEY-3 | P1 | 【待确认 Q-4】私钥持久化方式：仅内存（刷新即丢失）或演示级加密存储。 | 若仅内存，刷新后提示“本地 ML-DSA 私钥已丢失，需执行 `rotatePk` 重新绑定”。 |
| FE-KEY-4 | P1 | 支持密钥轮换：生成新密钥对并调用 `rotatePk`。 | 轮换成功后页面显示 `pkVersion` 加 1，旧版本意图被标记为“已失效”。 |

### 8.4 升级钱包：EIP-7702 委托与公钥绑定（BIND，核心流程）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| BIND-0 | P0 | 【阻塞，待确认 Q-1】确定 7702 授权的签名方式。MetaMask 源码已确认：网页无法让 MetaMask 把账户委托到 `Hybrid7702SmartAccount`（详见 R-1），授权必须由页面持有的测试私钥（viem 本地账户）签发。 | 方案确定并完成 PoC（见 12.1）后再进入开发。 |
| BIND-1 | P0 | 升级前预检：读取 `eth_getCode(eoa)` 判断当前状态——未委托 / 已委托到本合约 / 已委托到其他合约。 | 已委托到本合约且已初始化时直接显示“已升级”；委托到其他合约时提示“升级会覆盖现有委托”，需用户确认。 |
| BIND-2 | P0 | 签发 EIP-7702 Type 4 授权，把 EOA 委托给已部署的 `Hybrid7702SmartAccount`。 | 委托后 `eth_getCode(eoa)` 返回 `0xef0100` + 实现合约地址。 |
| BIND-3 | P0 | 在**同一笔** Type 4 交易中调用 `initializeWithPk(pk, verifier)`，原子写入 ERC-7201 命名空间存储：`pkVersion = 1`、`mlDsaPubKeyHash`、`mlDsaPubKey` 及 DA 引用。 | 委托与初始化在同一交易哈希内完成；交易回执中有初始化事件。 |
| BIND-4 | P0 | 【补充】`initializeWithPk` 只能调用一次，且只能由账户自身调用（`msg.sender == address(this)`）。 | 第三方调用、重复调用均 `revert`。目的：防止委托生效后被他人抢先写入自己的公钥。 |
| BIND-5 | P0 | 升级完成校验：交易确认后读取 `eth_getCode` 与 `getPkInfo()`，与本地 `pk` 的哈希比对一致才显示“升级成功”。 | `keccak256(getMlDsaPubKey()) == getMlDsaPubKeyHash()`，且等于本地 `pk` 的哈希。 |
| BIND-6 | P0 | 对外提供查询接口：`getPkInfo()`、`getMlDsaPubKeyHash()`、`getMlDsaPubKey()`；升级完成页展示实现合约地址、`pkVersion`、公钥哈希、升级交易哈希（可跳转区块浏览器）。 | 页面展示值与链上查询结果一致。 |
| BIND-7 | P0 | 升级过程中的失败处理：用户拒签、余额不足、交易失败、交易长时间未确认，都要停在对应步骤并给出可读原因与重试入口。 | 逐项模拟，均不出现白屏或错误的“成功”状态。 |
| BIND-8 | P0 | 升级按钮在签名与交易进行中禁用，防止重复提交。 | 快速连点只产生一笔交易。 |
| BIND-9 | P1 | 【补充】`rotatePk(newPk)` 执行后 `pkVersion` 加 1 并更新公钥与哈希。授权方式二选一：账户自身调用（`msg.sender == address(this)`，需页面持有测试私钥发送）；或账户的 EIP-712 签名授权、任何人代发（MetaMask 不能向自身账户发带数据的交易，见 R-9）。 | 无有效授权的调用 `revert`；轮换后旧 `pkVersion` 的意图无法执行（见 EXEC-3）。 |

### 8.5 发送抗量子交易：双签构造（SIGN）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| SIGN-1 | P0 | 转账表单：收款地址、tBNB 数额、有效期（默认值待定）。本期演示业务为 **tBNB 转账**（`target` = 收款地址，`data` 为空）。 | 地址格式、数额（大于 0 且不超过余额）在提交前校验并给出错误文案。 |
| SIGN-2 | P0 | 构造结构化意图 `HybridIntent`，字段：【补充】`account`、`target`、`value`、`dataHash`、`nonce`、`deadline`、`pkVersion`、`pqcSigHash`（字段定义见 10.1）。 | 字段齐全，类型与合约一致。 |
| SIGN-3 | P0 | 【补充】ML-DSA 签名的消息定义为“不含 `pqcSigHash` 的意图摘要”`pqcMessage`（定义见 10.2），以避免“签名内容包含签名自身哈希”的循环。 | 前端、合约事件、验证器三处能独立算出相同的 `pqcMessage`。 |
| SIGN-4 | P0 | 本地计算 `pqcSig = ML-DSA-65.Sign(sk, pqcMessage)` 与 `pqcSigHash = keccak256(pqcSig)`。 | `pqcSig` 长度为 3309 字节。 |
| SIGN-5 | P0 | 在提交上链**之前**，确保 `pqcSig` 原文已经可以从 DA / 索引层拉取（得到 `daUri`），避免验证器“抓空”。 | DA 不可用时前端阻止提交并提示原因。 |
| SIGN-6 | P0 | 由钱包对意图做 EIP-712 签名获得 `ecdsaSig`，消息中包含 `pqcSigHash`。【补充】domain 绑定 `chainId = 97`，但 `verifyingContract` **不能**按方案原文设为 EOA 地址：MetaMask 会拒绝 `verifyingContract` 为钱包内账户的签名请求（见 R-9）。改为实现合约 `Hybrid7702SmartAccount` 的地址，并在 `HybridIntent` 中增加 `account` 字段绑定 EOA（见 10.1）。 | MetaMask 弹窗中能看到 `account`、`pqcSigHash` 等字段；用户拒签时流程中止且可重新发起。 |

### 8.6 发送抗量子交易：提交意图（SUBMIT，阶段 1）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| SUBMIT-1 | P0 | `submitIntent(...)` 依次校验：未过期（`block.timestamp <= deadline`）、`pkVersion` 与当前一致、意图 `nonce` 未使用、ECDSA 恢复地址等于账户地址。 | 任一校验失败 `revert`，并返回可区分的错误（custom error）。 |
| SUBMIT-2 | P0 | 校验通过后锁定 `nonce`、写入 `PendingIntent`，并调用 `PQCVerifier.requestVerification(...)` 抛出 `PqcVerifyRequested` 事件。 | 同一 `nonce` 二次提交 `revert`；事件中包含验证器所需的全部引用（见 9.3）。 |
| SUBMIT-3 | P0 | 【补充】`submitIntent` 携带调用数据 `data` 原文，合约校验 `keccak256(data) == dataHash` 后存入 `PendingIntent`，供执行阶段使用。 | 原因：方案中 `executeVerifiedIntent(intentId)` 只传 `intentId`，执行时需要从存储中取得 `data`。 |
| SUBMIT-4 | P0 | 【补充】`intentId` 取 `HybridIntent` 的 EIP-712 摘要。 | 前端、合约、验证器计算结果一致。 |
| SUBMIT-5 | P0 | 提交后展示意图信息与状态进展（FX-6）：`intentId`、交易哈希（可跳转区块浏览器）、当前状态。 | 提交按钮在请求进行中禁用，防止重复提交；交易失败时展示可读错误。 |
| SUBMIT-6 | P1 | 【待确认 Q-13】验签通过后，`executeVerifiedIntent` 由用户手动点击执行，还是页面检测到 `Verified` 后自动发起（仍需钱包确认）。 | 建议默认：手动点击，便于演示讲解每一步。 |

### 8.7 链下验证器（ATTEST，阶段 2）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| ATTEST-1 | P0 | 监听 `PqcVerifyRequested` 事件。 | 服务重启后能从上次处理的区块继续，不漏处理、不重复回写。 |
| ATTEST-2 | P0 | 从 DA 拉取 `pk`、`pqcSig` 与意图原文，核对 `keccak256(pk) == pkHash`、`keccak256(pqcSig) == pqcSigHash`。 | 哈希不一致时回写 `Rejected`。 |
| ATTEST-3 | P0 | 执行 ML-DSA-65 验签，调用 `PQCVerifier.attestIntent(intentId, passed)` 回写 `Verified` 或 `Rejected`。 | 正确签名 → `Verified`；篡改签名或用错公钥 → `Rejected`。 |
| ATTEST-4 | P0 | 回执账户为白名单 ECDSA 账户，**不得**使用 ML-DSA 私钥自签背书。 | 合约中只有白名单地址能调用 `attestIntent`。 |
| ATTEST-5 | P1 | DA 缺失告警：拉不到原文时记录告警并对外可见（日志 + 前端意图状态提示）。 | 人为删除 DA 原文后，前端显示“验签数据缺失”，意图保持 `Pending` 直至过期撤回。 |
| ATTEST-6 | P1 | 【待确认 Q-6】DA 拉取失败的重试策略（次数、间隔、截止条件）。 | — |

### 8.8 执行与撤回（EXEC，阶段 3）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| EXEC-1 | P0 | `executeVerifiedIntent(intentId)` 复核：`state == Pending`、`block.timestamp <= deadline`、`rec.pkVersion == s.pkVersion`、`verifier.getStatus(intentId) == Verified`。 | 任一条件不满足 `revert`。 |
| EXEC-2 | P0 | 严格遵循 CEI：先置 `state = Executed`，再调用 `target`（带 `value` 和 `data`），最后触发 `IntentExecuted`。 | 重入测试合约尝试在回调中再次执行同一意图，结果 `revert`。 |
| EXEC-3 | P0 | 验签失败（`Rejected`）、未验签、版本已轮换、委托已撤销时一律 `revert`，**禁止降级为仅 ECDSA 执行**。 | 对应异常路径测试全部通过。 |
| EXEC-4 | P1 | `cancelExpiredIntent(intentId)`：仅当 `block.timestamp > deadline` 且状态为 `Pending` 时可撤回，状态置为 `Cancelled`。 | 未过期调用 `revert`；撤回后无法执行。 |
| EXEC-5 | P1 | 【补充】目标调用失败时整笔交易 `revert`（状态回滚为 `Pending`），并把失败原因透出给前端。 | 前端展示“目标调用失败”及原始 revert 信息。 |

### 8.9 收款（RECV）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| RECV-1 | P0 | 【补充】`Hybrid7702SmartAccount` 必须实现 `receive() external payable`。原因：EOA 委托后，别人向这个地址转 tBNB 时会执行合约代码，合约没有 `receive` 会导致转账失败，钱包“升级后收不了款”。 | 升级后从另一个账户向其转 tBNB 成功，余额增加。 |
| RECV-2 | P0 | 【补充】`receive()` 触发 `Received(from, amount)` 事件，供交易记录展示收款。 | 收款交易的回执中有该事件。 |
| RECV-3 | P0 | 页面展示当前账户收款地址与 tBNB 余额，支持一键复制地址。 | 复制后有成功反馈；余额在收到转账后自动刷新。 |

### 8.10 交易记录（HIST）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| HIST-1 | P0 | 展示当前账户**最近 20 笔**交易记录，按时间倒序。 | 记录超过 20 笔时只显示最新 20 笔；不足 20 笔时显示全部。 |
| HIST-2 | P0 | 【待确认 Q-9】记录范围。建议默认：本系统相关记录——升级（委托 + 初始化）、抗量子交易（意图）、收款、密钥轮换；不含账户升级前的普通转账。 | — |
| HIST-3 | P0 | 每条记录展示：类型（升级 / 发送 / 收款 / 轮换）、方向、对方地址（缩写，可复制）、tBNB 数额、时间、交易哈希（跳转区块浏览器）；抗量子交易额外展示意图状态（`Pending` / `Verified` / `Rejected` / `Executed` / `Cancelled`）与签名方式标识（ECDSA + ML-DSA）。 | 字段与链上数据一致。 |
| HIST-4 | P1 | 点击抗量子交易记录可展开详情：`intentId`、`pkVersion`、`pqcSigHash`、各阶段交易哈希（提交、回执、执行）、状态时间线。 | 详情中的哈希可跳转区块浏览器。 |
| HIST-5 | P0 | 加载中、空列表（“暂无交易记录”）、加载失败（可读错误 + 重试）三种状态。 | 逐一模拟验证。 |
| HIST-6 | P1 | 新记录和状态变化自动刷新，不需要手动刷新页面。 | 收到转账或意图状态变化后，列表在刷新周期内更新。 |

### 8.11 风险提示与信任假设展示（UI-RISK）

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| UI-RISK-1 | — | 【已取消】需求方 2026-12-22 决定：升级成功页不再显示保护范围说明。2026-12-23 起，升级完成后 EOA 一侧不再显示风险标记，改为说明它只负责付 Gas；升级前和仍有资产未迁移时照常显示。2026-12-25 起，页面不再显示预编译为占位合约的说明，见 0.3 第 1 条。 | — |
| UI-RISK-2 | P0 | 在验签结果处标注当前信任假设：“ML-DSA 验签由链下白名单验证器完成，结果的可信度取决于该验证器”。 | 意图详情中可见。 |
| UI-RISK-3 | P2 | 若后续采用“zkVM 跑 ML-DSA-65 + BN254 Groth16 包装上链”，必须标注“外层证明曲线仍为非抗量子”。 | 仅在启用 ZK 方案时适用。 |

### 8.12 模拟演示模式（SIM）

背景：钱包接入方案（Q-1）尚未确定，需求方要求先把前端效果做出来，并能完整模拟整个流程。

| 编号 | 优先级 | 需求 | 验收标准 |
| --- | --- | --- | --- |
| SIM-1 | P0 | 提供模拟模式：钱包连接、签名、链上读写、链下验签全部模拟完成，不发出真实交易，不需要安装钱包插件或持有测试币。 | 在未安装钱包插件的浏览器中，可走完 AC-3、AC-4、AC-11、AC-12 的流程。 |
| SIM-2 | P0 | 模拟模式全程有明显标识；模拟生成的哈希不得呈现为可在区块浏览器查询的真实交易。 | 任意页面都能看到“模拟模式”标识。 |
| SIM-3 | P0 | 模拟数据的格式与长度与真实一致：地址 20 字节、哈希 32 字节、ML-DSA-65 公钥 1952 字节、签名 3309 字节；纯转账的 `dataHash` 为空数据的 keccak256 值。 | 抽查界面展示的数据长度。 |
| SIM-4 | P0 | 需要钱包确认的步骤（连接、切换网络、升级授权、意图签名、执行、撤回）都有确认环节，展示待签内容，用户可以确认或拒绝。 | 每个步骤都能分别走通“确认”和“拒绝”两条路径。 |
| SIM-5 | P0 | 演示者可以主动触发下表中的情况，用于演示异常路径。 | 逐项触发，界面表现符合“预期表现”列。 |
| SIM-6 | P1 | 钱包接入方案确定、切换到真实链路后，用户看到的流程与模拟模式一致；仅方案差异带来的步骤变化除外（见附录 C、Q-1）。 | 方案确定后对照模拟模式走查。 |
| SIM-7 | P1 | 正式演示时可以隐藏演示者控制入口。 | 隐藏后界面上不出现演示者控制。 |

**SIM-5 需支持触发的情况**

| 情况 | 预期表现 | 对应需求 |
| --- | --- | --- |
| 切换钱包样本：交易次数 0 / 交易次数大于 0 | 风险检测分别显示“未暴露”与 Exposed key | FE-RISK-2、FE-RISK-3 |
| 钱包处于错误网络 | 提示切换网络，所有链上操作不可用 | FE-NET-2 |
| 指定下一次验签结果为“通过” | 意图变为 `Verified`，可以执行 | ATTEST-3、EXEC-1 |
| 指定下一次验签结果为“未通过” | 意图变为 `Rejected`，显示已拦截，无执行入口 | ATTEST-3、EXEC-3 |
| 指定下一次验签结果为“数据缺失” | 显示验签数据缺失，意图保持待验签 | ATTEST-5 |
| 下一次链上请求失败 | 当前步骤停在失败处并给出原因与重试入口；升级在交易已广播后失败时，重试为重新查询，不重复发送交易 | BIND-7、HIST-5 |
| 让进行中的意图过期 | 不能再执行，出现撤回入口；撤回后为 `Cancelled` | EXEC-4 |
| 模拟收到一笔转账 | 余额增加，出现到账提示与收款记录 | RECV-2、RECV-3 |
| 生成超过 20 条历史记录 | 只显示最近 20 条，按时间倒序 | HIST-1 |
| 重置演示 | 回到未连接的初始状态 | — |

---

## 9. 合约需求

### 9.1 `Hybrid7702SmartAccount.sol`

**职责**：7702 委托实现、ML-DSA 公钥与版本管理、两阶段意图提交与执行、收款。

| 类别 | 内容 |
| --- | --- |
| 存储 | ERC-7201 命名空间：`pkVersion`、`mlDsaPubKeyHash`、`mlDsaPubKey`、`verifier`、公钥 DA 引用、`usedNonces`、`intents[intentId]`（含 `state`、`pkVersion`、`target`、`value`、`data`、`deadline`） |
| 写函数 | `initializeWithPk(pk, verifier)`、`rotatePk(newPk)`、`submitIntent(...)`、`executeVerifiedIntent(intentId)`、`cancelExpiredIntent(intentId)`、【补充】`receive()` |
| 读函数 | `getPkInfo()`、`getMlDsaPubKeyHash()`、`getMlDsaPubKey()`、【补充】`getIntent(intentId)` |
| 事件 | 公钥初始化 / 轮换事件、`IntentExecuted`，【补充】`IntentSubmitted`、`IntentCancelled`、`Received` |
| 关键约束 | EIP-712 domain 绑定 `chainId` 与 `verifyingContract`；`pkVersion` 防轮换后重放；CEI；初始化与轮换仅限账户自身调用 |

### 9.2 `PQCVerifier.sol`

**职责**：接收验签请求、维护回执状态、只允许白名单验证器回写。

| 类别 | 内容 |
| --- | --- |
| 状态 | `None` / `Pending` / `Verified` / `Rejected` |
| 记录字段 | `pkHash`、`pqcSigHash`、`updatedAt`，【补充】`requester`（发起账户地址） |
| 写函数 | `requestVerification(...)`、`attestIntent(intentId, passed)`（仅白名单） |
| 读函数 | `getStatus(intentId)` |
| 事件 | `PqcVerifyRequested`，【补充】`PqcVerifyAttested` |
| 【补充】防抢注 | 验证记录必须以“发起账户 + `intentId`”为键（或在记录中保存 `requester` 并在账户侧核对）。否则攻击者可以抢先用同一个 `intentId` 提交带自己公钥和签名的请求，获得 `Verified` 后让真实意图绕过 ML-DSA 校验。 |
| 【补充】终态保护 | 只有 `Pending` 可以被回写；`Verified` / `Rejected` 不可再改。 |

### 9.3 `PqcVerifyRequested` 事件需包含的信息

验证器只靠事件和 DA 就能完成验签，因此事件至少包含：账户地址、`intentId`、`pkVersion`、`pkHash`、`pqcSigHash`、`pqcMessage` 的组成字段（或其可还原的数据）、`daUri`。

---

## 10. 数据结构

### 10.1 `HybridIntent`（EIP-712 签名结构）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `target` | `address` | 要调用的目标合约或收款地址 |
| `value` | `uint256` | 随调用发送的 BNB 数额（wei） |
| `dataHash` | `bytes32` | `keccak256(data)`；tBNB 转账时为空数据的哈希 |
| `nonce` | `uint256` | 意图序号，防重放 |
| `deadline` | `uint256` | 截止时间（Unix 秒） |
| `pkVersion` | `uint256` | 签名时使用的 ML-DSA 公钥版本 |
| `pqcSigHash` | `bytes32` | `keccak256(pqcSig)` |

【补充】增加字段 `account`（`address`，即 EOA 地址），合约校验 `account == address(this)`。

EIP-712 domain：`name`、`version`（取值待定）、`chainId = 97`、`verifyingContract = Hybrid7702SmartAccount 实现合约地址`。

> 与方案原文的差异：方案要求 `verifyingContract = eoaAddress`。MetaMask 源码会拒绝网页发起的、`verifyingContract` 为钱包内账户的 EIP-712 签名（报错 `External signature requests cannot use internal accounts as the verifying contract.`）。改为实现合约地址后，跨账户重放由 `account` 字段和“恢复地址必须等于 `address(this)`”两项校验共同防住，跨链重放仍由 `chainId` 防住。

### 10.2 【补充】ML-DSA 签名消息 `pqcMessage`

`pqcMessage` = 对 `chainId`、账户地址、`target`、`value`、`dataHash`、`nonce`、`deadline`、`pkVersion` 做结构化哈希后的 32 字节摘要（不含 `pqcSigHash`）。ZK 路线下的公开陈述 `Verify(pkHash, intentHash, sig)` 中的 `intentHash` 即指该摘要。

### 10.3 大体积工件

| 工件 | 大小 | 存放位置 |
| --- | --- | --- |
| ML-DSA-65 公钥 `pk` | 1952 字节 | 方案要求写入账户存储（`mlDsaPubKey`），同时在 DA 留存 |
| ML-DSA-65 签名 `pqcSig` | 3309 字节 | 只放 DA；链上仅存 `pqcSigHash` |

---

## 11. 意图状态机

账户合约中的意图状态与 `PQCVerifier` 中的回执状态是两层状态，组合后的流转如下：

```mermaid
stateDiagram-v2
    state "失效拒绝" as Invalidated
    [*] --> Pending: submitIntent() 校验 ECDSA / deadline / pkVersion / nonce
    Pending --> Verified: attestIntent(id, true) 仅白名单验证器
    Pending --> Rejected: attestIntent(id, false)
    Pending --> Cancelled: cancelExpiredIntent() 已过 deadline
    Verified --> Executed: executeVerifiedIntent() 未过期且 pkVersion 未变
    Verified --> Cancelled: cancelExpiredIntent() 过期未执行
    Verified --> Invalidated: rotatePk() 或撤销 7702 委托
    Invalidated --> [*]
    Rejected --> [*]: 终态，禁止降级为仅 ECDSA 执行
    Executed --> [*]
    Cancelled --> [*]
```

| 当前状态 | 触发 | 目标状态 | 关键校验 |
| --- | --- | --- | --- |
| None | `submitIntent()` | Pending | ECDSA、`deadline`、`pkVersion`、未使用 `nonce`；同步触发 `PqcVerifyRequested` |
| Pending | `attestIntent(id, true)` | Verified | 仅白名单验证器；已完成 `pkHash`、`pqcSigHash` 与 ML-DSA-65 验签 |
| Pending | `attestIntent(id, false)` | Rejected | 终态，禁止降级为仅 ECDSA 执行 |
| Pending | `cancelExpiredIntent()` | Cancelled | 仅 `block.timestamp > deadline` |
| Verified | `executeVerifiedIntent()` | Executed | 未过期、`pkVersion` 未轮换；先改状态再外部调用 |
| Verified | `rotatePk()` / 撤销 7702 委托 | 失效拒绝 | 版本不匹配或委托被撤销后，旧意图禁止放行 |

> 说明：方案状态表中 `Verified → Cancelled`（过期未执行）没有单列，图中按 EXEC-4 的“超时释放”语义补上；是否允许见 Q-7。

---

## 12. 非功能需求

### 12.1 开发前 PoC（阻塞项）

在进入正式开发前，需用一个专用测试账户在 BSC Testnet 上验证以下几点，结果决定 Q-1 的选择：

1. 页面持有的测试私钥（viem 本地账户）能为 `Hybrid7702SmartAccount` 签出 7702 授权，并在同一笔 Type 4 交易中调用 `initializeWithPk`。
2. 账户委托到本合约后，MetaMask 仍能对该账户发起 EIP-712 签名（`verifyingContract` 为实现合约地址）和不带数据的普通转账；MetaMask 界面对“已委托到非官方合约的账户”如何展示需实测。
3. 确认 R-9 两条限制在当前 MetaMask 版本中的实际表现，并据此敲定交易发送方（Q-8）。
4. 委托后账户能正常接收 tBNB（依赖 RECV-1）。
5. `initializeWithPk` 写入 1952 字节公钥的实际 Gas 在测试网区块 Gas 上限内。
6. 用 OKX Wallet 插件实测网页发起的、委托到 `Hybrid7702SmartAccount` 的 Type 4 交易是否被接受（R-1 中唯一未核实的主流插件钱包）。

### 12.2 安全

1. 私钥：ML-DSA `sk` 不离开浏览器；Attestor 私钥只存在验证器服务端环境变量中，不得出现在浏览器可获取的任何代码或配置中。若 Q-1 选择“页面持有测试私钥”，该私钥同样只存在内存中，不上传、不写入本地存储，并在界面明确提示“仅限测试网专用账户”。
2. 第三方 API Key（如交易记录数据源需要）只能放在后端，由后端代理请求。
3. 防重放：EIP-712 domain 绑定 `chainId` 与 `verifyingContract`；意图 `nonce` 一次性；`pkVersion` 轮换使旧意图失效。
4. 防重入：执行函数遵循 CEI，并有专门的重入测试。
5. 权限：`initializeWithPk`、`rotatePk` 仅账户自身；`attestIntent` 仅白名单。
6. 防抢注：见 9.2。

### 12.3 可用性与体验（前端）

1. 所有依赖链上 / DA / 验证器数据的界面都有加载中、空、失败三种状态，失败时显示可读文案和重试入口。
2. 有副作用的操作（升级、提交、执行、撤回、轮换）在请求进行中禁用按钮，交易确认后才显示成功。
3. 意图状态与交易记录自动更新，用户无需手动刷新页面。
4. 可访问性：键盘可完成全部操作且焦点可见；读屏软件可读出表单字段、按钮和状态变化；状态不只用颜色表达。
5. 适配 375px 移动端与 1440px 桌面端，无横向滚动、文字溢出或元素重叠。

### 12.4 可观测性

1. 验证器记录每个 `intentId` 的处理日志：收到事件、DA 拉取结果、哈希核对结果、验签结果、回写交易哈希。
2. 前端意图详情展示各阶段交易哈希，可跳转 BSC Testnet 区块浏览器。

### 12.5 性能与成本（演示级）

1. 方案第 6 节的高频链影响评估（网络与 DA 成本、共识与吞吐、Mempool 抗 DoS）作为文档内容交付，本期不做压测。
2. 【补充】需记录并在文档中给出 `initializeWithPk`（写入约 1952 字节公钥到存储）、`submitIntent`、`executeVerifiedIntent` 的实际 Gas 消耗。

---

## 13. 风险、外部依赖与待确认问题

### 13.1 风险与外部依赖

| 编号 | 风险 / 依赖 | 影响 | 应对 |
| --- | --- | --- | --- |
| R-1 | **已确认：网页无法让 MetaMask 把账户 7702 委托到指定合约（阻塞核心流程）**。网页理论上有 3 条路，MetaMask 源码（`MetaMask/core` main 分支，2026-12 读取）全部堵死：<br/>① **网页发 Type 4 交易**：`transaction-controller/src/utils/validation.ts` 中，网页发起的交易只要带 `authorizationList` 或类型为 `0x04`，即报 `External EIP-7702 transactions are not supported`。第三方在 MetaMask 扩展 13.47.0 上实测为同一报错。<br/>② **网页请求签 7702 授权**：MetaMask 没有对网页开放这类方法。第三方实测 `wallet_signAuthorization` 返回 `-32601 method not found`；MetaMask 官方仓库 issue #247 复现了 `Method "eth_signAuthorization" not implemented for JSON-RPC accounts`，维护者的处理是在文档顶部加说明。viem 文档也写明 `signAuthorization` 只支持本地账户。<br/>③ **网页用 `wallet_sendCalls` 触发升级**：`eip-5792-middleware/src/hooks/processSendCalls.ts` 不把网页参数中的委托地址传下去；升级目标由 `getEIP7702UpgradeContractAddress` 从 MetaMask 远程配置中读取，且必须通过 MetaMask 公钥的签名校验（`isContractAuthentic`），即只能升级到 MetaMask 自家委托合约。<br/>钱包内的“切换为智能账户”按钮同样只升级到 MetaMask 自家合约。其他插件钱包：<br/>- **Rabby**（开源，`RabbyHub/Rabby` develop 分支，2026-12 读取）：`src/background/controller/provider/controller.ts` 中网页发起的 7702 交易直接报 `not support 7702`；钱包内部也只允许“撤销委托”和加速，不提供委托到任何合约的功能。<br/>- **Trust Wallet**：第三方实测会把 Type 4 交易悄悄降级成普通交易，委托不生效。<br/>- **OKX Wallet**：插件闭源，官方公告只说明用户可在钱包内“7702 升级”到 OKX 自家委托合约；未找到网页指定委托合约的官方说明，**未核实**，需在 PoC 中实测。 | “用户在 MetaMask 里一键把钱包升级到 `Hybrid7702SmartAccount`”无法实现。 | 7702 授权只能由页面持有的测试私钥（viem 本地账户）签发，见 Q-1。 |
| R-9 | **MetaMask 另外两条限制（影响发送抗量子交易）**，同样来自 MetaMask 源码：<br/>① `transaction-controller/src/utils/validation.ts`：网页发起的、发往钱包内任一账户且带调用数据的交易，报 `External transactions to internal accounts cannot include data`。即不能用 MetaMask 调用账户自身的 `submitIntent`、`executeVerifiedIntent`、`rotatePk` 等函数（批量调用同样被拦，报 `External calls to internal accounts cannot include data`）。<br/>② `signature-controller/src/utils/validation.ts`：网页发起的 EIP-712 签名，若 `verifyingContract` 是钱包内账户，报 `External signature requests cannot use internal accounts as the verifying contract.` 方案原文 `verifyingContract = eoaAddress` 因此无法用 MetaMask 签名。 | 按方案原文，MetaMask 既不能签意图，也不能把意图发上链。 | ① 调用账户函数的交易改由页面测试私钥或中继者发送，见 Q-8；② EIP-712 domain 改用实现合约地址并在意图中加入 `account` 字段，见 SIGN-6、10.1。 |
| R-2 | BSC Testnet 的 EIP-7702 支持依赖 Pascal 硬分叉。BNB Chain 官方文档记载该硬分叉已于 2025-02-25 在测试网激活，行为与以太坊一致。 | 低。 | PoC 中用一笔 Type 4 交易确认。 |
| R-3 | 浏览器端 ML-DSA-65 库选型未定（需要支持 FIPS 204 最终版）。 | 前端与验证器的签名 / 验签结果必须一致。 | 前端与验证器使用同一实现（或经过互操作测试）。新增依赖需评审包体积。 |
| R-4 | DA 载体未定。 | 影响 SIGN-5、ATTEST-2、ATTEST-5。 | 见 Q-3。 |
| R-5 | 单个白名单验证器是中心化信任点。 | 验证器作恶或私钥泄露可伪造 `Verified`。 | 演示阶段在 UI 明示（UI-RISK-2）；生产演进为 ZK / 多签 / TEE（不在本期）。 |
| R-6 | 测试网 tBNB 依赖水龙头。 | 升级、发送、收款演示都需要 Gas 和余额。 | 提前准备至少两个测试 EOA（一个升级、一个用来转账给它）的余额。 |
| R-7 | **交易记录数据源**。标准 JSON-RPC 没有“按地址查交易”的接口。BNB Chain 的迁移指南与 Blockscout 的对比表均显示，Etherscan API V2 对 BNB 链（含测试网 97）不提供免费额度；BscScan 文档说明其 PRO 接口不支持测试网。 | 若记录要覆盖账户的全部历史交易，需要付费第三方 API 或自建索引。 | 建议默认（Q-9）：只展示本系统相关记录，数据全部来自合约事件，由现有链下验证器服务顺带建索引并提供查询接口，无需第三方 API Key。 |
| R-8 | 动效与性能、可访问性冲突。 | 复杂动效在低端设备卡顿；对“减少动态效果”敏感的用户受干扰。 | 按 7.2 约束验收。 |

### 13.2 待确认问题

| 编号 | 问题 | 选项 | 建议默认 |
| --- | --- | --- | --- |
| Q-1 | **7702 授权怎么签（阻塞）？** 已确认 MetaMask 做不到（R-1），只剩下列路径。 | A. **同一测试私钥同时导入 MetaMask 和页面**：页面用该私钥签 7702 授权、发送升级交易及所有调用账户函数的交易；MetaMask 只负责 EIP-712 签名（ECDSA 那一半）。升级的是 MetaMask 里的这个账户，但用户要把测试私钥粘贴到页面一次。<br/>B. **页面内置演示钱包**：页面生成测试私钥，升级、双签、发送全部由页面完成，MetaMask 只用于给它充值 tBNB。实现最简单，但演示中看不到 MetaMask 签名，被升级的也不是 MetaMask 里的账户。<br/>C. **改用 MetaMask 官方升级**（`wallet_sendCalls` 升级到 MetaMask 自家委托合约）：不能委托到 `Hybrid7702SmartAccount`，公钥绑定和意图状态机要改成独立合约，偏离方案较大；且需 MetaMask 远程配置已支持 BSC Testnet，未核实。<br/>D. **嵌入式钱包服务**（如 Privy，其文档提供签 7702 授权的能力）：需要注册第三方服务、引入新依赖，用户不再使用 MetaMask。<br/>E. **抗量子合约账户（不用 7702）**：用户用插件钱包创建一个独立的合约账户并把资产转入，详见附录 C。任何插件钱包都能完整走通，不需要导出私钥，但账户地址会变，且不再演示 7702。 | A（最接近“升级 MetaMask 里的钱包”这一核心叙事；私钥仅存内存，仅限测试网专用账户） |
| Q-2 | ~~意图的目标调用演示什么业务？~~ | 已确定：tBNB 转账。 | — |
| Q-3 | DA 载体用什么？ | A. 事件日志（随 `submitIntent` 提交，约 3.3 KB calldata）；B. 自建索引服务 / 对象存储；C. IPFS 等外部存储 | A：实现最少，测试网 Gas 可接受，且天然满足“上链即可拉取” |
| Q-4 | ML-DSA 私钥如何保存？ | A. 仅内存；B. 用口令加密后存浏览器本地 | A（演示更安全，刷新后走 `rotatePk`）。注意：选 A 时刷新页面后无法再发送抗量子交易，演示时需避免刷新 |
| Q-5 | ML-DSA 用哪个库；验证器用什么语言？ | — | 验证器用 Node.js + TypeScript，与前端共用同一个 ML-DSA 库 |
| Q-6 | 验证器 DA 拉取失败的重试策略？ | — | 固定间隔重试直到意图 `deadline`，之后放弃并告警 |
| Q-7 | 已 `Verified` 但过期的意图能否 `cancelExpiredIntent`？ | A. 允许（释放状态）；B. 不允许（保持 Verified，只是无法执行） | A |
| Q-8 | `submitIntent` / `executeVerifiedIntent` 由谁发送交易？（MetaMask 不能发，见 R-9） | A. 页面持有的测试私钥（Q-1 选 A 或 B 时可用）；B. 后端中继者代发并垫付 Gas（可与验证器服务合并） | 合约层允许任意人调用（安全性由签名与验签保证）；演示中由页面测试私钥发送，不新增后端中继 |
| Q-9 | 交易记录包含哪些交易、数据从哪来？ | A. 只含本系统相关记录（升级、抗量子发送、收款、轮换），数据来自合约事件，由验证器服务建索引；B. 账户全部历史交易，接入付费第三方 API（经后端代理） | A |
| Q-11 | “发送更新抗量子的交易”“接受和查看前 20 笔交易记录”的理解是否正确（见 1.3）？ | — | 按 1.3 的理解执行 |
| Q-13 | 验签通过后由用户手动执行，还是自动发起执行？ | A. 手动点击；B. 自动发起（仍需钱包确认） | A |

---

## 14. 验收清单

对应方案第 7 节与 v0.2 新增需求，每一项都需要可复查的证据（交易哈希、区块浏览器链接、测试输出或截图）。

| 编号 | 验收项 | 通过标准 |
| --- | --- | --- |
| AC-1 | 合约部署与验证 | `PQCVerifier` 与 `Hybrid7702SmartAccount` 已部署到 BSC Testnet，并在区块浏览器完成源码验证。 |
| AC-2 | 双样本测试 | 准备 `nonce == 0` 和 `nonce > 0` 两个测试 EOA：风险标记正确；升级后 code 以 `0xef0100` 开头；`getPkInfo()` 与前端展示一致。 |
| AC-3 | 升级钱包（核心） | 从连接钱包到“升级成功”全流程在页面内完成；委托与 `initializeWithPk` 在同一交易内；用户拒签、余额不足、交易失败均停在对应步骤并可重试。 |
| AC-4 | 发送抗量子交易 | 升级后发起 tBNB 转账：双签 → 提交 → `Verified` → 执行成功，收款方余额增加。 |
| AC-5 | 拒签拦截 | 篡改 `pqcSig` 或使用错误公钥 → `Rejected` → 执行 `revert`，且无法以仅 ECDSA 方式执行。 |
| AC-6 | 超时撤回 | 过期意图可被 `cancelExpiredIntent` 撤回，撤回后无法执行；未过期时撤回 `revert`。 |
| AC-7 | 密钥轮换 | `rotatePk` 后旧 `pkVersion` 的意图（含已 `Verified` 的）执行 `revert`。 |
| AC-8 | DA 缺失告警 | DA 原文不可用时验证器告警、前端提示，意图不会被错误置为 `Verified`。 |
| AC-9 | 重入防护 | 恶意目标合约在回调中重入执行同一意图失败。 |
| AC-10 | 防重放 / 防抢注 | 重复 `nonce`、跨链签名、他人抢先 `requestVerification` 同一 `intentId` 均无法让意图被执行。 |
| AC-11 | 收款 | 升级后的账户能接收其他账户转来的 tBNB，页面余额与交易记录自动更新。 |
| AC-12 | 交易记录 | 产生超过 20 笔记录后只显示最新 20 笔、按时间倒序；空列表、加载失败状态正确；记录字段与区块浏览器一致。 |
| AC-13 | 体验与动效 | 7.1 中 P0 信息在界面上都能被看懂；开启“减少动态效果”后功能不变；请求失败或拒签时进度不会显示“成功”。 |
| AC-14 | 响应式 | 375px 与 1440px 下三个功能区无横向滚动、文字溢出或元素重叠。 |
| AC-15 | 风险提示核对 | UI 与演示文档明确区分“身份双签绑定演示”与“资产完全抗量子迁移”，并标注验签回执的信任假设。 |
| AC-16 | 模拟演示 | 在模拟模式下走完主流程，并逐项触发 SIM-5 中的情况，表现均符合预期。 |

---

## 附录 A：轨道 B（远期）演进架构（本期不实现）

前提：BSC Validator 与 RPC 节点统一支持 ML-DSA 预编译。届时：

1. 移除 `PQCVerifier.sol` 状态机、链下监听器、DA 重试队列与 `attestIntent`。
2. 保留 EIP-7702 委托、`initializeWithPk` / `rotatePk` 与对外查询接口。
3. 新增单笔原子交易 `executeHybrid()`：同步执行 `ecrecover` + PQ 预编译 `STATICCALL`。
4. 两项校验全部通过才原子更新状态，任一失败直接 `revert`。

本期设计应保证：轨道 B 落地时，升级流程与查询接口无需改动，变动只在执行层。

## 附录 B：密码学与高频链影响评估摘要（文档交付内容）

1. **BSC 现状**：没有原生 ML-DSA、FRI 或格验签预编译；calldata 虽可容纳几 KB，但逐字节 Gas 与公开输入校验开销不适合高频热路径。
2. **PQC ZK 边界**：抗量子 ZK 以哈希 / FRI 系（zk-STARKs、Plonky2/Plonky3、STARK zkVM）和格证明系（如 LaBRADOR）为主；Groth16、KZG-PLONK 依赖椭圆曲线配对，**不属于后量子安全**。
3. **高频链影响与缓解**：

| 维度 | 冲击 | 缓解 |
| --- | --- | --- |
| 网络与 DA 成本 | 大签名撑大区块，P2P 传播变慢，重组窗口变大，归档成本上升 | 高频路径只存承诺 / 哈希，原文剥离到事件索引或专用 DA |
| 共识与吞吐 | 验签耗时挤占出块 CPU 预算，TPS 下降、P99 尾延迟恶化 | PQC 只用于注册、轮换、高价值授权等低频控制面；高频交互走 Session Key 或批量结算 |
| Mempool 抗 DoS | 入池阶段易遭低成本大签名放大攻击 | 前置经济 / 权限过滤、批量聚合校验，压测关注单核验签 QPS 与尾延迟 |

## 附录 C：替代方案——抗量子合约账户（Q-1 方案 E，待选定）

**适用前提**：要求用户全程只用插件钱包（MetaMask / OKX / Rabby 等），不在页面导入私钥。

**一句话**：不把 EOA 本身“升级”，而是由 EOA 创建一个属于自己的合约账户（下称 `HybridVault`），把资产转进去；之后资产只能通过“ECDSA + ML-DSA 双签 + 链下验签回执”转出。

### C.1 为什么插件钱包能走通

前文 R-1、R-9 的三条 MetaMask 限制都只针对“7702 委托”或“钱包内账户”。`HybridVault` 是独立部署的合约，地址不属于钱包内账户：

| MetaMask 限制 | 7702 方案 | 合约账户方案 |
| --- | --- | --- |
| 网页不能发 7702 交易 / 签 7702 授权 | 阻塞 | 不涉及 7702 |
| 不能向钱包内账户发带数据的交易 | `submitIntent` 等发不出去 | 调用的是 `HybridVault` 地址，不受限 |
| EIP-712 `verifyingContract` 不能是钱包内账户 | 需改 domain | `verifyingContract = HybridVault 地址`，与方案原文思路一致 |

以上依据 MetaMask 源码推断（`validation.ts` 只比对钱包内账户地址），未实测；EIP-712 的 `primaryType` 不能命名为 `Delegation`，否则会触发 MetaMask 对委托签名的额外校验。

### C.2 流程

```mermaid
flowchart TD
    A["连接插件钱包 + 风险探测（不变）"] --> B["浏览器本地生成 ML-DSA-65 密钥对"]
    B --> C["钱包发交易：HybridVaultFactory.createVault(pk)<br/>CREATE2 部署 HybridVault，owner = msg.sender，原子写入 pk"]
    C --> D["钱包发普通转账：把 tBNB 从 EOA 转入 HybridVault"]
    D --> E["发送抗量子交易：本地 ML-DSA 签名 → 钱包 EIP-712 签名 → 钱包调用 vault.submitIntent()"]
    E --> F["链下验证器验签 → attestIntent()"]
    F --> G["钱包调用 vault.executeVerifiedIntent() → 资产转出"]
```

### C.3 与 7702 方案的对应关系

| 7702 方案 | 合约账户方案 |
| --- | --- |
| 7702 委托 + `initializeWithPk` | `createVault(pk)`：部署与写入公钥在同一笔交易 |
| 账户地址 = EOA 地址 | 账户地址 = `HybridVault` 地址（CREATE2，可提前算出），需“资产迁移”一步 |
| `getPkInfo()` 等查询接口 | 不变，部署在 `HybridVault` 上 |
| 意图状态机、`PQCVerifier`、链下验证器 | 全部不变 |
| `receive()` 收款 | 不变 |
| 交易记录 | 改为展示 `HybridVault` 的事件 |

### C.4 优缺点

- **优点**
  1. MetaMask、OKX、Rabby 等插件钱包都能完整走通，不需要导出私钥。
  2. **安全性更好**：7702 方案中 EOA 私钥仍能直接签普通交易转走资产（红线 3）；合约账户中的资产只能通过双签路径转出，仅破解 ECDSA 无法动用。信任假设仍包括链下验证器（R-5）。
  3. 不受钱包对 7702 政策变化的影响。
- **缺点**
  1. **不再演示 EIP-7702**，与方案标题和“委托绑定”主线不一致，需要需求方接受。
  2. 账户地址会变，需要“资产迁移”这一步；转入 EOA 的资产不受保护。
  3. 多一个工厂合约 `HybridVaultFactory`，部署成本略高（含 1952 字节公钥存储）。

### C.5 设计注意

1. 【补充】`rotatePk` 不能只凭 owner 的 ECDSA 授权，否则能破解 ECDSA 的攻击者可以换掉公钥。建议 `rotatePk` 只允许合约自身调用，即必须作为一笔意图走完双签与验签流程。7702 方案同样适用。
2. 轨道 B（附录 A）的演进路径不变：节点支持 PQ 预编译后，`HybridVault` 改为单笔原子验签即可。

## 附录 D：参考资料

- 方案原文：《BSC Testnet 混合后量子签名（ECDSA + ML-DSA-65）演示完整方案》
- BNB Chain Pascal 硬分叉公告（测试网 2025-02-25 激活，含 EIP-7702）：https://docs.bnbchain.org/announce/pascal-bsc/
- viem `signAuthorization` 文档（仅支持本地账户）：https://viem.sh/docs/eip7702/signAuthorization
- Alchemy《How EIP-7702 works》（MetaMask 不支持签署任意 7702 授权）：https://www.alchemy.com/docs/wallets/transactions/using-eip-7702
- ethereum.org EIP-7702 说明（dApp 请求 7702 授权的限制）：https://ethereum.org/roadmap/pectra/7702/
- MetaMask 源码（交易校验，含 `External EIP-7702 transactions are not supported` 与 `External transactions to internal accounts cannot include data`）：https://github.com/MetaMask/core/blob/main/packages/transaction-controller/src/utils/validation.ts
- MetaMask 源码（7702 升级目标只取自经签名校验的远程配置）：https://github.com/MetaMask/core/blob/main/packages/transaction-controller/src/utils/batch.ts 、https://github.com/MetaMask/core/blob/main/packages/transaction-controller/src/utils/feature-flags.ts
- MetaMask 源码（`wallet_sendCalls` 处理）：https://github.com/MetaMask/core/blob/main/packages/eip-5792-middleware/src/hooks/processSendCalls.ts
- MetaMask 源码（EIP-712 `verifyingContract` 校验）：https://github.com/MetaMask/core/blob/main/packages/signature-controller/src/utils/validation.ts
- MetaMask smart-accounts-kit issue #247（`eth_signAuthorization` 对 JSON-RPC 账户不可用）：https://github.com/MetaMask/smart-accounts-kit/issues/247
- MetaMask Builder Hub 讨论（AI 机器人回复，非员工确认）：https://builder.metamask.com/t/can-a-metamask-account-delegate-eip-7702-to-our-own-smart-account-contract/3383
- 第三方插件钱包 7702 实测（MetaMask 13.47.0、Rabby、Trust Wallet）：https://github.com/Semantic-Sentry/eip7702-wallet-research
- Rabby 源码（网页 7702 交易报 `not support 7702`）：https://github.com/RabbyHub/Rabby/blob/develop/src/background/controller/provider/controller.ts 、https://github.com/RabbyHub/Rabby/blob/develop/src/ui/views/Approval/components/shouldBlockEIP7702Tx.ts
- OKX Wallet 7702 支持公告：https://web3.okx.com/help/okx-wallet-to-support-eip-7702
- BNB Chain《Migration Guide: BscScan API to BSCTrace API via MegaNode》（Etherscan API V2 对 BNB 链无免费额度）：https://www.bnbchain.org/en/blog/migration-guide-bscscan-api-to-bsctrace-api-via-meganode
- Blockscout API 价格对比（Etherscan 对链 97 仅付费）：https://docs.blockscout.com/devs/plans-and-credits
