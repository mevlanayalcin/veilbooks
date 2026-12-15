import type { Address } from "viem";
import { formatUnits6 } from "../lib/format";
import { MAX_BATCH_SIZE } from "../lib/types";

const demoAddress = (tag: string): Address => `0x${tag.padEnd(40, "0").slice(0, 40)}` as Address;

/** Deterministic cast used by the offline walkthrough. These are not on-chain accounts. */
export const DEMO = {
  cfo: demoAddress("c0f0"),
  ada: demoAddress("ada"),
  niko: demoAddress("beef"),
  auditor: demoAddress("0a0d0a"),
  orbit: demoAddress("b1d1"),
  northwind: demoAddress("b1d2"),
  taxVault: demoAddress("7a7a"),
};

export { MAX_BATCH_SIZE };
export const MAX_WITHHOLDING_BPS = 5_000;
export const BPS_DENOMINATOR = 10_000;

export function clampWithholding(bps: number): number {
  return bps > MAX_WITHHOLDING_BPS ? MAX_WITHHOLDING_BPS : bps;
}

/** Mirrors the on-chain homomorphic arithmetic: floor(gross * bps / 10_000). */
export function computeWithheld(gross: bigint, bps: number): bigint {
  return (gross * BigInt(clampWithholding(bps))) / BigInt(BPS_DENOMINATOR);
}

export interface Employee {
  address: Address;
  label: string;
  base: bigint;
  bps: number;
  claimable: bigint;
  active: boolean;
}

export interface Payslip {
  gross: bigint;
  withheld: bigint;
  net: bigint;
}

export interface AuditorGrant {
  granted: boolean;
  revoked: boolean;
  validUntil: number;
}

export interface Batch {
  epoch: number;
  totalGross: bigint;
  totalWithheld: bigint;
  rawGross: bigint;
  rawWithheld: bigint;
  isSolvent: boolean;
  requested: boolean;
  attested: boolean;
  attestedSolvent: boolean | null;
  auditor: AuditorGrant | null;
  payslipAuditors: Address[];
}

export interface Rfp {
  id: number;
  title: string;
  maxBudget: bigint;
  bids: { vendor: Address; amount: bigint }[];
  winner: Address | null;
  escrow: bigint;
  awardOk: boolean;
  awarded: boolean;
  settled: boolean;
}

export type Tone = "info" | "success" | "warn" | "error";

export interface LedgerEntry {
  id: number;
  at: string;
  text: string;
  tone: Tone;
}

export interface WalkthroughState {
  /** Public USDCMock balance of the demo CFO wallet. */
  underlying: bigint;
  /** Shielded cUSDCMock balance of the demo CFO wallet. */
  wallet: bigint;
  treasury: bigint;
  withheldReserve: bigint;
  epochCount: number;
  employees: Employee[];
  batches: Batch[];
  payslips: Record<string, Payslip>;
  rfps: Rfp[];
  rfpCount: number;
  nextLogId: number;
  log: LedgerEntry[];
}

const payslipKey = (epoch: number, employee: Address) => `${epoch}:${employee.toLowerCase()}`;

const clock = () =>
  new Date(Date.now()).toISOString().replace("T", " ").slice(11, 19);

function appendLog(state: WalkthroughState, text: string, tone: Tone): Pick<WalkthroughState, "nextLogId" | "log"> {
  const next: LedgerEntry = { id: state.nextLogId, at: clock(), text, tone };
  return { nextLogId: state.nextLogId + 1, log: [next, ...state.log].slice(0, 60) };
}

export const initialWalkthrough: WalkthroughState = {
  underlying: 0n,
  wallet: 0n,
  treasury: 0n,
  withheldReserve: 0n,
  epochCount: 0,
  employees: [
    { address: DEMO.ada, label: "Ada Okonkwo · Senior Engineer", base: 4_200_000_000n, bps: 1_800, claimable: 0n, active: true },
    { address: DEMO.niko, label: "Niko Petrov · Data Engineer", base: 3_100_000_000n, bps: 5_500, claimable: 0n, active: true },
  ],
  batches: [],
  payslips: {},
  rfps: [],
  rfpCount: 0,
  nextLogId: 1,
  log: [
    {
      id: 0,
      at: clock(),
      text: "Walkthrough armed. Salaries, bids and balances start sealed; nothing here leaves the browser.",
      tone: "info",
    },
  ],
};

