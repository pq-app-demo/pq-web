# pq-web

Track B demo on BSC Testnet. The page connects MetaMask, reads the EOA nonce, generates an ML-DSA-65 key in the browser, deploys a smart account, moves tBNB / ERC-20 into it, then signs the same intent with ECDSA and ML-DSA-65.

On-chain order is fixed by `SmartAccount.execute`: ECDSA, the `PQVerify` `STATICCALL` to BEP-736 `0x71`, then increment nonce and run calldata. A failed signature check reverts the whole transaction. The page uses this single execution path.

## Local run

```bash
npm install
npm test
npm run dev
```

`.env.example` already contains the `PQVerify`, `PQRegister`, `SmartAccountFactory`, and `DemoERC20` addresses from this BSC Testnet deployment. Copy it to `.env` and start the project. The page uses only these addresses. `VITE_MIGRATE_NATIVE` and `VITE_MIGRATE_TOKEN` control whether upgrade moves tBNB and PQD into the smart account. Native migration runs only when the EOA balance is at least 1. For local Anvil, set `VITE_CHAIN_ID` to `31337` and fill in the `DeployLocal` output from `pq-contracts`. The precompile stub in that script only returns true so the call path can run; it does not mean the chain can already verify ML-DSA.

## GitHub Pages

Pushes to `main` publish the demo to `https://app.bramus.com/`. The workflow reads the base path from the repository Pages settings. The workflow copies `.env.example` into the build, so the hosted page uses those public testnet addresses. `pq-keeper` still has to run separately for automatic token transfers.

ML-DSA keys live in the browser for that origin. Restore a key on the Pages site from the downloaded backup.

To preview the Pages build locally:

```bash
# Uses your existing .env. Copy .env.example to .env first if you do not have one.
npm run build
npm run preview
```

Then open `http://localhost:4173/`.

On the first deploy, set the repository Pages source to GitHub Actions.

## Signatures

The page first calls the account `hashIntent`.

- MetaMask `personal_sign`s the 32-byte `innerHash`
- ML-DSA-65 signs the 32-byte `digest`
- `execute` submits the ECDSA signature and the ML-DSA signature. The public key is already stored on the account as `pqPubKey`, and the page uses it to check the current browser key.

The private key stays in browser localStorage. The exported JSON includes the private key.

## Automatic token transfers

Set `VITE_SWEEPER` to the `Sweeper` address to enable this. It also needs `pq-keeper` running.

- Upgrade asks for one `approve(Sweeper)` instead of one token transfer. The keeper then moves the current balance and every later deposit.
- Turning it on requires a downloaded key backup, because tokens in the smart account cannot leave without the ML-DSA key.
- "Turn off" sets the approval to 0. It works even when the key is missing.
- "Move now" calls `sweep` from the wallet, for when the keeper is not running.
- tBNB is not covered.

Without `VITE_SWEEPER`, upgrade transfers the token balance once, as before.

## What acceptance shows

- nonce greater than 0 and no smart account registered: prompt to upgrade
- smart account already registered: green notice that the account is secure and has PQ capability
- holdings first read `getSmartAccount(eoa)`, then read that address balance
- missing precompile or a false return: the transaction reverts, and the page reports that there is no fallback
