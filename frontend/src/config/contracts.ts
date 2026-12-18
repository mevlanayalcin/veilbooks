import type { Address } from "viem";

/**
 * BSC Testnet (chainId 97) protocol addresses. `VeilBooks` is live and verified on chain 97,
 * so the deployed address is the default and any build-time override only has to be a
 * well-formed address to take effect.
 */
export const CUSDC_ADDRESS = "0xbD875FBC6048461f703691793049Da082CeF9e78" as Address;
export const USDC_ADDRESS = "0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc" as Address;
export const RELAYER_URL = "https://relayer.testnet.zama.org";

/** Live VeilBooks deployment on BSC Testnet 97 (Sourcify verified match #62289602). */
export const DEFAULT_VEILBOOKS_ADDRESS = "0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F" as Address;

const configured = (import.meta.env.VITE_VEILBOOKS_ADDRESS ?? "").trim();

/** Live VeilBooks address; a valid build-time override wins, otherwise the deployed contract. */
export const VEILBOOKS_ADDRESS: Address = /^0x[0-9a-fA-F]{40}$/.test(configured)
  ? (configured as Address)
  : DEFAULT_VEILBOOKS_ADDRESS;

/** Sourcify verified match (creationMatch=match + runtimeMatch=match) for the deployed bytecode. */
export const SOURCIFY_URL = "https://repo.sourcify.dev/97/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F";
export const SOURCIFY_MATCH_ID = "62289602";

/** Deployment transaction of the live contract. */
export const DEPLOY_TX_HASH = "0xcd624b4020a063006735442588d05b99f611b6ee1fe256a7cefb40b8cc183493";
export const DEPLOY_BLOCK = 148877069;

export const BSCSCAN = "https://testnet.bscscan.com";

export const bscscanAddress = (address: string) => `${BSCSCAN}/address/${address}`;
export const bscscanTx = (hash: string) => `${BSCSCAN}/tx/${hash}`;

export interface LiveProofTx {
  /** Execution order in the verified end-to-end run. */
  step: number;
  label: string;
  category: string;
  hash: string;
  block: number;
  gasUsed: number;
  note: string;
}

/**
 * Eighteen verified transactions across two live end-to-end runs on BSC Testnet (chainId 97)
 * against `DEFAULT_VEILBOOKS_ADDRESS`, covering solvent + insolvent branchless payroll with
 * dual Zama KMS proofs, real ERC-7984 salary/tax payouts, auditor ACL grant/revocation, and
 * both in-budget and over-budget fail-closed sealed-bid RFPs.
 */
