# VeilBooks — Live Demo Video Script (≤ 2:45)

**Setup**: Open the live deployed demo at `https://mevlanayalcin.github.io/veilbooks/` (default tab: **Live BSC Proof**, zero wallet needed) alongside `testnet.bscscan.com/address/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F` and Sourcify Verified Match `#62289602`.

---

### 0:00–0:25 — Problem & Live Deployment Proof (Header + Tab 1: Live BSC Proof)
- "Public chains expose every salary, bonus, treasury balance and contractor bid. VeilBooks keeps settlement rails public on BNB Smart Chain Testnet while moving the books into Zama FHEVM ciphertexts backed by real ERC-7984 `cUSDCMock` custody."
- Highlight Header badges: **BSC Testnet · 97**, live `VeilBooks` (`0x9c9c...218F`), `cUSDCMock`, and **Sourcify Verified Match `#62289602`**.
- Show the **Live Chain Telemetry** strip reading live RPC state with no wallet connected: `orgCount = 1`, `rfpCount = 2`, **Batch #0 (`SOLVENT · KMS VERIFIED`)**, **Batch #1 (`INSOLVENT NO-OP · KMS`)**, **RFP #1 (`AWARDED & SETTLED`)**, and **RFP #2 (`FAIL-CLOSED · 0 ESCROW`)**.

### 0:25–1:05 — Public Settlement vs Private Books & 18 Live BSC Testnet Txs
- Scroll through **Public settlement vs private books**: real `bytes32` ciphertext handles fetched live from BSC Testnet (`org.treasury`, `org.withheldReserve`, `batch[0].isSolvent`, `batch[1].isSolvent`, `rfp[1].maxBudget`, `rfp[2].escrow`).
- Point out the dual KMS solvency receipts in the 18-tx execution table:
  - Epoch 0 `solvent=true` (`0x63377162...84c4bb`)
  - Epoch 1 `solvent=false` (`0x5edcf88f...1fedf30`) — an intentional over-treasury 500,000 cUSDC bonus executed without reverting, proving zero revert side-channel leakage live on BSC Testnet.

### 1:05–1:55 — Interactive FHE Walkthrough (CFO Treasury, Payroll & Employee Payslip)
- Click **Try Interactive FHE Walkthrough** (explicitly labelled local preview).
- **CFO Treasury & Payroll**: fund encrypted treasury, onboard employee with 9,000 bps withholding request (clamped homomorphically to 5,000 bps), run batch payroll, trigger KMS public solvency attestation, and release withheld tax reserve.
- **Employee Payslips**: decrypt personal payslip (`gross`, `withheld`, `net`), test an over-request (branchless zero transfer), then claim salary cleanly.

### 1:55–2:25 — Sealed-Bid RFPs & Auditor Selective Disclosure
- **Sealed-Bid RFPs**: show encrypted max budget vs sealed vendor bids, comparing in-budget settlement (`RFP #1`) with over-budget fail-closed zero escrow (`RFP #2`).
- **Auditor Inspector**: verify unauthorized treasury/peer payslip decryption is denied by FHEVM ACL while granted epoch totals decrypt cleanly; show public BscScan view vs authorized view.

### 2:25–2:45 — Security Verification & Close
- Show `forge test -vv` (`20/20` passed: 16 core + 4 adversarial multi-org custody conservation & 1–5 employee HCU matrix tests, max batch `15.8M / 20M` HCU) and `node scripts/smoke.mjs` live RPC verification.
- Close: "VeilBooks — Public Settlement, Private Books. Live on BSC Testnet (`0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F`), Sourcify `#62289602`, built for the BNB Chain Privacy Hackathon Zama track."