export type WalkthroughAction =
  | { type: "mintUnderlying"; amount: bigint }
  | { type: "wrap"; amount: bigint }
  | { type: "fund"; amount: bigint }
  | { type: "withdraw"; amount: bigint }
  | { type: "upsertEmployee"; address: Address; label: string; base: bigint; bps: number }
  | { type: "deactivate"; address: Address }
  | { type: "payroll"; bonuses: { address: Address; amount: bigint }[] }
  | { type: "claim"; address: Address; amount: bigint | "all" }
  | { type: "releaseReserve" }
  | { type: "createRfp"; title: string; maxBudget: bigint }
  | { type: "bid"; rfpId: number; vendor: Address; amount: bigint }
  | { type: "award"; rfpId: number; winner: Address }
  | { type: "settle"; rfpId: number }
  | { type: "grantBatchAuditor"; epoch: number; validUntil: number }
  | { type: "revokeBatchAuditor"; epoch: number }
  | { type: "grantPayslipAuditor"; epoch: number; employee: Address }
  | { type: "requestAttestation"; epoch: number }
  | { type: "verifyAttestation"; epoch: number }
  | { type: "reset" };

/**
 * Offline mirror of `VeilBooks.sol`. The arithmetic and the branchless failure paths are
 * implemented exactly as the contract performs them, so the walkthrough demonstrates the
 * real invariants (returned transfer amount, `FHE.select` gating, withholding clamp)
 * rather than a look-alike animation.
 */