export const LIVE_PROOF_TXS: readonly LiveProofTx[] = [
  {
    step: 1,
    label: "DeployVeilBooks",
    category: "deploy",
    hash: "0xcd624b4020a063006735442588d05b99f611b6ee1fe256a7cefb40b8cc183493",
    block: DEPLOY_BLOCK,
    gasUsed: 3_776_436,
    note: "Bytecode verified against src/VeilBooks.sol — Sourcify match #62289602 (creationMatch + runtimeMatch).",
  },
  {
    step: 2,
    label: "grantBatchAuditorAccess (Epoch 0)",
    category: "disclosure",
    hash: "0xd49c558f54d7ef3980340b8afe1fc5970fad639bfc046391bb7c6df49f7de13a",
    block: 148877771,
    gasUsed: 173_203,
    note: "Scoped ACL grant: one auditor, Epoch 0 batch totals only; treasury and salaries stay private.",
  },
  {
    step: 3,
    label: "requestPublicSolvencyAttestation (Epoch 0)",
    category: "solvency",
    hash: "0xb7d8f456b44ad68f6d9492139334a18aa4729a22fd7ea5e17a0156d5c8e1b8e7",
    block: 148877779,
    gasUsed: 90_685,
    note: "Only Epoch 0's ebool isSolvent handle becomes publicly decryptable; amounts remain sealed.",
  },
  {
    step: 4,
    label: "verifyPublicSolvencyAttestation (Epoch 0 · solvent=true)",
    category: "solvency",
    hash: "0x63377162472207deae2d0ba37df4a8d69feea1f21866db5f4ae778569384c4bb",
    block: 148877808,
    gasUsed: 375_415,
    note: "Real Zama KMS threshold proof verified on chain via FHE.checkSignatures: attestedSolvent=true.",
  },
  {
    step: 5,
    label: "claimAllSalary (Org #1)",
    category: "payroll",
    hash: "0xe5230cca91b41eb1ed0951e2cf1f9d573c5930beebceaa897482e61b5e785362",
    block: 148877817,
    gasUsed: 484_427,
    note: "Real ERC-7984 cUSDCMock confidential transfer of persisted allowThis claimable handles.",
  },
  {
    step: 6,
    label: "createSealedRFP (RFP #1 · 5,000 enc budget)",
    category: "rfp",
    hash: "0xb3c78894c052a6bd2d05025de730d8a7252efab829f16a39c0f9279f7598fcac",
    block: 148877838,
    gasUsed: 403_108,
    note: "Encrypted 5,000 cUSDC ceiling supplied as externalEuint64 with input proof.",
  },
  {
    step: 7,
    label: "submitSealedBid (RFP #1 · 3,500 enc bid)",
    category: "rfp",
    hash: "0xb9707a1dd364c583bbcca652517ba3b8b704c5f62093253d63a88d68ab88f2be",
    block: 148877856,
    gasUsed: 332_246,
    note: "Encrypted 3,500 cUSDC vendor bid — unreadable by CFO or rivals before award.",
  },
  {
    step: 8,
    label: "awardSealedRFP (RFP #1 · in-budget)",
    category: "rfp",
    hash: "0xc2a5a29359c659ca9d67eb5ead57ecfef28cb6b96c723976a7c6f21b47da9720",
    block: 148877865,
    gasUsed: 474_402,
    note: "Homomorphic bid <= maxBudget AND treasury >= bid check reserves confidential escrow.",
  },
  {
    step: 9,
    label: "settleVendorEscrow (RFP #1)",
    category: "rfp",
    hash: "0x33bb9cd2b4209a19845ce92028e3220cb949caccbe9f9bae298f8ea2a7e6795b",
    block: 148877875,
    gasUsed: 490_079,
    note: "Real ERC-7984 confidential vendor payout; escrow handle resets cleanly.",
  },
  {
    step: 10,
    label: "executePayrollBatch (Epoch 1 · insolvent no-op)",
    category: "payroll",
    hash: "0x719ef6bc4c69309de7afce9710311ec18e90cab28b7bb14641a834ecbfb990d8",
    block: 149158512,
    gasUsed: 1_538_617,
    note: "Over-treasury 500,000 cUSDC encrypted bonus runs branchlessly with zero revert side-channel.",
  },
  {
    step: 11,
    label: "requestPublicSolvencyAttestation (Epoch 1)",
    category: "solvency",
    hash: "0x837cbcbe2c735723185207593995384d0d82a2c9877ead2d0d94f3cb7b265b3a",
    block: 149158665,
    gasUsed: 90_697,
    note: "Marks only Epoch 1's ebool isSolvent handle publicly decryptable.",
  },
  {
    step: 12,
    label: "verifyPublicSolvencyAttestation (Epoch 1 · solvent=false)",
    category: "solvency",
    hash: "0x5edcf88f002ab702f0e2685db5bc8122edd1115110f506d4b904e48291fedf30",
    block: 149158704,
    gasUsed: 375_379,
    note: "Live Zama KMS proof verifies attestedSolvent=false on chain, proving branchless no-op.",
  },
  {
    step: 13,
    label: "releaseWithheldReserve (Tax Vault)",
    category: "payroll",
    hash: "0x2391923da87ec4eaf35c4e6a9fea22b700f5f2b0719f254c1f565bd89c2a482f",
    block: 149158728,
    gasUsed: 503_042,
    note: "Transfers encrypted Epoch 0 withheld tax reserve to tax vault via real ERC-7984 cUSDCMock.",
  },
  {
    step: 14,
    label: "revokeBatchAuditorAccess (Epoch 0)",
    category: "disclosure",
    hash: "0x1bea677e32d1ba6493c3a8b2be6ddb0fc7288cf407fc372ef4b40241ff4ac3ab",
    block: 149158744,
    gasUsed: 36_113,
    note: "Marks Epoch 0 auditor grant revoked in the on-chain permission registry.",
  },
  {
    step: 15,
    label: "createSealedRFP (RFP #2 · 1,000 enc budget)",
    category: "rfp",
    hash: "0x883af12aa4612d471a0010e548981844dc321415afe513240a6f9b828caac967",
    block: 149158781,
    gasUsed: 430_936,
    note: "Second sealed RFP (\"Q2 Zero-Knowledge Compliance Audit\") with encrypted 1,000 cUSDC cap.",
  },
  {
    step: 16,
    label: "submitSealedBid (RFP #2 · 2,500 over-budget bid)",
    category: "rfp",
    hash: "0xe7febbd7578caf1564c4480c4c0da7dea6de738f3da52d149bd4f7ac3534d832",
    block: 149158813,
    gasUsed: 332_234,
    note: "Encrypted 2,500 cUSDC bid exceeding the confidential budget ceiling.",
  },
  {
    step: 17,
    label: "awardSealedRFP (RFP #2 · fail-closed)",
    category: "rfp",
    hash: "0xd039184caa4015cb7066dc1194d9105cd1c5e318cfa42b1fa88d6b8082767e94",
    block: 149158834,
    gasUsed: 474_402,
    note: "Branchless FHE.select reserves encrypted 0 escrow without leaking budget ceiling.",
  },
  {
    step: 18,
    label: "settleVendorEscrow (RFP #2 · zero escrow)",
    category: "rfp",
    hash: "0x2f63518a954dddb3e69d61500d76761d5245984685fcadfb708c54bc5493cd8b",
    block: 149158855,
    gasUsed: 490_079,
    note: "Settles encrypted 0 to vendor on chain; org treasury stays cryptographically intact.",
  },
];
