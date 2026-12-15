// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {
    FHE,
    ebool,
    euint16,
    euint64,
    externalEuint16,
    externalEuint64
} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IConfidentialERC7984} from "./interfaces/IVeilBooksToken.sol";

/// @title VeilBooks
/// @notice Confidential corporate treasury, encrypted batch payroll, sealed-bid vendor escrow
///         and selective-disclosure compliance on top of real ERC-7984 token custody.
contract VeilBooks is ZamaMultiChainConfig, ReentrancyGuard {
    /// @dev 5 employees fits comfortably inside BSC Testnet FHEVM 20M HCU/tx and 5M depth limits.
    uint256 public constant MAX_BATCH_SIZE = 5;
    uint16 public constant MAX_WITHHOLDING_BPS = 5000;
    uint64 public constant BPS_DENOMINATOR = 10_000;
    /// @dev Safe upper bound so `gross * withholdingBps` can never wrap `euint64`.
    uint64 public constant MAX_SAFE_GROSS = type(uint64).max / MAX_WITHHOLDING_BPS;

    IConfidentialERC7984 public immutable confidentialToken;

    struct Organization {
        address cfo;
        address defaultAuditor;
        string name;
        euint64 treasury;
        euint64 withheldReserve;
        uint256 epochCount;
        bool exists;
    }

    struct Employee {
        euint64 baseSalary;
        euint16 withholdingBps;
        euint64 claimable;
        bool active;
        bool exists;
    }

    struct BatchRecord {
        euint64 totalGross;
        euint64 totalWithheld;
        ebool isSolvent;
        uint64 createdAt;
        bool solvencyRequested;
        bool solvencyAttested;
        bool attestedSolvent;
    }

    struct PayslipRecord {
        euint64 gross;
        euint64 withheld;
        euint64 net;
    }

    struct AuditorPermission {
        bool granted;
        bool revoked;
        uint64 validUntil;
    }

    struct SealedRFP {
        uint256 orgId;
        string title;
        euint64 maxBudget;
        address winner;
        euint64 winningBid;
        euint64 escrow;
        ebool awardOk;
        bool exists;
        bool awarded;
        bool settled;
    }

    mapping(uint256 => Organization) private _orgs;
    mapping(uint256 => mapping(address => Employee)) private _employees;
    mapping(uint256 => address[]) private _employeeList;

    mapping(uint256 => mapping(uint256 => BatchRecord)) private _batches;
    mapping(uint256 => mapping(uint256 => mapping(address => PayslipRecord))) private _payslips;

    mapping(uint256 => mapping(uint256 => mapping(address => AuditorPermission))) private _batchAuditors;
    mapping(uint256 => mapping(uint256 => mapping(address => mapping(address => AuditorPermission))))
        private _payslipAuditors;

    mapping(uint256 => SealedRFP) private _rfps;
    mapping(uint256 => mapping(address => euint64)) private _bids;
    mapping(uint256 => mapping(address => bool)) private _hasBid;

    uint256 public orgCount;
    uint256 public rfpCount;

    event OrgCreated(uint256 indexed orgId, address indexed cfo, address indexed defaultAuditor, string name);
    event TreasuryFunded(uint256 indexed orgId, address indexed funder, euint64 transferredHandle);
    event TreasuryWithdrawn(uint256 indexed orgId, address indexed cfo, euint64 transferredHandle);
    event EmployeeUpserted(uint256 indexed orgId, address indexed employee, bool active);
    event EmployeeDeactivated(uint256 indexed orgId, address indexed employee);
    event PayrollBatchExecuted(
        uint256 indexed orgId,
        uint256 indexed epoch,
        uint256 employeeCount,
        euint64 totalGrossHandle,
        euint64 totalWithheldHandle,
        ebool isSolventHandle
    );
    event SalaryClaimed(uint256 indexed orgId, address indexed employee, euint64 transferredHandle);
    event WithheldReserveReleased(uint256 indexed orgId, address indexed taxVault, euint64 transferredHandle);
    event SealedRFPCreated(uint256 indexed rfpId, uint256 indexed orgId, string title, euint64 maxBudgetHandle);
    event SealedBidSubmitted(uint256 indexed rfpId, address indexed vendor, euint64 bidHandle);
    event SealedRFPAwarded(uint256 indexed rfpId, address indexed winner, ebool awardOkHandle, euint64 escrowHandle);
    event VendorEscrowSettled(uint256 indexed rfpId, address indexed winner, euint64 transferredHandle);
    event BatchAuditorAccessGranted(uint256 indexed orgId, uint256 indexed epoch, address indexed auditor, uint64 validUntil);
    event BatchAuditorAccessRevoked(uint256 indexed orgId, uint256 indexed epoch, address indexed auditor);
    event PayslipAuditorAccessGranted(
        uint256 indexed orgId, uint256 indexed epoch, address indexed auditor, address employee
    );
    event SolvencyAttestationRequested(uint256 indexed orgId, uint256 indexed epoch, ebool isSolventHandle);
    event SolvencyAttested(uint256 indexed orgId, uint256 indexed epoch, bool isSolvent, ebool isSolventHandle);

    error NotOrgCFO();
    error OrgNotFound();
    error InvalidAuditor();
    error InvalidEmployee();
    error InvalidBatchSize();
    error InvalidInputLength();
    error InvalidOrgName();
    error InvalidRFP();
    error RFPAwarded();
    error RFPSettled();
    error RFPAwardRequired();
    error EmployeeInactive();
    error DuplicateEmployee();
    error DuplicateBid();
    error InvalidEpoch();
    error EmployeeNotFound();
    error BidNotFound();
    error AlreadyAttested();
    error AttestationNotRequested();
    error AlreadySettled();
    error InvalidRecipient();

    constructor(address confidentialToken_) {
        if (confidentialToken_ == address(0)) revert InvalidRecipient();
        confidentialToken = IConfidentialERC7984(confidentialToken_);
    }

    modifier onlyOrgCFO(uint256 orgId) {
        if (!_orgs[orgId].exists) revert OrgNotFound();
        if (_orgs[orgId].cfo != msg.sender) revert NotOrgCFO();
        _;
    }

    // -------------------------------------------------------------------------
    // Organization & Treasury
    // -------------------------------------------------------------------------

    function createOrg(string calldata name, address defaultAuditor) external returns (uint256 orgId) {
        if (bytes(name).length == 0) revert InvalidOrgName();
        orgId = ++orgCount;

        euint64 zero = FHE.asEuint64(0);
        FHE.allowThis(zero);
        FHE.allow(zero, msg.sender);

        euint64 zeroReserve = FHE.asEuint64(0);
        FHE.allowThis(zeroReserve);
        FHE.allow(zeroReserve, msg.sender);

        Organization storage org = _orgs[orgId];
        org.cfo = msg.sender;
        org.defaultAuditor = defaultAuditor;
        org.name = name;
        org.treasury = zero;
        org.withheldReserve = zeroReserve;
        org.exists = true;

        // FHE ACL calls are trusted protocol calls, not attacker-controlled reentrancy vectors.
        // forge-lint: disable-next-line(reentrancy-events)
        emit OrgCreated(orgId, msg.sender, defaultAuditor, name);
    }

    function fundTreasury(uint256 orgId, externalEuint64 encAmount, bytes calldata inputProof) external nonReentrant {
        Organization storage org = _orgs[orgId];
        if (!org.exists) revert OrgNotFound();

        euint64 requested = FHE.fromExternal(encAmount, inputProof);
        // The token contract must be able to consume the handle transiently in this transaction.
        FHE.allowTransient(requested, address(confidentialToken));

        // Custody invariant: pull from msg.sender only and credit the returned transferred amount.
        // The function is nonReentrant; the linter does not model the OpenZeppelin modifier guard.
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 actualTransferred = confidentialToken.confidentialTransferFrom(msg.sender, address(this), requested);

        euint64 candidate = FHE.add(org.treasury, actualTransferred);
        // Clamp theoretical euint64 overflow back to the prior custody balance.
        euint64 updated = FHE.select(FHE.ge(candidate, org.treasury), candidate, org.treasury);
        FHE.allowThis(updated);
        FHE.allow(updated, org.cfo);
        org.treasury = updated;

        // forge-lint: disable-next-line(reentrancy-events)
        emit TreasuryFunded(orgId, msg.sender, actualTransferred);
    }

    function withdrawTreasury(uint256 orgId, externalEuint64 encAmount, bytes calldata inputProof)
        external
        nonReentrant
        onlyOrgCFO(orgId)
    {
        Organization storage org = _orgs[orgId];
        euint64 requested = FHE.fromExternal(encAmount, inputProof);
        euint64 available = org.treasury;

        // Branchless sufficiency check: insufficient withdrawals transfer zero, never revert.
        ebool sufficient = FHE.ge(available, requested);
        euint64 payout = FHE.select(sufficient, requested, FHE.asEuint64(0));

        FHE.allowTransient(payout, address(confidentialToken));
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 sent = confidentialToken.confidentialTransfer(org.cfo, payout);

        euint64 updated = FHE.sub(available, sent);
        FHE.allowThis(updated);
        FHE.allow(updated, org.cfo);
        org.treasury = updated;

        // forge-lint: disable-next-line(reentrancy-events)
        emit TreasuryWithdrawn(orgId, org.cfo, sent);
    }

    // -------------------------------------------------------------------------
    // Employees & Homomorphic Batch Payroll
    // -------------------------------------------------------------------------

    function upsertEmployee(
        uint256 orgId,
        address employee,
        externalEuint64 encBaseSalary,
        bytes calldata baseProof,
        externalEuint16 encWithholdingBps,
        bytes calldata bpsProof
    ) external onlyOrgCFO(orgId) {
        if (employee == address(0)) revert InvalidEmployee();

        euint64 baseSalary = FHE.fromExternal(encBaseSalary, baseProof);
        euint16 requestedBps = FHE.fromExternal(encWithholdingBps, bpsProof);

        // Clamp withholding at 50% without revealing the requested rate.
        ebool withinLimit = FHE.le(requestedBps, MAX_WITHHOLDING_BPS);
        euint16 clampedBps = FHE.select(withinLimit, requestedBps, FHE.asEuint16(MAX_WITHHOLDING_BPS));

        FHE.allowThis(baseSalary);
        FHE.allow(baseSalary, msg.sender);
        FHE.allow(baseSalary, employee);

        FHE.allowThis(clampedBps);
        FHE.allow(clampedBps, msg.sender);
        FHE.allow(clampedBps, employee);

        Employee storage record = _employees[orgId][employee];
        if (!record.exists) {
            euint64 zero = FHE.asEuint64(0);
            FHE.allowThis(zero);
            FHE.allow(zero, msg.sender);
            FHE.allow(zero, employee);
            record.claimable = zero;
            record.exists = true;
            _employeeList[orgId].push(employee);
        }

        // EmployeeUpserted below records the access-relevant identity and active flag for this write.
        // forge-lint: disable-next-line(missing-events-access-control)
        record.baseSalary = baseSalary;
        record.withholdingBps = clampedBps;
        record.active = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit EmployeeUpserted(orgId, employee, true);
    }

    function deactivateEmployee(uint256 orgId, address employee)
        external
        onlyOrgCFO(orgId)
    {
        Employee storage record = _employees[orgId][employee];
        if (!record.exists) revert EmployeeNotFound();
        record.active = false;
        emit EmployeeDeactivated(orgId, employee);
    }

    /// @dev Encrypted batch totals shared between the settlement helpers. Held as a single
    ///      memory pointer so no settlement frame has to keep two handles on the stack.
    struct BatchTotals {
        euint64 totalGross;
        euint64 totalWithheld;
        ebool noOverflow;
    }

    function executePayrollBatch(
        uint256 orgId,
        address[] calldata employees,
        externalEuint64[] calldata encBonuses,
        bytes calldata bonusesProof
    ) external nonReentrant onlyOrgCFO(orgId) returns (uint256 epoch) {
        uint256 count = employees.length;
        if (count == 0 || count > MAX_BATCH_SIZE) revert InvalidBatchSize();
        if (encBonuses.length != count) revert InvalidInputLength();

        // Validate first without reverting inside the loop, then fail fast once after it.
        uint256 validationError = 0;
        for (uint256 i = 0; i < count; ++i) {
            validationError = _batchEntryError(orgId, employees, i);
            if (validationError != 0) break;
        }
        _revertOnBatchError(validationError);

        // One memory record per employee keeps the loop frame to a single pointer instead of
        // three parallel ciphertext arrays; every FHE operation happens in its own call frame.
        PayslipRecord[] memory computed = new PayslipRecord[](count);
        ebool[] memory entryOks = new ebool[](count);
        for (uint256 i = 0; i < count; ++i) {
            (PayslipRecord memory payslip, ebool entryOk) =
                _computePayslip(orgId, employees[i], encBonuses[i], bonusesProof);
            computed[i] = payslip;
            entryOks[i] = entryOk;
        }

        epoch = _settleBatch(orgId, employees, computed, entryOks);
    }

    /// @dev Returns 0 when valid, otherwise a compact error code reverted after the loop.
    function _batchEntryError(uint256 orgId, address[] calldata employees, uint256 index)
        private
        view
        returns (uint256)
    {
        address employee = employees[index];
        if (employee == address(0)) return 1;
        for (uint256 j = 0; j < index; ++j) {
            if (employees[j] == employee) return 2;
        }

        Employee storage record = _employees[orgId][employee];
        if (!record.exists) return 3;
        if (!record.active) return 4;
        return 0;
    }

    function _revertOnBatchError(uint256 code) private pure {
        if (code == 1) revert InvalidEmployee();
        if (code == 2) revert DuplicateEmployee();
        if (code == 3) revert EmployeeNotFound();
        if (code == 4) revert EmployeeInactive();
    }

    /// @dev Computes one employee's encrypted payslip. Deliberately isolated in its own frame so
    ///      the batch loop keeps a small stack footprint under via-ir Yul codegen.
    function _computePayslip(
        uint256 orgId,
        address employee,
        externalEuint64 encBonus,
        bytes calldata bonusesProof
    ) private returns (PayslipRecord memory payslip, ebool entryOk) {
        Employee storage record = _employees[orgId][employee];
        euint64 bonus = FHE.fromExternal(encBonus, bonusesProof);

        euint64 gross = FHE.add(record.baseSalary, bonus);
        ebool sumOk = FHE.ge(gross, record.baseSalary);
        ebool mulOk = FHE.le(gross, FHE.asEuint64(MAX_SAFE_GROSS));
        entryOk = FHE.and(sumOk, mulOk);

        euint64 withheld = FHE.div(FHE.mul(gross, FHE.asEuint64(record.withholdingBps)), BPS_DENOMINATOR);
        payslip = PayslipRecord({gross: gross, withheld: withheld, net: FHE.sub(gross, withheld)});
    }

    function _settleBatch(
        uint256 orgId,
        address[] calldata employees,
        PayslipRecord[] memory computed,
        ebool[] memory entryOks
    ) private returns (uint256 epoch) {
        BatchTotals memory totals = _sumPayslips(computed, entryOks);
        ebool isSolvent = _chargeTreasury(orgId, totals);
        epoch = _recordEpoch(orgId, employees, computed, totals, isSolvent);
    }

    /// @dev Folds the per-employee ciphertexts into the batch totals, tracking every overflow.
    function _sumPayslips(PayslipRecord[] memory computed, ebool[] memory entryOks)
        private
        returns (BatchTotals memory totals)
    {
        totals.totalGross = FHE.asEuint64(0);
        totals.totalWithheld = FHE.asEuint64(0);
        totals.noOverflow = FHE.asEbool(true);

        for (uint256 i = 0; i < computed.length; ++i) {
            totals.noOverflow = FHE.and(totals.noOverflow, entryOks[i]);
            euint64 nextGross = FHE.add(totals.totalGross, computed[i].gross);
            totals.noOverflow = FHE.and(totals.noOverflow, FHE.ge(nextGross, totals.totalGross));
            euint64 nextWithheld = FHE.add(totals.totalWithheld, computed[i].withheld);
            totals.noOverflow = FHE.and(totals.noOverflow, FHE.ge(nextWithheld, totals.totalWithheld));
            totals.totalGross = nextGross;
            totals.totalWithheld = nextWithheld;
        }
    }

    /// @dev Branchless solvency gate over the treasury and the withheld reserve. Rewrites the
    ///      in-memory totals with the gated amounts so every downstream write uses them.
    function _chargeTreasury(uint256 orgId, BatchTotals memory totals) private returns (ebool isSolvent) {
        Organization storage org = _orgs[orgId];
        euint64 treasuryBefore = org.treasury;

        euint64 reserveCandidate = FHE.add(org.withheldReserve, totals.totalWithheld);
        ebool reserveOk = FHE.ge(reserveCandidate, org.withheldReserve);
        isSolvent = FHE.and(FHE.and(totals.noOverflow, reserveOk), FHE.ge(treasuryBefore, totals.totalGross));

        euint64 chargedGross = FHE.select(isSolvent, totals.totalGross, FHE.asEuint64(0));
        euint64 chargedWithheld = FHE.select(isSolvent, totals.totalWithheld, FHE.asEuint64(0));

        euint64 treasuryAfter = FHE.sub(treasuryBefore, chargedGross);
        euint64 reserveAfter = FHE.select(isSolvent, reserveCandidate, org.withheldReserve);

        // The gated totals are persisted in the epoch record, so this contract keeps a durable
        // ACL grant on them; that grant is also what lets an epoch auditor be authorized later.
        FHE.allowThis(chargedGross);
        FHE.allow(chargedGross, org.cfo);
        FHE.allowThis(chargedWithheld);
        FHE.allow(chargedWithheld, org.cfo);

        FHE.allowThis(treasuryAfter);
        FHE.allow(treasuryAfter, org.cfo);
        FHE.allowThis(reserveAfter);
        FHE.allow(reserveAfter, org.cfo);
        FHE.allowThis(isSolvent);
        FHE.allow(isSolvent, org.cfo);

        org.treasury = treasuryAfter;
        org.withheldReserve = reserveAfter;

        totals.totalGross = chargedGross;
        totals.totalWithheld = chargedWithheld;
    }

    function _recordEpoch(
        uint256 orgId,
        address[] calldata employees,
        PayslipRecord[] memory computed,
        BatchTotals memory totals,
        ebool isSolvent
    ) private returns (uint256 epoch) {
        epoch = _orgs[orgId].epochCount;

        for (uint256 i = 0; i < employees.length; ++i) {
            _recordPayslip(orgId, epoch, employees[i], isSolvent, computed[i]);
        }

        _batches[orgId][epoch] = BatchRecord({
            totalGross: totals.totalGross,
            totalWithheld: totals.totalWithheld,
            isSolvent: isSolvent,
            // Timestamps fit in uint64 for the next ~584 billion years.
            // forge-lint: disable-next-line(unsafe-typecast)
            createdAt: uint64(block.timestamp),
            solvencyRequested: false,
            solvencyAttested: false,
            attestedSolvent: false
        });

        _orgs[orgId].epochCount = epoch + 1;

        // forge-lint: disable-next-line(reentrancy-events)
        emit PayrollBatchExecuted(orgId, epoch, employees.length, totals.totalGross, totals.totalWithheld, isSolvent);
    }

    /// @dev Applies the branchless solvency gate to one employee's epoch figures, persists the
    ///      payslip and credits the encrypted claimable balance.
    function _recordPayslip(
        uint256 orgId,
        uint256 epoch,
        address employee,
        ebool isSolvent,
        PayslipRecord memory computed
    ) private {
        address cfo = _orgs[orgId].cfo;
        euint64 zero = FHE.asEuint64(0);

        PayslipRecord memory paid = PayslipRecord({
            gross: FHE.select(isSolvent, computed.gross, zero),
            withheld: FHE.select(isSolvent, computed.withheld, zero),
            net: FHE.select(isSolvent, computed.net, zero)
        });

        FHE.allowThis(paid.gross);
        FHE.allow(paid.gross, cfo);
        FHE.allow(paid.gross, employee);
        FHE.allowThis(paid.withheld);
        FHE.allow(paid.withheld, cfo);
        FHE.allow(paid.withheld, employee);
        FHE.allowThis(paid.net);
        FHE.allow(paid.net, cfo);
        FHE.allow(paid.net, employee);

        _payslips[orgId][epoch][employee] = paid;

        Employee storage record = _employees[orgId][employee];
        euint64 updatedClaimable = FHE.add(record.claimable, paid.net);
        FHE.allowThis(updatedClaimable);
        FHE.allow(updatedClaimable, cfo);
        FHE.allow(updatedClaimable, employee);
        record.claimable = updatedClaimable;
    }

    function claimSalary(uint256 orgId, externalEuint64 encAmount, bytes calldata inputProof)
        external
        nonReentrant
    {
        if (!_orgs[orgId].exists) revert OrgNotFound();
        Employee storage record = _employees[orgId][msg.sender];
        if (!record.exists) revert EmployeeNotFound();

        euint64 requested = FHE.fromExternal(encAmount, inputProof);
        euint64 claimableBefore = record.claimable;

        // Branchless partial claim: over-requests transfer zero instead of reverting.
        ebool enough = FHE.ge(claimableBefore, requested);
        euint64 payout = FHE.select(enough, requested, FHE.asEuint64(0));

        FHE.allowTransient(payout, address(confidentialToken));
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 sent = confidentialToken.confidentialTransfer(msg.sender, payout);

        euint64 remaining = FHE.sub(claimableBefore, sent);
        FHE.allowThis(remaining);
        FHE.allow(remaining, msg.sender);
        FHE.allow(remaining, _orgs[orgId].cfo);
        record.claimable = remaining;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SalaryClaimed(orgId, msg.sender, sent);
    }

    function claimAllSalary(uint256 orgId) external nonReentrant {
        if (!_orgs[orgId].exists) revert OrgNotFound();
        Employee storage record = _employees[orgId][msg.sender];
        if (!record.exists) revert EmployeeNotFound();

        euint64 payout = record.claimable;
        FHE.allowTransient(payout, address(confidentialToken));
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 sent = confidentialToken.confidentialTransfer(msg.sender, payout);

        euint64 remaining = FHE.sub(payout, sent);
        FHE.allowThis(remaining);
        FHE.allow(remaining, msg.sender);
        FHE.allow(remaining, _orgs[orgId].cfo);
        record.claimable = remaining;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SalaryClaimed(orgId, msg.sender, sent);
    }

    function releaseWithheldReserve(uint256 orgId, address taxVault)
        external
        nonReentrant
        onlyOrgCFO(orgId)
    {
        if (taxVault == address(0)) revert InvalidRecipient();

        Organization storage org = _orgs[orgId];
        euint64 reserve = org.withheldReserve;
        FHE.allowTransient(reserve, address(confidentialToken));
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 sent = confidentialToken.confidentialTransfer(taxVault, reserve);

        euint64 remaining = FHE.sub(reserve, sent);
        FHE.allowThis(remaining);
        FHE.allow(remaining, org.cfo);
        org.withheldReserve = remaining;

        // forge-lint: disable-next-line(reentrancy-events)
        emit WithheldReserveReleased(orgId, taxVault, sent);
    }

    // -------------------------------------------------------------------------
    // Sealed-Bid Contractor RFP Escrow
    // -------------------------------------------------------------------------

    function createSealedRFP(uint256 orgId, string calldata title, externalEuint64 encMaxBudget, bytes calldata inputProof)
        external
        onlyOrgCFO(orgId)
        returns (uint256 rfpId)
    {
        if (bytes(title).length == 0) revert InvalidRFP();
        euint64 maxBudget = FHE.fromExternal(encMaxBudget, inputProof);
        FHE.allowThis(maxBudget);
        FHE.allow(maxBudget, msg.sender);

        rfpId = ++rfpCount;
        SealedRFP storage rfp = _rfps[rfpId];
        rfp.orgId = orgId;
        rfp.title = title;
        rfp.maxBudget = maxBudget;
        rfp.exists = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SealedRFPCreated(rfpId, orgId, title, maxBudget);
    }

    function submitSealedBid(uint256 rfpId, externalEuint64 encBid, bytes calldata inputProof) external {
        SealedRFP storage rfp = _rfps[rfpId];
        if (!rfp.exists) revert InvalidRFP();
        if (rfp.awarded) revert RFPAwarded();
        if (_hasBid[rfpId][msg.sender]) revert DuplicateBid();

        euint64 bid = FHE.fromExternal(encBid, inputProof);
        FHE.allowThis(bid);
        FHE.allow(bid, msg.sender);

        _bids[rfpId][msg.sender] = bid;
        _hasBid[rfpId][msg.sender] = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SealedBidSubmitted(rfpId, msg.sender, bid);
    }

    function awardSealedRFP(uint256 rfpId, address winner) external nonReentrant {
        SealedRFP storage rfp = _rfps[rfpId];
        if (!rfp.exists) revert InvalidRFP();
        if (!_hasBid[rfpId][winner]) revert BidNotFound();

        Organization storage org = _orgs[rfp.orgId];
        if (org.cfo != msg.sender) revert NotOrgCFO();
        if (rfp.awarded) revert RFPAwarded();

        euint64 bid = _bids[rfpId][winner];
        euint64 treasuryBefore = org.treasury;

        ebool withinBudget = FHE.le(bid, rfp.maxBudget);
        ebool solvent = FHE.ge(treasuryBefore, bid);
        ebool ok = FHE.and(withinBudget, solvent);

        euint64 escrow = FHE.select(ok, bid, FHE.asEuint64(0));
        euint64 treasuryAfter = FHE.sub(treasuryBefore, escrow);

        FHE.allowThis(treasuryAfter);
        FHE.allow(treasuryAfter, org.cfo);
        org.treasury = treasuryAfter;

        FHE.allowThis(escrow);
        FHE.allow(escrow, org.cfo);
        FHE.allow(escrow, winner);

        FHE.allowThis(bid);
        FHE.allow(bid, org.cfo);
        FHE.allow(bid, winner);

        FHE.allowThis(ok);
        FHE.allow(ok, org.cfo);

        rfp.winner = winner;
        rfp.winningBid = bid;
        rfp.escrow = escrow;
        rfp.awardOk = ok;
        rfp.awarded = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SealedRFPAwarded(rfpId, winner, ok, escrow);
    }

    function settleVendorEscrow(uint256 rfpId) external nonReentrant {
        SealedRFP storage rfp = _rfps[rfpId];
        if (!rfp.exists) revert InvalidRFP();
        Organization storage org = _orgs[rfp.orgId];
        if (org.cfo != msg.sender) revert NotOrgCFO();
        if (!rfp.awarded) revert RFPAwardRequired();
        if (rfp.settled) revert AlreadySettled();

        euint64 escrowBefore = rfp.escrow;
        FHE.allowTransient(escrowBefore, address(confidentialToken));
        // forge-lint: disable-next-line(reentrancy-no-eth)
        euint64 sent = confidentialToken.confidentialTransfer(rfp.winner, escrowBefore);

        euint64 remaining = FHE.sub(escrowBefore, sent);
        FHE.allowThis(remaining);
        FHE.allow(remaining, org.cfo);
        FHE.allow(remaining, rfp.winner);
        rfp.escrow = remaining;
        rfp.settled = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit VendorEscrowSettled(rfpId, rfp.winner, sent);
    }

    // -------------------------------------------------------------------------
    // Selective Visibility & Verifiable Solvency Attestation
    // -------------------------------------------------------------------------

    function grantBatchAuditorAccess(uint256 orgId, uint256 epoch, address auditor, uint64 validUntil)
        external
        onlyOrgCFO(orgId)
    {
        if (auditor == address(0)) revert InvalidAuditor();
        if (epoch >= _orgs[orgId].epochCount) revert InvalidEpoch();
        // Expiry is a coarse human-time window; one-block validator drift is acceptable.
        // forge-lint: disable-next-line(block-timestamp)
        if (validUntil <= block.timestamp) revert InvalidAuditor();

        BatchRecord storage batch = _batches[orgId][epoch];
        FHE.allow(batch.totalGross, auditor);
        FHE.allow(batch.totalWithheld, auditor);
        FHE.allow(batch.isSolvent, auditor);

        _batchAuditors[orgId][epoch][auditor] =
            AuditorPermission({granted: true, revoked: false, validUntil: validUntil});

        // forge-lint: disable-next-line(reentrancy-events)
        emit BatchAuditorAccessGranted(orgId, epoch, auditor, validUntil);
    }

    /// @notice Revokes the on-chain audit authorization record (read by off-chain consumers) for an epoch.
    /// @dev FHEVM ACL grants cannot be clawed back for an immutable ciphertext handle; the
    ///      permission registry records revocation and access rotates on the next epoch's fresh handles.
    function revokeBatchAuditorAccess(uint256 orgId, uint256 epoch, address auditor)
        external
        onlyOrgCFO(orgId)
    {
        if (auditor == address(0)) revert InvalidAuditor();
        if (epoch >= _orgs[orgId].epochCount) revert InvalidEpoch();

        AuditorPermission storage permission = _batchAuditors[orgId][epoch][auditor];
        if (!permission.granted) revert InvalidAuditor();
        permission.revoked = true;

        emit BatchAuditorAccessRevoked(orgId, epoch, auditor);
    }

    function grantPayslipAuditorAccess(uint256 orgId, uint256 epoch, address auditor) external {
        if (!_orgs[orgId].exists) revert OrgNotFound();
        if (auditor == address(0) || auditor == msg.sender) revert InvalidAuditor();
        if (epoch >= _orgs[orgId].epochCount) revert InvalidEpoch();
        if (!_employees[orgId][msg.sender].exists) revert EmployeeNotFound();

        PayslipRecord storage payslip = _payslips[orgId][epoch][msg.sender];
        FHE.allow(payslip.gross, auditor);
        FHE.allow(payslip.withheld, auditor);
        FHE.allow(payslip.net, auditor);

        _payslipAuditors[orgId][epoch][msg.sender][auditor] = AuditorPermission({
            granted: true,
            revoked: false,
            validUntil: type(uint64).max
        });

        // forge-lint: disable-next-line(reentrancy-events)
        emit PayslipAuditorAccessGranted(orgId, epoch, auditor, msg.sender);
    }

    function requestPublicSolvencyAttestation(uint256 orgId, uint256 epoch) external onlyOrgCFO(orgId) {
        if (epoch >= _orgs[orgId].epochCount) revert InvalidEpoch();
        BatchRecord storage batch = _batches[orgId][epoch];

        // Only the boolean solvency flag becomes publicly decryptable, never any amount handle.
        FHE.makePubliclyDecryptable(batch.isSolvent);
        batch.solvencyRequested = true;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SolvencyAttestationRequested(orgId, epoch, batch.isSolvent);
    }

    function verifyPublicSolvencyAttestation(
        uint256 orgId,
        uint256 epoch,
        bool clearIsSolvent,
        bytes calldata decryptionProof
    ) external {
        if (!_orgs[orgId].exists) revert OrgNotFound();
        if (epoch >= _orgs[orgId].epochCount) revert InvalidEpoch();

        BatchRecord storage batch = _batches[orgId][epoch];
        if (!batch.solvencyRequested) revert AttestationNotRequested();
        if (batch.solvencyAttested) revert AlreadyAttested();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(batch.isSolvent);
        bytes memory cleartexts = abi.encode(clearIsSolvent);

        FHE.checkSignatures(handles, cleartexts, decryptionProof);

        batch.solvencyAttested = true;
        batch.attestedSolvent = clearIsSolvent;

        // forge-lint: disable-next-line(reentrancy-events)
        emit SolvencyAttested(orgId, epoch, clearIsSolvent, batch.isSolvent);
    }

    // -------------------------------------------------------------------------
    // View Getters
    // -------------------------------------------------------------------------

    function getOrg(uint256 orgId)
        external
        view
        returns (
            address cfo,
            address defaultAuditor,
            string memory name,
            euint64 treasury,
            euint64 withheldReserve,
            uint256 epochCount,
            bool exists
        )
    {
        Organization storage org = _orgs[orgId];
        return (
            org.cfo,
            org.defaultAuditor,
            org.name,
            org.treasury,
            org.withheldReserve,
            org.epochCount,
            org.exists
        );
    }

    function getEmployee(uint256 orgId, address employee)
        external
        view
        returns (euint64 baseSalary, euint16 withholdingBps, euint64 claimable, bool active, bool exists)
    {
        Employee storage record = _employees[orgId][employee];
        return (
            record.baseSalary,
            record.withholdingBps,
            record.claimable,
            record.active,
            record.exists
        );
    }

    function getEmployeeList(uint256 orgId) external view returns (address[] memory) {
        return _employeeList[orgId];
    }

    function getClaimableHandle(uint256 orgId, address employee) external view returns (euint64) {
        return _employees[orgId][employee].claimable;
    }

    function getBatch(uint256 orgId, uint256 epoch)
        external
        view
        returns (
            euint64 totalGross,
            euint64 totalWithheld,
            ebool isSolvent,
            uint64 createdAt,
            bool solvencyRequested,
            bool solvencyAttested,
            bool attestedSolvent
        )
    {
        BatchRecord storage batch = _batches[orgId][epoch];
        return (
            batch.totalGross,
            batch.totalWithheld,
            batch.isSolvent,
            batch.createdAt,
            batch.solvencyRequested,
            batch.solvencyAttested,
            batch.attestedSolvent
        );
    }

    function getPayslip(uint256 orgId, uint256 epoch, address employee)
        external
        view
        returns (euint64 gross, euint64 withheld, euint64 net)
    {
        PayslipRecord storage payslip = _payslips[orgId][epoch][employee];
        return (payslip.gross, payslip.withheld, payslip.net);
    }

    function getRFP(uint256 rfpId)
        external
        view
        returns (
            uint256 orgId,
            string memory title,
            euint64 maxBudget,
            address winner,
            euint64 winningBid,
            euint64 escrow,
            ebool awardOk,
            bool exists,
            bool awarded,
            bool settled
        )
    {
        SealedRFP storage rfp = _rfps[rfpId];
        return (
            rfp.orgId,
            rfp.title,
            rfp.maxBudget,
            rfp.winner,
            rfp.winningBid,
            rfp.escrow,
            rfp.awardOk,
            rfp.exists,
            rfp.awarded,
            rfp.settled
        );
    }

    function getBid(uint256 rfpId, address vendor) external view returns (euint64 bid, bool hasBid) {
        return (_bids[rfpId][vendor], _hasBid[rfpId][vendor]);
    }

    function getBatchAuditorPermission(uint256 orgId, uint256 epoch, address auditor)
        external
        view
        returns (bool granted, bool revoked, uint64 validUntil)
    {
        AuditorPermission storage permission = _batchAuditors[orgId][epoch][auditor];
        return (permission.granted, permission.revoked, permission.validUntil);
    }

    function getPayslipAuditorPermission(uint256 orgId, uint256 epoch, address employee, address auditor)
        external
        view
        returns (bool granted, bool revoked, uint64 validUntil)
    {
        AuditorPermission storage permission = _payslipAuditors[orgId][epoch][employee][auditor];
        return (permission.granted, permission.revoked, permission.validUntil);
    }
}