export function walkthroughReducer(state: WalkthroughState, action: WalkthroughAction): WalkthroughState {
  switch (action.type) {
    case "reset":
      return { ...initialWalkthrough, ...appendLog(initialWalkthrough, "Walkthrough reset to a clean ledger.", "info") };

    case "mintUnderlying": {
      const underlying = state.underlying + action.amount;
      return {
        ...state,
        underlying,
        ...appendLog(
          state,
          `Faucet minted ${formatUnits6(action.amount)} USDCMock publicly. This step is visible on the explorer by design.`,
          "success",
        ),
      };
    }

    case "wrap": {
      if (action.amount > state.underlying) {
        return {
          ...state,
          ...appendLog(state, "Approval or balance short: the wrapper reverts here, because the public leg is a plain ERC-20.", "error"),
        };
      }
      const wallet = state.wallet + action.amount;
      return {
        ...state,
        underlying: state.underlying - action.amount,
        wallet,
        ...appendLog(
          state,
          `wrap turned ${formatUnits6(action.amount)} USDCMock into cUSDCMock. The resulting balance handle is encrypted; only the wallet that owns it can decrypt it.`,
          "success",
        ),
      };
    }

    case "fund": {
      if (action.amount <= 0n) {
        return { ...state, ...appendLog(state, "Funding needs a positive amount; the token would return 0.", "warn") };
      }
      const transferred = state.wallet >= action.amount ? action.amount : 0n;
      const treasury = state.treasury + transferred;
      return {
        ...state,
        wallet: state.wallet - transferred,
        treasury,
        ...appendLog(
          state,
          transferred === 0n
            ? "fundTreasury requested more than the shielded balance: the ERC-7984 token returned a zero transfer and the treasury was credited 0, never the requested amount."
            : `fundTreasury pulled ${formatUnits6(transferred)} cUSDC and credited the returned transfer amount. Treasury ${formatUnits6(treasury)}.`,
          transferred === 0n ? "warn" : "success",
        ),
      };
    }

    case "withdraw": {
      const sufficient = state.treasury >= action.amount;
      const sent = sufficient ? action.amount : 0n;
      const treasury = state.treasury - sent;
      return {
        ...state,
        treasury,
        wallet: state.wallet + sent,
        ...appendLog(
          state,
          sufficient
            ? `withdrawTreasury released ${formatUnits6(sent)} cUSDC. Treasury ${formatUnits6(treasury)}.`
            : "withdrawTreasury exceeded the treasury: FHE.select kept the payout at 0 and did not revert, so insufficiency is not observable.",
          sufficient ? "success" : "warn",
        ),
      };
    }

    case "upsertEmployee": {
      const existing = state.employees.find((employee) => employee.address === action.address);
      const bps = clampWithholding(action.bps);
      const clamped = action.bps > MAX_WITHHOLDING_BPS;
      const employees = existing
        ? state.employees.map((employee) =>
            employee.address === action.address
              ? { ...employee, label: action.label, base: action.base, bps, active: true }
              : employee,
          )
        : [
            ...state.employees,
            { address: action.address, label: action.label, base: action.base, bps, claimable: 0n, active: true },
          ];
      return {
        ...state,
        employees,
        ...appendLog(
          state,
          `upsertEmployee stored an encrypted salary of ${formatUnits6(action.base)} with ${(bps / 100).toFixed(2)}% withholding${
            clamped ? ` (requested ${(action.bps / 100).toFixed(2)}%, clamped to 50.00% on ciphertext)` : ""
          }.`,
          "success",
        ),
      };
    }

    case "deactivate": {
      return {
        ...state,
        employees: state.employees.map((employee) =>
          employee.address === action.address ? { ...employee, active: false } : employee,
        ),
        ...appendLog(state, "deactivateEmployee flagged the record inactive; claimable stays untouched.", "info"),
      };
    }

    case "payroll": {
      const active = state.employees.filter((employee) => employee.active);
      if (active.length === 0) {
        return { ...state, ...appendLog(state, "No active employees in this batch.", "warn") };
      }
      if (active.length > MAX_BATCH_SIZE) {
        return { ...state, ...appendLog(state, "Batch exceeds the 5-employee ceiling.", "error") };
      }

      const bonusFor = (address: Address) =>
        action.bonuses.find((bonus) => bonus.address === address)?.amount ?? 0n;

      let rawGross = 0n;
      let rawWithheld = 0n;
      const computed = active.map((employee) => {
        const gross = employee.base + bonusFor(employee.address);
        const withheld = computeWithheld(gross, employee.bps);
        rawGross += gross;
        rawWithheld += withheld;
        return { employee, gross, withheld, net: gross - withheld };
      });

      const isSolvent = state.treasury >= rawGross;
      const settledGross = isSolvent ? rawGross : 0n;
      const settledWithheld = isSolvent ? rawWithheld : 0n;
      const treasury = state.treasury - settledGross;
      const withheldReserve = state.withheldReserve + settledWithheld;

      const payslips = { ...state.payslips };
      const employees = state.employees.map((employee) => {
        const row = computed.find((item) => item.employee.address === employee.address);
        if (!row) return employee;
        payslips[payslipKey(state.epochCount, employee.address)] = isSolvent
          ? { gross: row.gross, withheld: row.withheld, net: row.net }
          : { gross: 0n, withheld: 0n, net: 0n };
        return { ...employee, claimable: employee.claimable + (isSolvent ? row.net : 0n) };
      });

      const batch: Batch = {
        epoch: state.epochCount,
        totalGross: settledGross,
        totalWithheld: settledWithheld,
        rawGross,
        rawWithheld,
        isSolvent,
        requested: false,
        attested: false,
        attestedSolvent: null,
        auditor: null,
        payslipAuditors: [],
      };

      return {
        ...state,
        treasury,
        withheldReserve,
        employees,
        payslips,
        batches: [...state.batches, batch],
        epochCount: state.epochCount + 1,
        ...appendLog(
          state,
          isSolvent
            ? `Epoch ${batch.epoch} settled: gross ${formatUnits6(settledGross)}, withheld ${formatUnits6(settledWithheld)}, net ${formatUnits6(settledGross - settledWithheld)}. Treasury ${formatUnits6(treasury)}.`
            : `Epoch ${batch.epoch} was insolvent. isSolvent=false zeroed totals, treasury, reserve and every payslip with no revert.`,
          isSolvent ? "success" : "warn",
        ),
      };
    }

    case "claim": {
      const employee = state.employees.find((item) => item.address === action.address);
      if (!employee) return { ...state, ...appendLog(state, "Unknown employee.", "error") };
      const requested = action.amount === "all" ? employee.claimable : action.amount;
      const enough = employee.claimable >= requested;
      const sent = enough ? requested : 0n;
      const claimable = employee.claimable - sent;
      return {
        ...state,
        employees: state.employees.map((item) =>
          item.address === action.address ? { ...item, claimable } : item,
        ),
        ...appendLog(
          state,
          enough
            ? `claimSalary transferred ${formatUnits6(sent)} cUSDC. Remaining claimable ${formatUnits6(claimable)}.`
            : `Claim above the encrypted balance transferred 0 and kept ${formatUnits6(claimable)} claimable — no revert, no balance probe.`,
          enough ? "success" : "warn",
        ),
      };
    }

    case "releaseReserve": {
      const released = state.withheldReserve;
      return {
        ...state,
        withheldReserve: 0n,
        ...appendLog(
          state,
          `releaseWithheldReserve moved ${formatUnits6(released)} cUSDC to the tax vault and reset the reserve to encrypted zero.`,
          "success",
        ),
      };
    }

    case "createRfp": {
      const id = state.rfpCount + 1;
      const rfp: Rfp = {
        id,
        title: action.title,
        maxBudget: action.maxBudget,
        bids: [],
        winner: null,
        escrow: 0n,
        awardOk: false,
        awarded: false,
        settled: false,
      };
      return {
        ...state,
        rfpCount: id,
        rfps: [...state.rfps, rfp],
        ...appendLog(state, `Sealed RFP #${id} opened with an encrypted ceiling of ${formatUnits6(action.maxBudget)}.`, "success"),
      };
    }

    case "bid": {
      const rfp = state.rfps.find((item) => item.id === action.rfpId);
      if (!rfp) return { ...state, ...appendLog(state, "Unknown RFP.", "error") };
      if (rfp.awarded) return { ...state, ...appendLog(state, "RFP already awarded (RFPAwarded).", "error") };
      if (rfp.bids.some((bid) => bid.vendor === action.vendor)) {
        return { ...state, ...appendLog(state, "Vendor already submitted a bid (DuplicateBid).", "error") };
      }
      return {
        ...state,
        rfps: state.rfps.map((item) =>
          item.id === action.rfpId
            ? { ...item, bids: [...item.bids, { vendor: action.vendor, amount: action.amount }] }
            : item,
        ),
        ...appendLog(state, `Vendor submitted a sealed bid to RFP #${action.rfpId}; the amount stays unreadable to the CFO.`, "success"),
      };
    }

    case "award": {
      const rfp = state.rfps.find((item) => item.id === action.rfpId);
      if (!rfp) return { ...state, ...appendLog(state, "Unknown RFP.", "error") };
      if (rfp.awarded) return { ...state, ...appendLog(state, "RFP already awarded (RFPAwarded).", "error") };
      if (rfp.settled) return { ...state, ...appendLog(state, "RFP already settled (AlreadySettled).", "error") };
      const bid = rfp.bids.find((item) => item.vendor === action.winner);
      if (!bid) return { ...state, ...appendLog(state, "That vendor has no sealed bid on this RFP.", "error") };

      const withinBudget = bid.amount <= rfp.maxBudget;
      const solvent = state.treasury >= bid.amount;
      const awardOk = withinBudget && solvent;
      const escrow = awardOk ? bid.amount : 0n;
      return {
        ...state,
        treasury: state.treasury - escrow,
        rfps: state.rfps.map((item) =>
          item.id === action.rfpId
            ? { ...item, winner: action.winner, escrow, awardOk, awarded: true }
            : item,
        ),
        ...appendLog(
          state,
          awardOk
            ? `RFP #${rfp.id} awarded; ${formatUnits6(escrow)} reserved in escrow.`
            : `RFP #${rfp.id} award failed the encrypted check (within budget AND treasury). Escrow reserved 0, no revert.`,
          awardOk ? "success" : "warn",
        ),
      };
    }

    case "settle": {
      const rfp = state.rfps.find((item) => item.id === action.rfpId);
      if (!rfp) return { ...state, ...appendLog(state, "Unknown RFP.", "error") };
      if (!rfp.awarded) return { ...state, ...appendLog(state, "Escrow can only settle after an award.", "error") };
      if (rfp.settled) return { ...state, ...appendLog(state, "Escrow already settled (AlreadySettled).", "error") };
      const sent = rfp.escrow;
      return {
        ...state,
        rfps: state.rfps.map((item) =>
          item.id === action.rfpId ? { ...item, escrow: 0n, settled: true } : item,
        ),
        ...appendLog(state, `settleVendorEscrow paid ${formatUnits6(sent)} cUSDC to the winner.`, "success"),
      };
    }

    case "grantBatchAuditor": {
      return {
        ...state,
        batches: state.batches.map((batch) =>
          batch.epoch === action.epoch
            ? { ...batch, auditor: { granted: true, revoked: false, validUntil: action.validUntil } }
            : batch,
        ),
        ...appendLog(
          state,
          `Auditor granted ACL access to epoch ${action.epoch} totals and solvency flag. Treasury and payslips stay outside the grant.`,
          "success",
        ),
      };
    }

    case "revokeBatchAuditor": {
      return {
        ...state,
        batches: state.batches.map((batch) =>
          batch.epoch === action.epoch && batch.auditor
            ? { ...batch, auditor: { ...batch.auditor, revoked: true } }
            : batch,
        ),
        ...appendLog(
          state,
          `Revocation recorded for epoch ${action.epoch}. Existing handle grants persist until the next epoch rotates handles — the registry says revoked, the ACL does not.`,
          "warn",
        ),
      };
    }

    case "grantPayslipAuditor": {
      return {
        ...state,
        batches: state.batches.map((batch) =>
          batch.epoch === action.epoch && !batch.payslipAuditors.includes(action.employee)
            ? { ...batch, payslipAuditors: [...batch.payslipAuditors, action.employee] }
            : batch,
        ),
        ...appendLog(
          state,
          `Employee disclosed their epoch ${action.epoch} payslip to the auditor. Other employees' payslips stay sealed.`,
          "success",
        ),
      };
    }

    case "requestAttestation": {
      return {
        ...state,
        batches: state.batches.map((batch) =>
          batch.epoch === action.epoch ? { ...batch, requested: true } : batch,
        ),
        ...appendLog(
          state,
          `Epoch ${action.epoch} solvency flag marked publicly decryptable. Amount handles remain private.`,
          "info",
        ),
      };
    }

    case "verifyAttestation": {
      const batch = state.batches.find((item) => item.epoch === action.epoch);
      if (!batch) return { ...state, ...appendLog(state, "Unknown epoch.", "error") };
      if (!batch.requested) {
        return { ...state, ...appendLog(state, "Refusing an attestation that was never requested.", "error") };
      }
      if (batch.attested) {
        return { ...state, ...appendLog(state, "That proof was already consumed; replays are rejected.", "error") };
      }
      return {
        ...state,
        batches: state.batches.map((item) =>
          item.epoch === action.epoch
            ? { ...item, attested: true, attestedSolvent: item.isSolvent }
            : item,
        ),
        ...appendLog(
          state,
          `KMS signature verified. Epoch ${action.epoch} attested solvent=${batch.isSolvent}; replay is now blocked.`,
          "success",
        ),
      };
    }

    default:
      return state;
  }
}

export function payslipOf(state: WalkthroughState, epoch: number, employee: Address): Payslip | null {
  return state.payslips[payslipKey(epoch, employee)] ?? null;
}
