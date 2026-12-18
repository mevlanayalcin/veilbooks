# VeilBooks — Public Settlement, Private Books

Confidential corporate treasury, encrypted batch payroll, sealed-bid contractor RFP escrow and
selective-disclosure compliance on **BNB Smart Chain Testnet (chainId 97)** using **Zama FHEVM**
and real **ERC-7984 (`cUSDCMock`)** token custody.

Individual project by **Mevlana Yalcin** ([@birmorvanpir](https://x.com/birmorvanpir) · `mevlanayalcin@gmail.com`).

> **Live BSC Testnet Status:**
> - **Deployed Contract (`chainId 97`):** [`0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F`](https://testnet.bscscan.com/address/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F) (Block `148877069`, `3,776,436` gas)
> - **Sourcify Verified Match (`creationMatch=match` + `runtimeMatch=match`):** [`matchId=62289602`](https://repo.sourcify.dev/97/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F)
> - **Live Web Demo (Wallet-Free Proof Tab + Live FHEVM + Offline Walkthrough):** [https://mevlanayalcin.github.io/veilbooks/](https://mevlanayalcin.github.io/veilbooks/)
> - **Live On-Chain Proof:** **18 verified BSC Testnet transactions**, including **dual Zama KMS solvency attestations** — Epoch 0 (`solvent=true`) AND Epoch 1 (`solvent=false` branchless zero-revert no-op) — real ERC-7984 salary & tax reserve payouts, auditor ACL grant/revocation, and both in-budget (`RFP #1`) and over-budget fail-closed (`RFP #2`) sealed-bid escrows.
> - **Verification:** **20/20** Foundry FHEVM tests pass (`test/VeilBooks.t.sol` + `test/VeilBooks.security.t.sol`, including multi-org custody conservation fuzzing and 1–5 employee HCU scaling matrix), plus `tsc -b`, `vite build`, and live RPC `scripts/smoke.mjs`.

## Architecture

```mermaid
flowchart LR
    A["USDCMock (ERC-20)<br/>0xf468...24dc"] -->|wrap / unwrap| B["cUSDCMock (ERC-7984)<br/>0xbD87...9e78"]
    B -->|confidentialTransferFrom<br/>actualTransferred| C["VeilBooks (Zama FHEVM)<br/>0x9c9c...218F · Sourcify #62289602"]
    C -->|FHE.select branchless<br/>payroll + tax clamp <=50%| D["Employee Claimables &<br/>Withheld Tax Reserve"]
    C -->|bid <= budget &<br/>treasury >= bid| E["Sealed-Bid RFP Escrow<br/>In-Budget / 0 Fail-Closed"]
    C -->|FHE.makePubliclyDecryptable<br/>ebool isSolvent ONLY| F["Zama KMS Threshold Proof<br/>FHE.checkSignatures"]
    C -->|FHEVM ACL + EIP-712| G["Selective Disclosure<br/>CFO / Employee / Vendor / Auditor"]
```

## What VeilBooks does

Public blockchains expose every salary, vendor bid and treasury balance. VeilBooks keeps settlement
rails public and auditable while moving corporate books into FHEVM ciphertexts:

- **Real ERC-7984 custody** — organizations fund treasury via `confidentialTransferFrom(msg.sender, address(this), requested)` on live `cUSDCMock` and credit **only** the returned `actualTransferred` handle. Underfunded pulls move zero without inflating book balances.
- **Branchless homomorphic batch payroll** — CFO submits encrypted bonuses for up to 5 employees in one transaction (`15.8M / 20M` HCU cap). Gross, withholding (clamped at 50% without leaking requested bps), net pay, batch totals and solvency run inside FHEVM. Overflow checks guard every addition and `gross * bps` product (`MAX_SAFE_GROSS`); insolvent or wrapping batches select encrypted `0` instead of reverting, eliminating revert side-channels.
- **Dual live Zama KMS solvency attestation** — only the `ebool isSolvent` flag can become publicly decryptable and is verified on chain with `FHE.checkSignatures` (replay-protected). Live on BSC Testnet: **Epoch 0** is KMS-attested `true`, and **Epoch 1** (an intentional over-treasury 500,000 cUSDC bonus) executed without reverting and is KMS-attested `false`.
- **Employee claims & tax vault release** — employees decrypt their own base salary, claimable balance and epoch payslips via EIP-712 permit and claim partially or in full across transactions (`FHE.allowThis` persisted on every mutated handle). CFO releases encrypted withheld tax reserves directly to a tax vault.
- **Sealed-bid RFP escrow** — RFPs store encrypted `maxBudget`; vendors submit sealed bids; `awardSealedRFP` checks `bid <= maxBudget && treasury >= bid` homomorphically. In-budget awards (`RFP #1`) reserve and settle encrypted escrow; over-budget or insolvent awards (`RFP #2`) fail closed with encrypted `0` escrow.
- **Selective disclosure** — CFO grants epoch totals (or an employee grants their own payslip) to an auditor via FHEVM ACL without exposing treasury or peer salaries; `revokeBatchAuditorAccess` marks the on-chain permission registry revoked while fresh epoch handles rotate access.

## Repository layout

```
veilbooks/
├── src/
│   ├── VeilBooks.sol                 # Treasury, payroll, RFP escrow, selective disclosure
│   ├── interfaces/IVeilBooksToken.sol # Minimal ERC-20 + ERC-7984 surfaces
│   └── mocks/                        # Local test tokens mirroring cUSDCMock semantics
├── test/
│   ├── VeilBooks.t.sol               # 16 core FHEVM Foundry tests (incl. fuzz & HCU cap)
│   └── VeilBooks.security.t.sol      # 4 adversarial conservation, dual-solvency & HCU matrix tests
├── script/DeployVeilBooks.s.sol      # Foundry deployment script
├── scripts/verify_remote.sh          # Reproducible local or remote verification runner
├── docs/                             # Live deployment proof dossier, video script & X draft
└── frontend/                         # Vite + React + Tailwind UI (@zama-fhe/sdk 3.9.2)
```

Stack: Solidity `0.8.27` (cancun, via-ir), `@fhevm/solidity@0.14.9`, `@fhevm/forge@0.14.1`,
OpenZeppelin Contracts `5.1.0`, `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, wagmi + viem,
Vite + Tailwind v4.

## BSC Testnet (chainId 97) addresses

| Contract / Endpoint | Address / Reference |
| --- | --- |
| `VeilBooks` (Immutable, Sourcify Verified Match `#62289602`) | [`0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F`](https://testnet.bscscan.com/address/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F) · [Sourcify](https://repo.sourcify.dev/97/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F) |
| `cUSDCMock` (ERC-7984 wrapper, 6 decimals) | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| `USDCMock` (ERC-20 underlying, public `mint`) | [`0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc`](https://testnet.bscscan.com/address/0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc) |
| `WrappersRegistry` | [`0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43`](https://testnet.bscscan.com/address/0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43) |
| Zama Testnet Relayer | `https://relayer.testnet.zama.org` |

## Live BSC Testnet Verified Execution Ledger (18 Transactions)

Every transaction below was executed on **BNB Smart Chain Testnet (chainId 97)** against `0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F` (see [`docs/LIVE_DEPLOYMENT_PROOF.md`](docs/LIVE_DEPLOYMENT_PROOF.md) for RPC verification commands):

| # | Function / Proof | Block | Gas | BscScan Receipt |
| --- | --- | ---: | ---: | --- |
| 1 | `DeployVeilBooks` (Sourcify `#62289602`) | 148,877,069 | 3,776,436 | [`0xcd624b40…183493`](https://testnet.bscscan.com/tx/0xcd624b4020a063006735442588d05b99f611b6ee1fe256a7cefb40b8cc183493) |
| 2 | `grantBatchAuditorAccess(org=1, epoch=0)` | 148,877,771 | 173,203 | [`0xd49c558f…7de13a`](https://testnet.bscscan.com/tx/0xd49c558f54d7ef3980340b8afe1fc5970fad639bfc046391bb7c6df49f7de13a) |
| 3 | `requestPublicSolvencyAttestation(org=1, epoch=0)` | 148,877,779 | 90,685 | [`0xb7d8f456…8e1b8e7`](https://testnet.bscscan.com/tx/0xb7d8f456b44ad68f6d9492139334a18aa4729a22fd7ea5e17a0156d5c8e1b8e7) |
| 4 | **`verifyPublicSolvencyAttestation(epoch=0, solvent=true)`** | 148,877,808 | 375,415 | [`0x63377162…84c4bb`](https://testnet.bscscan.com/tx/0x63377162472207deae2d0ba37df4a8d69feea1f21866db5f4ae778569384c4bb) |
| 5 | `claimAllSalary(org=1)` (ERC-7984 payout) | 148,877,817 | 484,427 | [`0xe5230cca…785362`](https://testnet.bscscan.com/tx/0xe5230cca91b41eb1ed0951e2cf1f9d573c5930beebceaa897482e61b5e785362) |
| 6 | `createSealedRFP(rfp=1, 5,000 enc budget)` | 148,877,838 | 403,108 | [`0xb3c78894…98fcac`](https://testnet.bscscan.com/tx/0xb3c78894c052a6bd2d05025de730d8a7252efab829f16a39c0f9279f7598fcac) |
| 7 | `submitSealedBid(rfp=1, 3,500 enc bid)` | 148,877,856 | 332,246 | [`0xb9707a1d…88f2be`](https://testnet.bscscan.com/tx/0xb9707a1dd364c583bbcca652517ba3b8b704c5f62093253d63a88d68ab88f2be) |
| 8 | `awardSealedRFP(rfp=1, in-budget)` | 148,877,865 | 474,402 | [`0xc2a5a293…da9720`](https://testnet.bscscan.com/tx/0xc2a5a29359c659ca9d67eb5ead57ecfef28cb6b96c723976a7c6f21b47da9720) |
| 9 | `settleVendorEscrow(rfp=1)` | 148,877,875 | 490,079 | [`0x33bb9cd2…e6795b`](https://testnet.bscscan.com/tx/0x33bb9cd2b4209a19845ce92028e3220cb949caccbe9f9bae298f8ea2a7e6795b) |
| 10 | `executePayrollBatch(epoch=1, insolvent no-op)` | 149,158,512 | 1,538,617 | [`0x719ef6bc…b990d8`](https://testnet.bscscan.com/tx/0x719ef6bc4c69309de7afce9710311ec18e90cab28b7bb14641a834ecbfb990d8) |
| 11 | `requestPublicSolvencyAttestation(org=1, epoch=1)` | 149,158,665 | 90,697 | [`0x837cbcbe…265b3a`](https://testnet.bscscan.com/tx/0x837cbcbe2c735723185207593995384d0d82a2c9877ead2d0d94f3cb7b265b3a) |
| 12 | **`verifyPublicSolvencyAttestation(epoch=1, solvent=false)`** | 149,158,704 | 375,379 | [`0x5edcf88f…1fedf30`](https://testnet.bscscan.com/tx/0x5edcf88f002ab702f0e2685db5bc8122edd1115110f506d4b904e48291fedf30) |
| 13 | `releaseWithheldReserve(org=1, taxVault)` | 149,158,728 | 503,042 | [`0x2391923d…2a482f`](https://testnet.bscscan.com/tx/0x2391923da87ec4eaf35c4e6a9fea22b700f5f2b0719f254c1f565bd89c2a482f) |
| 14 | `revokeBatchAuditorAccess(org=1, epoch=0)` | 149,158,744 | 36,113 | [`0x1bea677e…4ac3ab`](https://testnet.bscscan.com/tx/0x1bea677e32d1ba6493c3a8b2be6ddb0fc7288cf407fc372ef4b40241ff4ac3ab) |
| 15 | `createSealedRFP(rfp=2, 1,000 enc budget)` | 149,158,781 | 430,936 | [`0x883af12a…aac967`](https://testnet.bscscan.com/tx/0x883af12aa4612d471a0010e548981844dc321415afe513240a6f9b828caac967) |
| 16 | `submitSealedBid(rfp=2, 2,500 over-budget bid)` | 149,158,813 | 332,234 | [`0xe7febbd7…34d832`](https://testnet.bscscan.com/tx/0xe7febbd7578caf1564c4480c4c0da7dea6de738f3da52d149bd4f7ac3534d832) |
| 17 | `awardSealedRFP(rfp=2, over-budget fail-closed)` | 149,158,834 | 474,402 | [`0xd039184c…767e94`](https://testnet.bscscan.com/tx/0xd039184caa4015cb7066dc1194d9105cd1c5e318cfa42b1fa88d6b8082767e94) |
| 18 | `settleVendorEscrow(rfp=2, zero escrow)` | 149,158,855 | 490,079 | [`0x2f63518a…93cd8b`](https://testnet.bscscan.com/tx/0x2f63518a954dddb3e69d61500d76761d5245984685fcadfb708c54bc5493cd8b) |

## Confidentiality & ACL Matrix

| Data | Who can decrypt | Publicly decryptable |
| --- | --- | --- |
| `USDCMock` balance, wrap/unwrap amount | Everyone (ERC-20) | Yes |
| `cUSDCMock` wallet balance | Holder only (operators can transfer via `confidentialTransferFrom`, never decrypt) | No |
| Org treasury / withheld reserve | CFO only | No |
| Employee base salary, withholding bps, claimable | CFO + that employee | No |
| Batch `totalGross`, `totalWithheld` | CFO + explicitly granted epoch auditor | No |
| Batch `isSolvent` | CFO + granted epoch auditor | Only after `requestPublicSolvencyAttestation` |
| Epoch payslip (`gross`, `withheld`, `net`) | CFO + that employee (+ auditor granted by that employee) | No |
| RFP max budget | CFO only | No |
| Vendor bid | Vendor; CFO + winner only after award | No |
| RFP escrow / `awardOk` | CFO + winner (escrow) | No |

Revocation note: FHEVM ACL grants on an existing ciphertext handle cannot be clawed back.
`revokeBatchAuditorAccess` marks the on-chain permission registry revoked and emits
`BatchAuditorAccessRevoked`; fresh epoch handles rotate access on the next payroll run.

## Commands

Run locally on a machine with Foundry and Node.js 22+, or offload to a build host by setting
`VEILBOOKS_REMOTE_HOST` when invoking `./scripts/verify_remote.sh`.

```bash
# Clean setup & verification (Foundry + Soldeer + Frontend + Live RPC smoke)
forge soldeer install
forge build --force
forge test -vv

cd frontend
npm ci --legacy-peer-deps
npm run typecheck
npm run build
node scripts/smoke.mjs

# Full checksum-verified remote or local runner
./scripts/verify_remote.sh
```

## Test coverage (`20/20` tests passing)

- **`test/VeilBooks.t.sol` (16 tests, 256 fuzz runs):** real ERC-7984 custody moves, adversarial insufficient-transfer zero credit, branchless withdrawal/payroll/claims, 50% withholding clamp, multi-epoch `allowThis` handle persistence, tax reserve release, max-size batch (5 employees) HCU cap verification (`15,798,640 / 20,000,000` tx HCU, `2,864,000 / 5,000,000` depth), sealed-bid RFP confidentiality, selective auditor isolation, KMS solvency attestation & replay/forgery rejection, access control, overflow fail-closed, and payroll fuzzing.
- **`test/VeilBooks.security.t.sol` (4 tests, 256 fuzz runs):**
  - `testFuzz_multiOrgCustodyConservation`: dual-org parallel fuzzing proving exact per-org ERC-7984 custody conservation (`treasury + reserve + claimable + paid == funded`) with zero cross-org bleed.
  - `test_hcuScalingMatrixOneToFiveEmployees`: monotonic HCU metering across batch sizes 1 through 5 under BSC Testnet `HCULimit` caps (`20,000,000` tx / `5,000,000` handle depth):

| Employees | Transaction HCU | Max Handle Depth HCU | Tx Headroom vs 20M Cap |
| ---: | ---: | ---: | ---: |
| 1 | 3,834,256 | 2,216,000 | 80.8% |
| 2 | 6,825,352 | 2,378,000 | 65.9% |
| 3 | 9,816,448 | 2,540,000 | 50.9% |
| 4 | 12,807,544 | 2,702,000 | 36.0% |
| 5 (`MAX_BATCH_SIZE`) | 15,798,640 | 2,864,000 | 21.0% |

  - `test_insolventEpochPreservesPriorStateAndAllowsNextSolventEpoch`: mirrors live BSC Testnet Epoch 0 (solvent) → Epoch 1 (insolvent no-op + KMS `false`) → Epoch 2 (solvent) isolation.
  - `test_rfpOverBudgetAndInsolventAwardFailClosed`: proves both over-budget and insolvent RFP awards settle `0` without leaking budget or draining treasury.

## Threat model & limitations

- **Trusted setup:** FHEVM KMS, coprocessor and input verifier are trusted for ciphertext confidentiality and decryption proofs (`FHE.checkSignatures`).
- **ACL persistence:** Ciphertext handles remain decryptable by any address granted ACL on that handle; revocation is registry-level and rotates on fresh epoch handles. `validUntil` is advisory registry metadata.
- **Metadata visibility:** Transaction senders, employee addresses, batch sizes, RFP titles and ERC-20 wrap amounts are public on chain; encrypted values remain hidden.
- **Batch size ceiling:** `MAX_BATCH_SIZE = 5` keeps ~21% headroom under BSC Testnet's `20,000,000` tx HCU cap (`0x7bDfa66E82659de3e47C6bc69E97B82f7142441E`); larger teams split across sequential epochs.
- **Immutability:** `VeilBooks` is non-upgradeable with no admin pause or backdoor.
