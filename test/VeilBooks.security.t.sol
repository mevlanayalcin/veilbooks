// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {FHE, ebool, euint64, externalEuint16, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilBooks} from "../src/VeilBooks.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockConfidentialERC7984} from "../src/mocks/MockConfidentialERC7984.sol";

/// @notice Adversarial conservation, multi-org isolation, dual-solvency lifecycle,
///         and 1..5 employee HCU scaling tests against unmodified `src/VeilBooks.sol`.
contract VeilBooksSecurityTest is TestFhevm {
    uint256 internal constant CFO_A_PK = 0x3001;
    uint256 internal constant EMP_A_PK = 0x3002;
    uint256 internal constant VENDOR_A_PK = 0x3003;
    uint256 internal constant CFO_B_PK = 0x3004;
    uint256 internal constant EMP_B_PK = 0x3005;
    uint256 internal constant TAX_PK = 0x3006;
    uint256 internal constant AUDITOR_PK = 0x3007;

    address internal cfoA;
    address internal empA;
    address internal vendorA;
    address internal cfoB;
    address internal empB;
    address internal taxVault;
    address internal auditor;

    MockERC20 internal underlying;
    MockConfidentialERC7984 internal token;
    VeilBooks internal veilbooks;

    function setUp() public override {
        super.setUp();
        cfoA = vm.addr(CFO_A_PK);
        empA = vm.addr(EMP_A_PK);
        vendorA = vm.addr(VENDOR_A_PK);
        cfoB = vm.addr(CFO_B_PK);
        empB = vm.addr(EMP_B_PK);
        taxVault = vm.addr(TAX_PK);
        auditor = vm.addr(AUDITOR_PK);

        underlying = new MockERC20("USDCMock", "USDC", 6);
        token = new MockConfidentialERC7984(underlying, "Confidential USDCMock", "cUSDC");
        veilbooks = new VeilBooks(address(token));
    }

    function _mintAndFund(uint256 orgId, address funder, uint64 amount) internal {
        underlying.mint(funder, amount);
        vm.startPrank(funder);
        underlying.approve(address(token), amount);
        token.wrap(funder, amount);
        token.setOperator(address(veilbooks), type(uint48).max);
        vm.stopPrank();

        (externalEuint64 encAmt, bytes memory proof) = encryptUint64(amount, address(veilbooks), funder);
        vm.prank(funder);
        veilbooks.fundTreasury(orgId, encAmt, proof);
    }

    function _upsert(uint256 orgId, address cfo, address emp, uint64 salary, uint16 bps) internal {
        (externalEuint64 encSal, bytes memory salProof) = encryptUint64(salary, address(veilbooks), cfo);
        (externalEuint16 encBps, bytes memory bpsProof) = encryptUint16(bps, address(veilbooks), cfo);
        vm.prank(cfo);
        veilbooks.upsertEmployee(orgId, emp, encSal, salProof, encBps, bpsProof);
    }

    function _runBatch(uint256 orgId, address cfo, address[] memory emps, uint64[] memory bonuses)
        internal
        returns (uint256 epoch)
    {
        TypedValue[] memory vals = new TypedValue[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            vals[i] = tvUint64(bonuses[i]);
        }
        EncryptedInput memory enc = encryptValues(vals, address(veilbooks), cfo);
        externalEuint64[] memory encBonuses = new externalEuint64[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            encBonuses[i] = enc.externalEuint64At(i);
        }
        vm.prank(cfo);
        epoch = veilbooks.executePayrollBatch(orgId, emps, encBonuses, enc.inputProof());
    }

    function _tokenBal(address user, uint256 pk) internal returns (uint64) {
        euint64 bal = token.confidentialBalanceOf(user);
        if (!FHE.isInitialized(bal)) return 0;
        return decrypt(bal, address(token), pk);
    }

    function _treasury(uint256 orgId, uint256 cfoPk) internal returns (uint64) {
        (,,, euint64 t,,,) = veilbooks.getOrg(orgId);
        return decrypt(t, address(veilbooks), cfoPk);
    }

    function _reserve(uint256 orgId, uint256 cfoPk) internal returns (uint64) {
        (,,,, euint64 r,,) = veilbooks.getOrg(orgId);
        return decrypt(r, address(veilbooks), cfoPk);
    }

    /// @notice Fuzzes two isolated orgs running funding, payroll, partial claims, tax release,
    ///         and sealed-bid RFP settlement; asserts exact ERC-7984 custody conservation and zero bleed.
    function testFuzz_multiOrgCustodyConservation(
        uint32 rawFundA,
        uint32 rawFundB,
        uint32 rawSalA,
        uint32 rawSalB,
        uint32 rawBidA
    ) public {
        uint64 fundA = uint64(bound(rawFundA, 1_000_000, 50_000_000_000));
        uint64 fundB = uint64(bound(rawFundB, 1_000_000, 50_000_000_000));
        uint64 salA = uint64(bound(rawSalA, 100_000, 20_000_000_000));
        uint64 salB = uint64(bound(rawSalB, 100_000, 20_000_000_000));
        uint64 bidA = uint64(bound(rawBidA, 100_000, 20_000_000_000));

        vm.prank(cfoA);
        uint256 orgA = veilbooks.createOrg("Org Alpha", auditor);
        vm.prank(cfoB);
        uint256 orgB = veilbooks.createOrg("Org Beta", auditor);

        _mintAndFund(orgA, cfoA, fundA);
        _mintAndFund(orgB, cfoB, fundB);

        _upsert(orgA, cfoA, empA, salA, 2_000);
        _upsert(orgB, cfoB, empB, salB, 3_000);

        address[] memory empsA = new address[](1);
        empsA[0] = empA;
        uint64[] memory bonA = new uint64[](1);
        bonA[0] = 0;
        _runBatch(orgA, cfoA, empsA, bonA);

        address[] memory empsB = new address[](1);
        empsB[0] = empB;
        uint64[] memory bonB = new uint64[](1);
        bonB[0] = 0;
        _runBatch(orgB, cfoB, empsB, bonB);

        // Org A runs a sealed-bid RFP (max budget = 10_000_000_000)
        (externalEuint64 encBudget, bytes memory budProof) = encryptUint64(10_000_000_000, address(veilbooks), cfoA);
        vm.prank(cfoA);
        uint256 rfpId = veilbooks.createSealedRFP(orgA, "Audit", encBudget, budProof);

        (externalEuint64 encBid, bytes memory bidProof) = encryptUint64(bidA, address(veilbooks), vendorA);
        vm.prank(vendorA);
        veilbooks.submitSealedBid(rfpId, encBid, bidProof);

        vm.prank(cfoA);
        veilbooks.awardSealedRFP(rfpId, vendorA);
        vm.prank(cfoA);
        veilbooks.settleVendorEscrow(rfpId);

        // Claim salaries & release Org B tax reserve
        vm.prank(empA);
        veilbooks.claimAllSalary(orgA);
        vm.prank(cfoB);
        veilbooks.releaseWithheldReserve(orgB, taxVault);

        // Per-org exact accounting conservation (proves zero cross-org bleed)
        uint64 orgATreasury = _treasury(orgA, CFO_A_PK);
        uint64 orgAReserve = _reserve(orgA, CFO_A_PK);
        uint64 empAClaimable = decrypt(veilbooks.getClaimableHandle(orgA, empA), address(veilbooks), EMP_A_PK);
        uint64 empAPaid = _tokenBal(empA, EMP_A_PK);
        uint64 vendorAPaid = _tokenBal(vendorA, VENDOR_A_PK);
        assertEq(
            uint256(orgATreasury) + uint256(orgAReserve) + uint256(empAClaimable) + uint256(empAPaid) + uint256(vendorAPaid),
            uint256(fundA),
            "Org A custody conservation violated"
        );

        uint64 orgBTreasury = _treasury(orgB, CFO_B_PK);
        uint64 orgBReserve = _reserve(orgB, CFO_B_PK);
        uint64 empBClaimable = decrypt(veilbooks.getClaimableHandle(orgB, empB), address(veilbooks), EMP_B_PK);
        uint64 taxPaid = _tokenBal(taxVault, TAX_PK);
        assertEq(
            uint256(orgBTreasury) + uint256(orgBReserve) + uint256(empBClaimable) + uint256(taxPaid),
            uint256(fundB),
            "Org B custody conservation violated"
        );

        // Global ERC-20 backing equals total minted minus nothing (all tokens accounted for)
        assertEq(underlying.balanceOf(address(token)), uint256(fundA) + uint256(fundB));
    }

    /// @notice Measures exact transaction HCU and per-handle HCU depth for 1..5 employees
    ///         against BSC Testnet HCULimit caps (20,000,000 tx / 5,000,000 depth).
    function test_hcuScalingMatrixOneToFiveEmployees() public {
        vm.prank(cfoA);
        uint256 orgId = veilbooks.createOrg("HCU Benchmark Org", auditor);
        _mintAndFund(orgId, cfoA, 500_000_000);

        address[5] memory pool;
        for (uint256 i = 0; i < 5; ++i) {
            pool[i] = vm.addr(0x4100 + i);
            _upsert(orgId, cfoA, pool[i], uint64(1_000_000 + i * 100_000), uint16(1_000 + i * 250));
        }

        uint256 prevTxHcu = 0;
        for (uint256 n = 1; n <= 5; ++n) {
            address[] memory emps = new address[](n);
            uint64[] memory bonuses = new uint64[](n);
            TypedValue[] memory vals = new TypedValue[](n);
            for (uint256 i = 0; i < n; ++i) {
                emps[i] = pool[i];
                bonuses[i] = uint64(50_000 * (i + 1));
                vals[i] = tvUint64(bonuses[i]);
            }
            EncryptedInput memory enc = encryptValues(vals, address(veilbooks), cfoA);
            externalEuint64[] memory encBonuses = new externalEuint64[](n);
            for (uint256 i = 0; i < n; ++i) {
                encBonuses[i] = enc.externalEuint64At(i);
            }

            resetHCU();
            vm.prank(cfoA);
            veilbooks.executePayrollBatch(orgId, emps, encBonuses, enc.inputProof());
            FhevmHCUMeter memory meter = lastHCU();

            emit log_named_uint("HCU_matrix_employees", n);
            emit log_named_uint("HCU_matrix_transaction", meter.transaction);
            emit log_named_uint("HCU_matrix_maxHandle", meter.maxHandle);

            assertGt(meter.transaction, prevTxHcu, "HCU should scale monotonically with batch size");
            assertLe(meter.transaction, 20_000_000, "tx HCU exceeds BSC Testnet cap");
            assertLe(meter.maxHandle, 5_000_000, "handle depth HCU exceeds BSC Testnet cap");
            prevTxHcu = meter.transaction;
        }
    }

    /// @notice Mirrors live BSC Testnet Epoch 0 (solvent) -> Epoch 1 (insolvent no-op, KMS false)
    ///         -> Epoch 2 (solvent), proving branchless no-op preserves prior claimable and treasury.
    function test_insolventEpochPreservesPriorStateAndAllowsNextSolventEpoch() public {
        vm.prank(cfoA);
        uint256 orgId = veilbooks.createOrg("Lifecycle Org", auditor);
        _mintAndFund(orgId, cfoA, 10_000);
        _upsert(orgId, cfoA, empA, 4_000, 2_500);

        address[] memory emps = new address[](1);
        emps[0] = empA;
        uint64[] memory bon = new uint64[](1);

        // Epoch 0: solvent (gross=4,000, withheld=1,000, net=3,000, treasury=6,000)
        bon[0] = 0;
        uint256 e0 = _runBatch(orgId, cfoA, emps, bon);
        assertEq(e0, 0);

        // Epoch 1: insolvent bonus (gross=504,000 > treasury 6,000) -> branchless no-op!
        bon[0] = 500_000;
        uint256 e1 = _runBatch(orgId, cfoA, emps, bon);
        assertEq(e1, 1);

        // Verify KMS public attestation returns false on Epoch 1
        vm.prank(cfoA);
        veilbooks.requestPublicSolvencyAttestation(orgId, e1);
        (,, ebool isSolvent1,,,,) = veilbooks.getBatch(orgId, e1);
        (, bytes memory proof1) = decryptPublicWithSignatures(isSolvent1);
        veilbooks.verifyPublicSolvencyAttestation(orgId, e1, false, proof1);

        (,,,, bool req1, bool att1, bool sol1) = veilbooks.getBatch(orgId, e1);
        assertTrue(req1);
        assertTrue(att1);
        assertFalse(sol1);

        // Prior claimable (3,000), treasury (6,000), and reserve (1,000) are untouched
        assertEq(_treasury(orgId, CFO_A_PK), 6_000);
        assertEq(_reserve(orgId, CFO_A_PK), 1_000);
        assertEq(decrypt(veilbooks.getClaimableHandle(orgId, empA), address(veilbooks), EMP_A_PK), 3_000);

        // Epoch 2: solvent again (gross=4,000 <= 6,000) -> net accumulates to 6,000, treasury=2,000
        bon[0] = 0;
        uint256 e2 = _runBatch(orgId, cfoA, emps, bon);
        assertEq(e2, 2);
        assertEq(_treasury(orgId, CFO_A_PK), 2_000);
        assertEq(_reserve(orgId, CFO_A_PK), 2_000);
        assertEq(decrypt(veilbooks.getClaimableHandle(orgId, empA), address(veilbooks), EMP_A_PK), 6_000);
    }

    /// @notice Proves both over-budget and insolvent RFP awards fail closed with encrypted 0 escrow.
    function test_rfpOverBudgetAndInsolventAwardFailClosed() public {
        vm.prank(cfoA);
        uint256 orgId = veilbooks.createOrg("RFP Security Org", auditor);
        _mintAndFund(orgId, cfoA, 5_000);

        // Case 1: Over-budget (maxBudget=1,000, bid=2,500, treasury=5,000) -> 0 escrow
        (externalEuint64 b1, bytes memory bp1) = encryptUint64(1_000, address(veilbooks), cfoA);
        vm.prank(cfoA);
        uint256 rfp1 = veilbooks.createSealedRFP(orgId, "Over-budget RFP", b1, bp1);

        (externalEuint64 v1, bytes memory vp1) = encryptUint64(2_500, address(veilbooks), vendorA);
        vm.prank(vendorA);
        veilbooks.submitSealedBid(rfp1, v1, vp1);

        vm.prank(cfoA);
        veilbooks.awardSealedRFP(rfp1, vendorA);
        vm.prank(cfoA);
        veilbooks.settleVendorEscrow(rfp1);

        assertEq(_tokenBal(vendorA, VENDOR_A_PK), 0);
        assertEq(_treasury(orgId, CFO_A_PK), 5_000);

        // Case 2: Within budget (maxBudget=20,000, bid=8,000) but > treasury (5,000) -> 0 escrow
        (externalEuint64 b2, bytes memory bp2) = encryptUint64(20_000, address(veilbooks), cfoA);
        vm.prank(cfoA);
        uint256 rfp2 = veilbooks.createSealedRFP(orgId, "Insolvent RFP", b2, bp2);

        (externalEuint64 v2, bytes memory vp2) = encryptUint64(8_000, address(veilbooks), vendorA);
        vm.prank(vendorA);
        veilbooks.submitSealedBid(rfp2, v2, vp2);

        vm.prank(cfoA);
        veilbooks.awardSealedRFP(rfp2, vendorA);
        vm.prank(cfoA);
        veilbooks.settleVendorEscrow(rfp2);

        assertEq(_tokenBal(vendorA, VENDOR_A_PK), 0);
        assertEq(_treasury(orgId, CFO_A_PK), 5_000);
    }
}
