# pq-web

Track B demo on BSC Testnet. The page connects MetaMask, reads the EOA nonce, generates an ML-DSA-65 key in the browser, deploys a smart account, moves tBNB / ERC-20 into it, then signs the same intent with ECDSA and ML-DSA-65.

On-chain order is fixed by `SmartAccount.execute`: ECDSA, the `PQVerify` precompile `STATICCALL`, then increment nonce and run calldata. A failed signature check reverts the whole transaction. The page uses this single execution path.

## Local run

```bash
npm install
npm test
npm run dev
```

`.env.example` already contains the `PQVerify`, `PQRegister`, `SmartAccountFactory`, and `DemoERC20` addresses from this BSC Testnet deployment. Copy it to `.env` and start the project. The page uses only these addresses. `VITE_MIGRATE_NATIVE` and `VITE_MIGRATE_TOKEN` control whether upgrade moves tBNB and PQD into the smart account. For local Anvil, set `VITE_CHAIN_ID` to `31337` and fill in the `DeployLocal` output from `pq-contracts`. The precompile stub in that script only returns true so the call path can run; it does not mean the chain can already verify ML-DSA.

## Signatures

The page first calls the account `hashIntent`.

- MetaMask `personal_sign`s the 32-byte `innerHash`
- ML-DSA-65 signs the 32-byte `digest`
- `execute` submits the ECDSA signature and the ML-DSA signature. The public key is already stored on the account as `pqPubKey`, and the page uses it to check the current browser key.

The private key stays in browser localStorage. The exported JSON includes the private key.

## What acceptance shows

- nonce greater than 0 and no smart account registered: prompt to upgrade
- smart account already registered: green notice that the account is secure and has PQ capability
- holdings first read `getSmartAccount(eoa)`, then read that address balance
- missing precompile or a false return: the transaction reverts, and the page reports that there is no fallback
