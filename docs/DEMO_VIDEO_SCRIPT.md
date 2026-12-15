# VeilBooks — Demo Video Script (≤ 3:00)

**Setup**: open the deployed VeilBooks frontend on BSC Testnet 97 with an injected wallet
(CFO account funded with testnet BNB, `USDCMock` minted on Tab 1). Keep a second browser
profile or the Interactive FHE Walkthrough ready for the auditor/employee views. Explorer tabs
open on `testnet.bscscan.com`.

---

### 0:00–0:20 — Problem & hook (Header)

"Public chains expose every payroll line and every vendor bid. VeilBooks keeps settlement public
and auditable, but moves the books into Zama FHEVM ciphertexts on BNB Smart Chain Testnet."

Show the header: **BSC Testnet · 97**, `cUSDCMock` and `VeilBooks` links to BscScan, and the
**Live BSC Testnet / Interactive FHE Walkthrough** toggle. Note the walkthrough is explicitly
labeled as an offline browser preview.

---

### 0:20–0:45 — Tab 1: Faucet & Shield

1. **Public faucet**: mint `USDCMock` (public ERC-20 — visible on BscScan by design).
2. **Approve & wrap**: approve `USDCMock` to `cUSDCMock` and call `wrap`. The wrap amount is public
   in calldata and in the ERC-20 `Transfer` event, while the resulting `cUSDCMock` balance and the
   `ConfidentialTransfer` amount are ciphertext handles.
3. **Confidential balance**: click decrypt → EIP-712 permit prompt → clear `cUSDCMock` balance
   appears only in the browser.
4. **Operator approval**: grant `VeilBooks` operator status (`setOperator`) so it can pull custody
   via `confidentialTransferFrom`.

---

### 0:45–1:35 — Tab 2: CFO Treasury & Payroll

1. **Organisation**: create org with a default auditor (BscScan `OrgCreated`).
2. **Encrypted treasury**: fund treasury with an encrypted amount; show the `TreasuryFunded` event
   carrying only a ciphertext handle.
3. **Employees**: add one employee with encrypted base salary and try a **9000 bps** withholding
   request. The contract clamps it to 5000 bps homomorphically — no revert, no plaintext leak.
4. **Homomorphic payroll batch**: submit a batch with an encrypted bonus (up to 5 employees per
   transaction, keeping headroom inside BSC Testnet's 20M HCU/tx limit). Show the
   `PayrollBatchExecuted` event: `totalGrossHandle`, `totalWithheldHandle`, `isSolventHandle`.
5. **BscScan check**: the latest transaction calldata is ciphertext; no salary or total is visible.
6. **Public solvency**: request `requestPublicSolvencyAttestation` (only the boolean `isSolvent`
   handle becomes publicly decryptable), then click verify — the frontend calls
   `decryptPublicValues` for the KMS proof and submits `verifyPublicSolvencyAttestation`, emitting
   `SolvencyAttested`. Amounts remain private.
7. Optionally release the withheld tax reserve to the tax vault and show the grant/revoke epoch
   auditor control.

---

### 1:35–2:05 — Tab 3: Employee Payslips & Claim

Switch to the employee wallet (or walkthrough employee view).

1. Decrypt personal **base salary** and **claimable balance** (only this employee and the CFO can).
2. Decrypt epoch payslips: gross, withheld, net.
3. Test a partial claim and an over-request: over-request is branchless and moves zero (no revert
   side-channel). Then click **Claim All** — the persisted `allowThis` handle works across a
   separate transaction and `cUSDCMock` lands in the employee wallet.
4. Grant epoch payslip ACL to the auditor for that employee only.

---

### 2:05–2:35 — Tab 4: Sealed-Bid RFPs & Tab 5: Auditor Inspector

1. **Tab 4**: create an RFP with encrypted max budget; submit two sealed vendor bids. Show that
   the bids remain ciphertext on BscScan. Award the in-budget winner (encrypted `escrow` reserved
   from treasury) and settle vendor escrow to the winner. Show an over-budget award reserves and
   settles zero.
2. **Tab 5**: switch to the auditor view.
   - Attempt to decrypt an unauthorized employee payslip or treasury → **ACL denied**.
   - Decrypt the granted epoch batch totals and the employee-disclosed payslip.
   - Show the **Cryptographic Transparency Panel** contrasting the public BscScan view
     (ciphertext handles, `SolvencyAttested` boolean) with the authorized decrypted view.

---

### 2:35–2:55 — Verification & close

- Show the verification proof: `./scripts/verify_remote.sh` — `forge build`, `forge test -vv`
  (16 passed, 0 failed, 0 skipped), `tsc -b` and `vite build` all exit 0.
- Close: "VeilBooks — public settlement, private books. Real ERC-7984 custody, homomorphic
  payroll, sealed bids, selective disclosure, and KMS-verified solvency on BNB Chain."

---

### Screen map

| Time | Screen | On-chain artifact |
| --- | --- | --- |
| 0:00 | Header | `cUSDCMock`, `VeilBooks` BscScan links |
| 0:20 | Tab 1 Faucet & Shield | `USDCMock.mint`, `approve`, `wrap`, `setOperator` |
| 0:45 | Tab 2 CFO Treasury & Payroll | `createOrg`, `fundTreasury`, `upsertEmployee`, `executePayrollBatch`, `requestPublicSolvencyAttestation`, `verifyPublicSolvencyAttestation` |
| 1:35 | Tab 3 Employee Payslips | `claimSalary`, `claimAllSalary`, `grantPayslipAuditorAccess` |
| 2:05 | Tab 4 Sealed-Bid RFPs | `createSealedRFP`, `submitSealedBid`, `awardSealedRFP`, `settleVendorEscrow` |
| 2:25 | Tab 5 Auditor Inspector | ACL checks, granted decryptions, public vs authorized panel |
| 2:35 | Terminal | `./scripts/verify_remote.sh` output |
