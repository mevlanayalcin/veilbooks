import type { Address, Hex } from "viem";

export type OrgTuple = readonly [
  cfo: Address,
  defaultAuditor: Address,
  name: string,
  treasury: Hex,
  withheldReserve: Hex,
  epochCount: bigint,
  exists: boolean,
];

export type EmployeeTuple = readonly [
  baseSalary: Hex,
  withholdingBps: Hex,
  claimable: Hex,
  active: boolean,
  exists: boolean,
];

export type BatchTuple = readonly [
  totalGross: Hex,
  totalWithheld: Hex,
  isSolvent: Hex,
  createdAt: bigint,
  solvencyRequested: boolean,
  solvencyAttested: boolean,
  attestedSolvent: boolean,
];

export type PayslipTuple = readonly [gross: Hex, withheld: Hex, net: Hex];

export type RfpTuple = readonly [
  orgId: bigint,
  title: string,
  maxBudget: Hex,
  winner: Address,
  winningBid: Hex,
  escrow: Hex,
  awardOk: Hex,
  exists: boolean,
  awarded: boolean,
  settled: boolean,
];

export type BidTuple = readonly [bid: Hex, hasBid: boolean];

export type AuditorTuple = readonly [granted: boolean, revoked: boolean, validUntil: bigint];

export const MAX_WITHHOLDING_BPS = 5_000;
export const MAX_BATCH_SIZE = 5;
export const MAX_UINT48 = (1n << 48n) - 1n;
