# pq-web

BSC Testnet 上的轨道 B 演示。页面连接 MetaMask，读取 EOA nonce，在浏览器里生成 ML-DSA-65 密钥，部署智能账户，迁入 tBNB / ERC-20，再对同一笔意图做 ECDSA 和 ML-DSA-65 双签。

链上顺序由 `SmartAccount.execute` 固定：ECDSA、`PQVerify` 的预编译 `STATICCALL`、递增 nonce 后执行 calldata。验签失败会整笔回滚。页面没有第二套执行路径。

## 本地运行

```bash
npm install
npm test
npm run dev
```

`.env.example` 已填入 BSC Testnet 上这次部署的 `PQVerify`、`PQRegister`、`SmartAccountFactory` 和 `DemoERC20` 地址。复制为 `.env` 后启动项目，页面只使用这些地址，前端不能改。`VITE_MIGRATE_NATIVE` 和 `VITE_MIGRATE_TOKEN` 控制升级时是否把 tBNB 和 PQD 迁入智能账户。本地 Anvil 把 `VITE_CHAIN_ID` 设为 `31337`，并填入 `pq-contracts` 的 `DeployLocal` 输出。那个脚本里的预编译桩只返回 true，用来走通调用，不代表链上已经能验 ML-DSA。

## 签名

页面先调用账户的 `hashIntent`。

- MetaMask 对 32 字节 `innerHash` 做 `personal_sign`
- ML-DSA-65 对 32 字节 `digest` 签名
- `execute` 提交 ECDSA 签名和 ML-DSA 签名。公钥已保存在账户的 `pqPubKey` 里，页面用它核对当前浏览器密钥。

私钥只放在浏览器 localStorage。导出的 JSON 包含私钥。

## 验收时会看到什么

- nonce 大于 0：标记 Quantum-Vulnerable
- nonce 等于 0：提示还没有历史交易，迁移仍然可以提前做
- 持仓先读 `getSmartAccount(eoa)`，再读该地址余额
- 预编译缺失或返回 false：交易回滚，并说明没有降级
