# VeilBooks — Public Settlement, Private Books

Confidential corporate treasury, encrypted batch payroll, sealed-bid contractor RFP escrow and
selective-disclosure compliance on **BNB Smart Chain Testnet (chainId 97)** using **Zama FHEVM**
and real **ERC-7984 (`cUSDCMock`)** token custody.

Individual project by **Mevlana Yalcin** ([@mevlanayalcin](https://x.com/mevlanayalcin) · `mevlanayalcin@gmail.com`).

> **Status:** Contracts are verified on TestFhevm (16/16 tests pass) and the frontend passes
> `tsc -b`, `vite build`, and the Node `@zama-fhe/sdk` BSC Testnet config smoke test
> (`scripts/smoke.mjs`). The frontend is configured with live BSC Testnet `cUSDCMock` and
> `USDCMock` addresses (canonical `WrappersRegistry` reference listed below); live `VeilBooks`
> deployment awaits tBNB gas funding — without `VITE_VEILBOOKS_ADDRESS` the frontend runs the
> offline Interactive FHE Walkthrough plus live `USDCMock` mint/approve, `cUSDCMock` wrap, and
> `cUSDCMock` EIP-712 decrypt.

## What VeilBooks does

Public blockchains expose every salary, bid and treasury balance. VeilBooks keeps the settlement
rails public and auditable while moving the books into FHEVM ciphertexts:

- **Encrypted treasury** — organizations fund custody with real ERC-7984 `cUSDCMock` transfers;
  the treasury balance and tax reserve live on chain as `euint64` handles.
- **Homomorphic batch payroll** — the CFO submits encrypted bonuses for up to 5 employees in one
  transaction. Gross, withholding (clamped at 50% without revealing the requested rate), net pay,
  batch totals and solvency are computed inside FHEVM. Overflow-checked FHEVM arithmetic guards
  org treasury funding, payroll base+bonus sums, batch totals, and withheld reserve additions, and
  bounds `gross * withholdingBps` by `MAX_SAFE_GROSS`; a cumulative
  `noOverflow` flag is folded into `isSolvent`, so wrapping payroll attempts fail closed
  (employee claimable balances stay bounded by treasury custody conservation). Insufficient
  treasury never reverts: a branchless `FHE.select` gate zeroes the epoch instead, so solvency
  cannot be probed by revert side-channels.
- **Employee claims** — employees decrypt their own base salary, claimable balance and epoch
  payslips through the Zama relayer (EIP-712 permit), then claim partially or in full. Persisted
  handles carry `FHE.allowThis` so claims work across transactions.
- **Sealed-bid RFP escrow** — RFPs carry an encrypted max budget; vendors submit sealed bids;
  the CFO awards within budget and solvency, reserving encrypted escrow that settles to the vendor
  on chain. Over-budget or insolvent awards reserve and settle zero.
- **Selective disclosure & verifiable solvency** — the CFO grants epoch batch totals (or an
  employee grants their own payslip) to an auditor via FHEVM ACL. Only the boolean solvency flag
  can be made publicly decryptable and is verified on chain with a KMS signature
  (`FHE.checkSignatures`), with replay protection.

## Architecture

```
veilbooks/
├── src/
│   ├── VeilBooks.sol                 # Treasury, payroll, RFP escrow, selective disclosure
│   ├── interfaces/IVeilBooksToken.sol # Minimal ERC-20 + ERC-7984 surfaces
│   └── mocks/                        # Local test tokens mirroring cUSDCMock semantics
├── test/VeilBooks.t.sol              # 16 FHEVM Foundry tests (incl. fuzz)
├── script/DeployVeilBooks.s.sol      # Foundry deployment script
├── scripts/verify_remote.sh          # Verification entrypoint (local or offloaded)
└── frontend/                         # Vite + React + Tailwind UI (@zama-fhe/sdk 3.9.2)
```

Stack: Solidity `0.8.27` (cancun, via-ir), `@fhevm/solidity@0.14.9`, `@fhevm/forge@0.14.1`,
OpenZeppelin Contracts `5.1.0`, `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, wagmi + viem,
Vite + Tailwind v4.

### ERC-7984 custody invariants

1. `fundTreasury` calls `confidentialTransferFrom(msg.sender, address(this), requested)` after
   `FHE.allowTransient(requested, address(confidentialToken))`, and credits **only** the returned
   `actualTransferred` handle — never the requested amount.
2. Pulls always originate from `msg.sender`; there is no arbitrary `from` parameter.
3. Insufficient balances never revert: withdrawals, claims and payroll solvency use branchless
   `FHE.select` gates that move or charge zero.
4. Every persistent ciphertext written to storage is `FHE.allowThis`-ed so later transactions can
   compute on it.

## Confidentiality & ACL Matrix

| Data | Who can decrypt | Publicly decryptable |
| --- | --- | --- |
| `USDCMock` balance, wrap/unwrap amount | Everyone (ERC-20) | Yes |
| `cUSDCMock` wallet balance | Holder only (operators can move tokens via confidentialTransferFrom, not decrypt the balance) | No |
| Org treasury / withheld reserve | CFO | No |
| Employee base salary, withholding bps, claimable | CFO + that employee | No |
| Batch `totalGross`, `totalWithheld` | CFO + explicitly granted epoch auditor | No |
| Batch `isSolvent` | CFO + granted epoch auditor | Only after `requestPublicSolvencyAttestation` |
| Epoch payslip (`gross`, `withheld`, `net`) | CFO + that employee (+ auditor granted by that employee) | No |
| RFP max budget | CFO | No |
| Vendor bid | Vendor; CFO + winner only after award | No |
| RFP escrow / `awardOk` | CFO + winner (escrow) | No |

Revocation note: FHEVM ACL grants on an existing ciphertext handle cannot be clawed back.
`revokeBatchAuditorAccess` marks the on-chain permission registry (read by off-chain consumers) as revoked and emits
`BatchAuditorAccessRevoked`; fresh epoch handles rotate access on the next payroll run. The UI
treats a revoked grant as inactive.

## BSC Testnet (chainId 97) addresses

| Contract | Address |
| --- | --- |
| `cUSDCMock` (ERC-7984 wrapper, 6 decimals) | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| `USDCMock` (ERC-20 underlying, public `mint`) | `0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc` |
| `WrappersRegistry` | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |

Relayer: `https://relayer.testnet.zama.org` (no API key on testnet).
`VeilBooks` is deployed with `script/DeployVeilBooks.s.sol`; its address is supplied to the
frontend as `VITE_VEILBOOKS_ADDRESS` at build time. When `VITE_VEILBOOKS_ADDRESS` is unset, the
Header shows the cUSDCMock explorer link and a `VeilBooks address not configured for this build`
badge. Live VeilBooks actions (`setOperator` in Faucet & Shield plus live Treasury, Payslip,
Vendor RFP and Auditor reads/writes) stay unavailable, while live USDCMock mint/approve, cUSDCMock
wrap and cUSDCMock EIP-712 decryption on BSC Testnet plus the offline Interactive FHE Walkthrough
remain active.

## Commands

Run locally on a machine with Foundry and Node.js 22+, or offload to a build host by setting
`VEILBOOKS_REMOTE_HOST` when invoking `./scripts/verify_remote.sh`.

```bash
# Clean setup & verification (Foundry + Soldeer + Frontend)
forge soldeer install
forge build --force
forge test -vv

cd frontend
npm ci --legacy-peer-deps
npm run typecheck
VITE_VEILBOOKS_ADDRESS=0x... npm run build
node scripts/smoke.mjs

# Or run the full verification wrapper (syncs to VEILBOOKS_REMOTE_HOST when set, else local)
./scripts/verify_remote.sh

# Deploy (with Foundry and a funded BSC Testnet key)
CONFIDENTIAL_TOKEN=0xbD875FBC6048461f703691793049Da082CeF9e78 \
  forge script script/DeployVeilBooks.s.sol:DeployVeilBooks \
  --account <keystore> \
  --rpc-url https://bsc-testnet-rpc.publicnode.com --broadcast
```

The Vite config sets `base: "./"`, so `frontend/dist` is portable across root domains, GitHub
Pages sub-paths and static hosts.

## Test coverage (`test/VeilBooks.t.sol`)

16 tests run against the real FHEVM host mock (`TestFhevm`), with fuzz runs set to 256:

- real token custody moves and adversarial insufficient-transfer zero credit
- branchless treasury withdrawal success and over-request
- batch payroll with bonus, 50% withholding clamp and insolvent epoch no-op
- partial claim, `claimAllSalary`, and multi-epoch handle persistence across transactions
- withheld reserve release to a tax vault
- max-size batch (5 employees) HCU verification under FHEVM protocol limits
  (`meter.maxHandle <= 5_000_000`, `meter.transaction <= 20_000_000`, matching BSC Testnet
  `HCULimit` caps)
- sealed-bid RFP flow: sealed bids, unauthorized decryption denial, in-budget settlement and
  over-budget zero escrow
- selective auditor disclosure isolation and registry revocation
- public solvency attestation: amount handles stay private, forged cleartext rejected, replay
  rejected
- access control across privileged org/RFP entrypoints (including unauthorized
  `awardSealedRFP`/`settleVendorEscrow`) and batch size, `DuplicateBid`, and `InvalidEpoch` validation
- `euint64` wraparound and `gross * bps` overflow attempts fail closed without draining another org
- `DuplicateBid` and `InvalidEpoch` dedicated errors
- fuzz test over salary, bonus and tax basis points against exact expected arithmetic/solvency

## Threat model & limitations

- **Trusted setup**: FHEVM KMS, coprocessor and input verifier are trusted for ciphertext
  confidentiality and decryption proofs. `verifyPublicSolvencyAttestation` trusts
  `FHE.checkSignatures` against the configured KMS verifier.
- **Access control** is enforced by the FHEVM ACL host on chain. Ciphertext handles remain
  decryptable by any account that was ever granted ACL access for that handle — hence revocation
  is registry-level and rotations rely on new epoch handles. `validUntil` in
  `grantBatchAuditorAccess` is advisory metadata read via `getBatchAuditorPermission`; FHEVM
  handle ACL grants themselves have no built-in expiry. `grantPayslipAuditorAccess` assumes an
  initialized employee payslip in that epoch.
- **Timing/metadata**: transaction senders, employee set, batch sizes, RFP titles and funding
  amounts (public ERC-20 wrap) are visible on chain. Only encrypted values are hidden.
- **Local mock fidelity**: For deterministic local verification, `MockConfidentialERC7984`
  mirrors the ERC-7984 interface and transfer semantics (`0` on insufficient balance, returned
  transferred handle, transient allowance) matching BSC Testnet `cUSDCMock`
  (`0xbD875FBC6048461f703691793049Da082CeF9e78`). It does not mirror `cUSDCMock`'s two-step
  unwrap/`finalizeUnwrap` flow, which VeilBooks itself never calls and which `PayslipPanel` wires
  directly to the live `cUSDCMock` ABI. Live BSC Testnet contract deployment and on-chain E2E
  transactions await `tBNB` gas funding.
- **Withholding clamp** caps effective withholding at 5000 bps without leaking the requested rate.
- **Batch size ceiling**: `MAX_BATCH_SIZE = 5`, measured in `test_payrollBatchMaxSize` at
  `15,798,640` transaction HCU and `2,864,000` max handle depth — well within the `20,000,000`
  `getMaxHCUPerTx` and `5,000,000` `getMaxHCUDepthPerTx` caps verified on BSC Testnet `HCULimit`
  (`0x7bDfa66E82659de3e47C6bc69E97B82f7142441E`), leaving ~21% tx HCU headroom; larger teams split
  across sequential payroll batches.
- **No upgradeability**: contracts are immutable; there is no admin pause or backdoor.
