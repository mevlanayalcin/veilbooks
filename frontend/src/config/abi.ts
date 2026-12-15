import { parseAbi } from "viem";

/**
 * VeilBooks ABI. Encrypted values (`euint16`, `euint64`, `ebool`) travel as `bytes32`
 * ciphertext handles, and cleared values are only ever produced off-chain by the Zama
 * relayer against the FHEVM ACL.
 */
export const veilBooksAbi = parseAbi([
  "function orgCount() view returns (uint256)",
  "function rfpCount() view returns (uint256)",
  "function createOrg(string name, address defaultAuditor) returns (uint256)",
  "function fundTreasury(uint256 orgId, bytes32 encAmount, bytes inputProof)",
  "function withdrawTreasury(uint256 orgId, bytes32 encAmount, bytes inputProof)",
  "function upsertEmployee(uint256 orgId, address employee, bytes32 encBaseSalary, bytes baseProof, bytes32 encWithholdingBps, bytes bpsProof)",
  "function deactivateEmployee(uint256 orgId, address employee)",
  "function executePayrollBatch(uint256 orgId, address[] employees, bytes32[] encBonuses, bytes bonusesProof) returns (uint256)",
  "function claimSalary(uint256 orgId, bytes32 encAmount, bytes inputProof)",
  "function claimAllSalary(uint256 orgId)",
  "function releaseWithheldReserve(uint256 orgId, address taxVault)",
  "function createSealedRFP(uint256 orgId, string title, bytes32 encMaxBudget, bytes inputProof) returns (uint256)",
  "function submitSealedBid(uint256 rfpId, bytes32 encBid, bytes inputProof)",
  "function awardSealedRFP(uint256 rfpId, address winner)",
  "function settleVendorEscrow(uint256 rfpId)",
  "function grantBatchAuditorAccess(uint256 orgId, uint256 epoch, address auditor, uint64 validUntil)",
  "function revokeBatchAuditorAccess(uint256 orgId, uint256 epoch, address auditor)",
  "function grantPayslipAuditorAccess(uint256 orgId, uint256 epoch, address auditor)",
  "function requestPublicSolvencyAttestation(uint256 orgId, uint256 epoch)",
  "function verifyPublicSolvencyAttestation(uint256 orgId, uint256 epoch, bool clearIsSolvent, bytes decryptionProof)",
  "function getOrg(uint256 orgId) view returns (address cfo, address defaultAuditor, string name, bytes32 treasury, bytes32 withheldReserve, uint256 epochCount, bool exists)",
  "function getEmployee(uint256 orgId, address employee) view returns (bytes32 baseSalary, bytes32 withholdingBps, bytes32 claimable, bool active, bool exists)",
  "function getEmployeeList(uint256 orgId) view returns (address[])",
  "function getClaimableHandle(uint256 orgId, address employee) view returns (bytes32)",
  "function getBatch(uint256 orgId, uint256 epoch) view returns (bytes32 totalGross, bytes32 totalWithheld, bytes32 isSolvent, uint64 createdAt, bool solvencyRequested, bool solvencyAttested, bool attestedSolvent)",
  "function getPayslip(uint256 orgId, uint256 epoch, address employee) view returns (bytes32 gross, bytes32 withheld, bytes32 net)",
  "function getRFP(uint256 rfpId) view returns (uint256 orgId, string title, bytes32 maxBudget, address winner, bytes32 winningBid, bytes32 escrow, bytes32 awardOk, bool exists, bool awarded, bool settled)",
  "function getBid(uint256 rfpId, address vendor) view returns (bytes32 bid, bool hasBid)",
  "function getBatchAuditorPermission(uint256 orgId, uint256 epoch, address auditor) view returns (bool granted, bool revoked, uint64 validUntil)",
  "function getPayslipAuditorPermission(uint256 orgId, uint256 epoch, address employee, address auditor) view returns (bool granted, bool revoked, uint64 validUntil)",
  "event OrgCreated(uint256 indexed orgId, address indexed cfo, address indexed defaultAuditor, string name)",
  "event PayrollBatchExecuted(uint256 indexed orgId, uint256 indexed epoch, uint256 employeeCount, bytes32 totalGrossHandle, bytes32 totalWithheldHandle, bytes32 isSolventHandle)",
  "event SolvencyAttested(uint256 indexed orgId, uint256 indexed epoch, bool isSolvent, bytes32 isSolventHandle)",
  "event BatchAuditorAccessGranted(uint256 indexed orgId, uint256 indexed epoch, address indexed auditor, uint64 validUntil)",
  "event BatchAuditorAccessRevoked(uint256 indexed orgId, uint256 indexed epoch, address indexed auditor)",
]);

/** Public underlying ERC-20 (`USDCMock`, 6 decimals, open faucet). */
export const underlyingAbi = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

/** ERC-7984 confidential wrapper (`cUSDCMock`). */
export const confidentialTokenAbi = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function rate() view returns (uint256)",
  "function underlying() view returns (address)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function setOperator(address operator, uint48 until)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function unwrap(address from, address to, bytes32 encAmount, bytes inputProof) returns (bytes32)",
  "function unwrapAmount(bytes32 unwrapRequestId) view returns (bytes32)",
  "function unwrapRequester(bytes32 unwrapRequestId) view returns (address)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)",
  "event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)",
]);
