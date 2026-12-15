# X Post Draft — VeilBooks

Thread for **#BNBPrivacyHackathon** (Zama track). Attach the demo clip and screenshots from
Tab 2 (payroll batch event), Tab 4 (sealed bids), and Tab 5 (public vs authorized panel).

---

**1/**
Public chains expose every salary, vendor bid and treasury balance.

Meet **VeilBooks** — confidential treasury, encrypted batch payroll, sealed-bid RFP escrow and
selective-disclosure compliance on **BNB Smart Chain Testnet (97)** with **Zama FHEVM**.

Public settlement, private books. 🧵

**2/**
Real custody, not mock balances.

Built on real ERC-7984 **cUSDCMock** custody:
• `confidentialTransferFrom` pulls from `msg.sender`
• credits only the returned `actualTransferred` handle
• underfunded inputs move zero — never revert
• every persisted handle keeps `allowThis`

**3/**
Payroll runs homomorphically in one transaction (up to 5 employees, keeping headroom inside BSC Testnet's 20M HCU/tx limit):
• gross = base + encrypted bonus
• withholding = gross × bps / 10 000, clamped at 50% without revealing the request
• net + batch totals stay encrypted
• insolvent epoch? Branchless `FHE.select` zeroes it — no revert side-channel, no leaked solvency.

**4/**
Employees decrypt their own payslips via the Zama relayer (EIP-712 permit) and claim partially
or in full across transactions. Over-requests move zero, never revert.

**5/**
Vendor RFPs go sealed-bid:
• encrypted max budget
• sealed bids no one can read before award
• award checks bid ≤ budget AND treasury ≥ bid in ciphertext
• encrypted escrow settles on chain; over-budget awards reserve zero

**6/**
Compliance without surveillance:
• CFO grants epoch batch totals to an auditor via FHEVM ACL
• employees disclose only their own payslip
• only the boolean `isSolvent` handle can become publicly decryptable
• anyone can submit the KMS proof; `FHE.checkSignatures` verifies it and replay is rejected

**7/**
Build: Solidity 0.8.27 · @fhevm/solidity 0.14.9 · @fhevm/forge 0.14.1
Frontend: React + Vite + Tailwind · @zama-fhe/sdk 3.9.2 · wagmi/viem

Verified in Foundry & Vite build: `forge build` clean, 16/16 FHEVM tests (incl. fuzz) pass, `tsc -b` + `vite build` clean.

**8/**
VeilBooks — public settlement, private books.
Built by @mevlanayalcin for the BNB Chain Privacy Hackathon (Zama track).
#BNBPrivacyHackathon #Zama #FHE #BNBChain
