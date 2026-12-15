// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {FHE, ebool, euint16, euint64, externalEuint16, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {VeilBooks} from "../src/VeilBooks.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockConfidentialERC7984} from "../src/mocks/MockConfidentialERC7984.sol";

/// @notice Read-only view of the FHEVM ACL host, used to assert authorization state directly.
interface IACLView {
    function isAllowed(bytes32 handle, address account) external view returns (bool);

    function isAllowedForDecryption(bytes32 handle) external view returns (bool);
}

contract VeilBooksTest is TestFhevm {
    uint256 internal constant CFO_PK = 0x1001;
    uint256 internal constant EMP1_PK = 0x1002;
    uint256 internal constant EMP2_PK = 0x1003;
    uint256 internal constant AUDITOR_PK = 0x1005;
    uint256 internal constant VENDOR1_PK = 0x1006;
    uint256 internal constant VENDOR2_PK = 0x1007;
    uint256 internal constant FUNDER_PK = 0x1008;
    uint256 internal constant TAX_PK = 0x1009;
    uint256 internal constant ATTACKER_PK = 0x100A;

    address internal cfo;
    address internal emp1;
    address internal emp2;
    address internal auditor;
    address internal vendor1;
    address internal vendor2;
    address internal funder;
    address internal taxVault;
    address internal attacker;

    MockERC20 internal underlying;
    MockConfidentialERC7984 internal token;
    VeilBooks internal veilbooks;

    function setUp() public override {
        super.setUp();

        cfo = vm.addr(CFO_PK);
        emp1 = vm.addr(EMP1_PK);
        emp2 = vm.addr(EMP2_PK);
        auditor = vm.addr(AUDITOR_PK);
        vendor1 = vm.addr(VENDOR1_PK);
        vendor2 = vm.addr(VENDOR2_PK);
        funder = vm.addr(FUNDER_PK);
        taxVault = vm.addr(TAX_PK);
        attacker = vm.addr(ATTACKER_PK);

        underlying = new MockERC20("USDCMock", "USDC", 6);
        token = new MockConfidentialERC7984(underlying, "Confidential USDCMock", "cUSDC");
        veilbooks = new VeilBooks(address(token));
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    function _mintConfidential(address user, uint256 amount) internal {
        underlying.mint(user, amount);
        vm.startPrank(user);
        underlying.approve(address(token), amount);
        token.wrap(user, amount);
        vm.stopPrank();
    }

    function _enableOperator(address user) internal {
        vm.prank(user);
        token.setOperator(address(veilbooks), type(uint48).max);
    }

    function _createOrg() internal returns (uint256 orgId) {
        vm.prank(cfo);
        orgId = veilbooks.createOrg("VeilBooks Treasury", auditor);
    }

    function _fundTreasury(uint256 orgId, address source, uint256 amount) internal {
        _mintConfidential(source, amount);
        _enableOperator(source);
        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(uint64(amount), address(veilbooks), source);
        vm.prank(source);
        veilbooks.fundTreasury(orgId, encAmount, proof);
    }

    function _upsertEmployee(uint256 orgId, address employee, uint64 salary, uint16 bps) internal {
        (externalEuint64 encBase, bytes memory baseProof) = encryptUint64(salary, address(veilbooks), cfo);
        (externalEuint16 encBps, bytes memory bpsProof) = encryptUint16(bps, address(veilbooks), cfo);
        vm.prank(cfo);
        veilbooks.upsertEmployee(orgId, employee, encBase, baseProof, encBps, bpsProof);
    }

    function _executePayroll(uint256 orgId, address[] memory employees, uint64[] memory bonuses)
        internal
        returns (uint256 epoch)
    {
        TypedValue[] memory values = new TypedValue[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            values[i] = tvUint64(bonuses[i]);
        }
        EncryptedInput memory enc = encryptValues(values, address(veilbooks), cfo);
        externalEuint64[] memory encBonuses = new externalEuint64[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            encBonuses[i] = enc.externalEuint64At(i);
        }
        vm.prank(cfo);
        epoch = veilbooks.executePayrollBatch(orgId, employees, encBonuses, enc.inputProof());
    }

    function _claim(uint256 orgId, address employee, uint256 amount) internal {
        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(uint64(amount), address(veilbooks), employee);
        vm.prank(employee);
        veilbooks.claimSalary(orgId, encAmount, proof);
    }

    function _treasuryHandle(uint256 orgId) internal view returns (euint64 handle) {
        (,,, handle,,,) = veilbooks.getOrg(orgId);
    }

    function _reserveHandle(uint256 orgId) internal view returns (euint64 handle) {
        (,,,, handle,,) = veilbooks.getOrg(orgId);
    }

    function _claimableHandle(uint256 orgId, address employee) internal view returns (euint64 handle) {
        return veilbooks.getClaimableHandle(orgId, employee);
    }

    function _payslipHandles(uint256 orgId, uint256 epoch, address employee)
        internal
        view
        returns (euint64 gross, euint64 withheld, euint64 net)
    {
        return veilbooks.getPayslip(orgId, epoch, employee);
    }

    function _batchHandles(uint256 orgId, uint256 epoch)
        internal
        view
        returns (euint64 totalGross, euint64 totalWithheld, ebool isSolvent)
    {
        (totalGross, totalWithheld, isSolvent,,,,) = veilbooks.getBatch(orgId, epoch);
    }

    /// @dev An address that never received the confidential token has an uninitialized balance
    ///      handle, which decrypts to nothing; treat it as zero, exactly like the client-side SDK does.
    function _decryptTokenBalance(address account, uint256 accountPk) internal returns (uint64) {
        euint64 balance = token.confidentialBalanceOf(account);
        if (!FHE.isInitialized(balance)) return 0;
        return decrypt(balance, address(token), accountPk);
    }

    /// @dev User decryption runs through cheatcodes before it touches the ACL, so `vm.expectRevert()`
    ///      cannot target it. Routing the call through an external self-call turns a denied decryption
    ///      into an observable revert, which is what the negative tests assert.
    function decryptUint64External(euint64 handle, address contractAddress, uint256 pk) external returns (uint64) {
        return decrypt(handle, contractAddress, pk);
    }

    function decryptBoolExternal(ebool handle, address contractAddress, uint256 pk) external returns (bool) {
        return decrypt(handle, contractAddress, pk);
    }

    function decryptPublicUint64External(euint64 handle) external returns (uint64) {
        return decryptPublic(handle);
    }

    function _tryDecryptUint64(euint64 handle, uint256 pk) internal returns (bool ok, uint64 clear) {
        try this.decryptUint64External(handle, address(veilbooks), pk) returns (uint64 value) {
            return (true, value);
        } catch {
            return (false, 0);
        }
    }

    function _tryDecryptBool(ebool handle, uint256 pk) internal returns (bool ok, bool clear) {
        try this.decryptBoolExternal(handle, address(veilbooks), pk) returns (bool value) {
            return (true, value);
        } catch {
            return (false, false);
        }
    }

    function _tryDecryptPublicUint64(euint64 handle) internal returns (bool ok, uint64 clear) {
        try this.decryptPublicUint64External(handle) returns (uint64 value) {
            return (true, value);
        } catch {
            return (false, 0);
        }
    }

    function _acl() internal view returns (IACLView) {
        return IACLView(ZamaConfig.getCoprocessorConfig().ACLAddress);
    }

    function _aclAllows(euint64 handle, address account) internal view returns (bool) {
        return _acl().isAllowed(euint64.unwrap(handle), account);
    }

    function _assertDecryptDenied(euint64 handle, uint256 pk, address account) internal {
        (bool ok,) = _tryDecryptUint64(handle, pk);
        assertFalse(ok, "handle decrypted for an unauthorized account");
        assertFalse(_aclAllows(handle, account), "ACL grants the account");
    }

    // -------------------------------------------------------------------------
    // Treasury Custody
    // -------------------------------------------------------------------------

    function test_fundTreasuryMovesRealTokens() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 5_000);

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 5_000);
        assertEq(_decryptTokenBalance(funder, FUNDER_PK), 0);
    }

    function test_fundTreasuryInsufficientTokenTransfersZeroWithoutInflation() public {
        uint256 orgId = _createOrg();
        _mintConfidential(funder, 1_000);
        _enableOperator(funder);

        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(5_000, address(veilbooks), funder);
        vm.prank(funder);
        veilbooks.fundTreasury(orgId, encAmount, proof);

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(_decryptTokenBalance(funder, FUNDER_PK), 1_000);
    }

    function test_withdrawTreasurySuccessAndInsufficientBranchlessZero() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 1_000);

        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(400, address(veilbooks), cfo);
        vm.prank(cfo);
        veilbooks.withdrawTreasury(orgId, encAmount, proof);

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 600);
        assertEq(_decryptTokenBalance(cfo, CFO_PK), 400);

        (externalEuint64 encTooMuch, bytes memory proofTooMuch) = encryptUint64(5_000, address(veilbooks), cfo);
        vm.prank(cfo);
        veilbooks.withdrawTreasury(orgId, encTooMuch, proofTooMuch);

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 600);
        assertEq(_decryptTokenBalance(cfo, CFO_PK), 400);
    }

    // -------------------------------------------------------------------------
    // Payroll
    // -------------------------------------------------------------------------

    function test_payrollBatchWithBonusAndClampedTaxWithholding() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);

        _upsertEmployee(orgId, emp1, 1_000, 1_000);
        _upsertEmployee(orgId, emp2, 2_000, 9_000);

        address[] memory employees = new address[](2);
        employees[0] = emp1;
        employees[1] = emp2;
        uint64[] memory bonuses = new uint64[](2);
        bonuses[0] = 500;
        bonuses[1] = 0;

        uint256 epoch = _executePayroll(orgId, employees, bonuses);
        assertEq(epoch, 0);

        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), 3_500);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), 1_150);
        assertTrue(decrypt(isSolvent, address(veilbooks), CFO_PK));

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 6_500);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 1_150);

        (, euint16 clampedBps,,) = _employeeBps(orgId, emp2);
        assertEq(decrypt(clampedBps, address(veilbooks), CFO_PK), 5_000);

        (euint64 g1, euint64 w1, euint64 n1) = _payslipHandles(orgId, epoch, emp1);
        assertEq(decrypt(g1, address(veilbooks), EMP1_PK), 1_500);
        assertEq(decrypt(w1, address(veilbooks), EMP1_PK), 150);
        assertEq(decrypt(n1, address(veilbooks), EMP1_PK), 1_350);

        (euint64 g2, euint64 w2, euint64 n2) = _payslipHandles(orgId, epoch, emp2);
        assertEq(decrypt(g2, address(veilbooks), EMP2_PK), 2_000);
        assertEq(decrypt(w2, address(veilbooks), EMP2_PK), 1_000);
        assertEq(decrypt(n2, address(veilbooks), EMP2_PK), 1_000);

        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 1_350);
        assertEq(decrypt(_claimableHandle(orgId, emp2), address(veilbooks), EMP2_PK), 1_000);
    }

    function _employeeBps(uint256 orgId, address employee)
        internal
        view
        returns (euint64 baseSalary, euint16 bps, euint64 claimable, bool active)
    {
        bool exists;
        (baseSalary, bps, claimable, active, exists) = veilbooks.getEmployee(orgId, employee);
        assertTrue(exists);
    }

    function test_payrollBatchInsolventLeavesTreasuryAndBalancesUnchanged() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 500);

        _upsertEmployee(orgId, emp1, 1_000, 1_000);
        _upsertEmployee(orgId, emp2, 2_000, 500);

        address[] memory employees = new address[](2);
        employees[0] = emp1;
        employees[1] = emp2;
        uint64[] memory bonuses = new uint64[](2);

        uint256 epoch = _executePayroll(orgId, employees, bonuses);

        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        assertFalse(decrypt(isSolvent, address(veilbooks), CFO_PK));
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), 0);

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 500);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp2), address(veilbooks), EMP2_PK), 0);

        (euint64 g1, euint64 w1, euint64 n1) = _payslipHandles(orgId, epoch, emp1);
        assertEq(decrypt(g1, address(veilbooks), EMP1_PK), 0);
        assertEq(decrypt(w1, address(veilbooks), EMP1_PK), 0);
        assertEq(decrypt(n1, address(veilbooks), EMP1_PK), 0);

        // Employee claim after insolvent epoch transfers zero and does not revert.
        _claim(orgId, emp1, 1_000);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 0);
    }

    function test_claimSalaryAndClaimAllSalaryAcrossTransactions() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);
        _upsertEmployee(orgId, emp1, 1_000, 1_000);

        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        bonuses[0] = 500;

        _executePayroll(orgId, employees, bonuses);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 1_350);

        // Over-request is branchless: transfers zero and keeps the balance intact.
        _claim(orgId, emp1, 2_000);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 1_350);

        // Partial claim in its own transaction.
        _claim(orgId, emp1, 350);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 350);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 1_000);

        // Claim all remaining in a later transaction; persisted handle remained usable via allowThis.
        vm.prank(emp1);
        veilbooks.claimAllSalary(orgId);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 1_350);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 0);

        // A second payroll epoch accumulates cleanly across transactions.
        bonuses[0] = 0;
        uint256 epoch2 = _executePayroll(orgId, employees, bonuses);
        assertEq(epoch2, 1);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 900);

        vm.prank(emp1);
        veilbooks.claimAllSalary(orgId);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 2_250);
    }

    function test_releaseWithheldReserve() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);
        _upsertEmployee(orgId, emp1, 1_000, 2_000);

        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        bonuses[0] = 500;

        _executePayroll(orgId, employees, bonuses);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 300);

        vm.prank(cfo);
        veilbooks.releaseWithheldReserve(orgId, taxVault);

        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(_decryptTokenBalance(taxVault, TAX_PK), 300);
    }

    /// @notice Proves the 5-employee MAX_BATCH_SIZE fits inside the live BSC Testnet FHEVM HCU
    ///         limits (HCULimit 0x7bDfa66E82659de3e47C6bc69E97B82f7142441E:
    ///         getMaxHCUDepthPerTx = 5_000_000, getMaxHCUPerTx = 20_000_000).
    function test_payrollBatchMaxSize() public {
        uint256 orgId = _createOrg();
        address[] memory employees = new address[](veilbooks.MAX_BATCH_SIZE());
        uint64[] memory salaries = new uint64[](veilbooks.MAX_BATCH_SIZE());
        uint16[] memory withholds = new uint16[](veilbooks.MAX_BATCH_SIZE());
        uint64[] memory bonuses = new uint64[](veilbooks.MAX_BATCH_SIZE());
        uint256[] memory pks = new uint256[](veilbooks.MAX_BATCH_SIZE());

        uint64 expectedGrossTotal = 0;
        uint64 expectedWithheldTotal = 0;

        for (uint256 i = 0; i < veilbooks.MAX_BATCH_SIZE(); ++i) {
            uint256 pk = 0x2000 + i;
            pks[i] = pk;
            employees[i] = vm.addr(pk);
            salaries[i] = uint64(1_000 + i * 100);
            withholds[i] = uint16(500 + i * 100);
            bonuses[i] = uint64(50 + i * 10);
            _upsertEmployee(orgId, employees[i], salaries[i], withholds[i]);

            uint64 gross = salaries[i] + bonuses[i];
            uint64 withheld = uint64((uint256(gross) * uint256(withholds[i])) / 10_000);
            expectedGrossTotal += gross;
            expectedWithheldTotal += withheld;
        }

        _fundTreasury(orgId, funder, uint256(expectedGrossTotal) + 1_000);
        _enableOperator(funder);

        TypedValue[] memory values = new TypedValue[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            values[i] = tvUint64(bonuses[i]);
        }
        EncryptedInput memory enc = encryptValues(values, address(veilbooks), cfo);
        externalEuint64[] memory encBonuses = new externalEuint64[](bonuses.length);
        for (uint256 i = 0; i < bonuses.length; ++i) {
            encBonuses[i] = enc.externalEuint64At(i);
        }
        bytes memory proof = enc.inputProof();

        resetHCU();
        uint256 gasBefore = gasleft();
        vm.prank(cfo);
        uint256 epoch = veilbooks.executePayrollBatch(orgId, employees, encBonuses, proof);
        uint256 evmGasUsed = gasBefore - gasleft();
        FhevmHCUMeter memory meter = lastHCU();

        emit log_named_uint("payrollBatchMaxSize employees", employees.length);
        emit log_named_uint("payrollBatchMaxSize HCU transaction", meter.transaction);
        emit log_named_uint("payrollBatchMaxSize HCU maxHandle", meter.maxHandle);
        emit log_named_uint("payrollBatchMaxSize EVM gas used", evmGasUsed);

        assertEq(epoch, 0);
        assertLe(meter.maxHandle, 5_000_000, "per-handle HCU depth exceeds BSC Testnet getMaxHCUDepthPerTx");
        assertLe(meter.transaction, 20_000_000, "transaction HCU exceeds BSC Testnet getMaxHCUPerTx");

        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), expectedGrossTotal);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), expectedWithheldTotal);
        assertTrue(decrypt(isSolvent, address(veilbooks), CFO_PK));

        for (uint256 i = 0; i < employees.length; ++i) {
            uint64 gross = salaries[i] + bonuses[i];
            uint64 withheld = uint64((uint256(gross) * uint256(withholds[i])) / 10_000);
            uint64 net = gross - withheld;

            (, , euint64 netHandle) = _payslipHandles(orgId, epoch, employees[i]);
            assertEq(decrypt(netHandle, address(veilbooks), pks[i]), net, "payslip net mismatch");
            assertEq(decrypt(_claimableHandle(orgId, employees[i]), address(veilbooks), pks[i]), net);
        }

        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 1_000);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), expectedWithheldTotal);

        vm.prank(cfo);
        veilbooks.releaseWithheldReserve(orgId, taxVault);

        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(_decryptTokenBalance(taxVault, TAX_PK), expectedWithheldTotal);
    }

    // -------------------------------------------------------------------------
    // Sealed-Bid RFP
    // -------------------------------------------------------------------------

    function test_sealedBidRfpConfidentialCompetitionAndSettlement() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 5_000);

        (externalEuint64 encMaxBudget, bytes memory budgetProof) = encryptUint64(3_000, address(veilbooks), cfo);
        vm.prank(cfo);
        uint256 rfpId = veilbooks.createSealedRFP(orgId, "Security Audit RFP", encMaxBudget, budgetProof);

        (externalEuint64 encBid1, bytes memory bidProof1) = encryptUint64(2_500, address(veilbooks), vendor1);
        vm.prank(vendor1);
        veilbooks.submitSealedBid(rfpId, encBid1, bidProof1);

        (externalEuint64 encBid2, bytes memory bidProof2) = encryptUint64(5_000, address(veilbooks), vendor2);
        vm.prank(vendor2);
        veilbooks.submitSealedBid(rfpId, encBid2, bidProof2);

        (euint64 bid1Handle,) = veilbooks.getBid(rfpId, vendor1);
        assertEq(decrypt(bid1Handle, address(veilbooks), VENDOR1_PK), 2_500);

        // Bids stay sealed: neither the CFO nor unrelated parties hold ACL access before award.
        _assertDecryptDenied(bid1Handle, CFO_PK, cfo);
        (euint64 bid2Handle,) = veilbooks.getBid(rfpId, vendor2);
        _assertDecryptDenied(bid2Handle, ATTACKER_PK, attacker);

        vm.prank(cfo);
        veilbooks.awardSealedRFP(rfpId, vendor1);

        (,,, address winner,, euint64 escrow, ebool awardOk,,,) = veilbooks.getRFP(rfpId);
        assertEq(winner, vendor1);
        assertTrue(decrypt(awardOk, address(veilbooks), CFO_PK));
        assertEq(decrypt(escrow, address(veilbooks), CFO_PK), 2_500);
        assertEq(decrypt(bid1Handle, address(veilbooks), CFO_PK), 2_500);
        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 2_500);
        assertEq(_decryptTokenBalance(vendor1, VENDOR1_PK), 0);

        vm.prank(cfo);
        veilbooks.settleVendorEscrow(rfpId);
        assertEq(_decryptTokenBalance(vendor1, VENDOR1_PK), 2_500);

        // Over-budget award transfers zero and settles zero.
        (externalEuint64 encMaxBudget2, bytes memory budgetProof2) = encryptUint64(1_000, address(veilbooks), cfo);
        vm.prank(cfo);
        uint256 rfpId2 = veilbooks.createSealedRFP(orgId, "Over-budget RFP", encMaxBudget2, budgetProof2);
        vm.prank(vendor2);
        veilbooks.submitSealedBid(rfpId2, encBid2, bidProof2);

        vm.prank(cfo);
        veilbooks.awardSealedRFP(rfpId2, vendor2);

        (,,, address winner2,, euint64 escrow2, ebool awardOk2,,,) = veilbooks.getRFP(rfpId2);
        assertEq(winner2, vendor2);
        assertFalse(decrypt(awardOk2, address(veilbooks), CFO_PK));
        assertEq(decrypt(escrow2, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 2_500);

        vm.prank(cfo);
        veilbooks.settleVendorEscrow(rfpId2);
        assertEq(_decryptTokenBalance(vendor2, VENDOR2_PK), 0);
    }

    // -------------------------------------------------------------------------
    // Selective Visibility & Attestation
    // -------------------------------------------------------------------------

    function test_selectiveAuditorDisclosureDoesNotLeakOtherEmployeesOrTreasury() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);
        _upsertEmployee(orgId, emp1, 1_000, 1_000);
        _upsertEmployee(orgId, emp2, 2_000, 500);

        address[] memory employees = new address[](2);
        employees[0] = emp1;
        employees[1] = emp2;
        uint64[] memory bonuses = new uint64[](2);
        bonuses[0] = 0;
        bonuses[1] = 500;

        uint256 epoch = _executePayroll(orgId, employees, bonuses);

        // Unauthorized auditor cannot decrypt batch totals before explicit grant.
        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        _assertDecryptDenied(totalGross, AUDITOR_PK, auditor);
        (bool auditorSawSolvency,) = _tryDecryptBool(isSolvent, AUDITOR_PK);
        assertFalse(auditorSawSolvency);

        uint64 validUntil = uint64(block.timestamp + 7 days);
        vm.prank(cfo);
        veilbooks.grantBatchAuditorAccess(orgId, epoch, auditor, validUntil);

        (bool granted, bool revoked, uint64 until) = veilbooks.getBatchAuditorPermission(orgId, epoch, auditor);
        assertTrue(granted);
        assertFalse(revoked);
        assertEq(until, validUntil);

        assertEq(decrypt(totalGross, address(veilbooks), AUDITOR_PK), 3_500);
        assertEq(decrypt(totalWithheld, address(veilbooks), AUDITOR_PK), 225);
        assertTrue(decrypt(isSolvent, address(veilbooks), AUDITOR_PK));

        // Batch-only access must not leak treasury, employee claimable, or payslips.
        _assertDecryptDenied(_treasuryHandle(orgId), AUDITOR_PK, auditor);
        _assertDecryptDenied(_claimableHandle(orgId, emp1), AUDITOR_PK, auditor);
        (euint64 g1, euint64 w1, euint64 n1) = _payslipHandles(orgId, epoch, emp1);
        _assertDecryptDenied(g1, AUDITOR_PK, auditor);
        _assertDecryptDenied(w1, AUDITOR_PK, auditor);
        _assertDecryptDenied(n1, AUDITOR_PK, auditor);

        // Employee 1 selectively discloses their own payslip only.
        vm.prank(emp1);
        veilbooks.grantPayslipAuditorAccess(orgId, epoch, auditor);

        assertEq(decrypt(g1, address(veilbooks), AUDITOR_PK), 1_000);
        assertEq(decrypt(w1, address(veilbooks), AUDITOR_PK), 100);
        assertEq(decrypt(n1, address(veilbooks), AUDITOR_PK), 900);

        // Employee 2's payslip remains confidential.
        (euint64 g2, euint64 w2, euint64 n2) = _payslipHandles(orgId, epoch, emp2);
        assertEq(decrypt(g2, address(veilbooks), EMP2_PK), 2_500);
        assertEq(decrypt(w2, address(veilbooks), EMP2_PK), 125);
        assertEq(decrypt(n2, address(veilbooks), EMP2_PK), 2_375);
        _assertDecryptDenied(g2, AUDITOR_PK, auditor);
        _assertDecryptDenied(w2, AUDITOR_PK, auditor);
        _assertDecryptDenied(n2, AUDITOR_PK, auditor);

        // Revocation updates the registry and emits; immutable FHE ACL persistence is documented.
        vm.prank(cfo);
        veilbooks.revokeBatchAuditorAccess(orgId, epoch, auditor);
        (granted, revoked,) = veilbooks.getBatchAuditorPermission(orgId, epoch, auditor);
        assertTrue(granted);
        assertTrue(revoked);
    }

    function test_publicSolvencyAttestationValidAndRejectsForgedOrReplayedProof() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);
        _upsertEmployee(orgId, emp1, 1_000, 1_000);

        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        bonuses[0] = 500;

        uint256 epoch = _executePayroll(orgId, employees, bonuses);

        // Verification before request is rejected.
        bytes memory emptyProof = new bytes(0);
        vm.expectRevert(VeilBooks.AttestationNotRequested.selector);
        veilbooks.verifyPublicSolvencyAttestation(orgId, epoch, true, emptyProof);

        vm.prank(cfo);
        veilbooks.requestPublicSolvencyAttestation(orgId, epoch);

        (euint64 totalGross,, ebool isSolvent) = _batchHandles(orgId, epoch);
        (bool clearSolvent, bytes memory proof) = decryptPublicWithSignatures(isSolvent);
        assertTrue(clearSolvent);

        // Amount handles must not be publicly decryptable, only the boolean flag is.
        (bool amountBecamePublic,) = _tryDecryptPublicUint64(totalGross);
        assertFalse(amountBecamePublic, "amount handle became publicly decryptable");
        assertFalse(_acl().isAllowedForDecryption(euint64.unwrap(totalGross)), "amount marked publicly decryptable");

        // Forged clear value with the genuine proof is rejected by KMS signature verification.
        vm.expectRevert();
        veilbooks.verifyPublicSolvencyAttestation(orgId, epoch, false, proof);

        // Unrelated caller can submit the valid KMS proof.
        vm.prank(attacker);
        veilbooks.verifyPublicSolvencyAttestation(orgId, epoch, clearSolvent, proof);

        (,,,,, bool attested, bool attestedSolvent) = veilbooks.getBatch(orgId, epoch);
        assertTrue(attested);
        assertTrue(attestedSolvent);

        // Replay of the same proof is rejected.
        vm.expectRevert(VeilBooks.AlreadyAttested.selector);
        veilbooks.verifyPublicSolvencyAttestation(orgId, epoch, clearSolvent, proof);
    }

    // -------------------------------------------------------------------------
    // Access Control & Input Validation
    // -------------------------------------------------------------------------

    function test_accessControlRevertsForUnauthorizedCallers() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);
        _upsertEmployee(orgId, emp1, 1_000, 1_000);

        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        uint256 epoch = _executePayroll(orgId, employees, bonuses);

        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(100, address(veilbooks), attacker);
        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.withdrawTreasury(orgId, encAmount, proof);

        (externalEuint64 encBase, bytes memory baseProof) = encryptUint64(100, address(veilbooks), attacker);
        (externalEuint16 encBps, bytes memory bpsProof) = encryptUint16(100, address(veilbooks), attacker);
        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.upsertEmployee(orgId, emp2, encBase, baseProof, encBps, bpsProof);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.deactivateEmployee(orgId, emp1);

        externalEuint64[] memory encBonuses = new externalEuint64[](1);
        encBonuses[0] = encBase;
        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.executePayrollBatch(orgId, employees, encBonuses, baseProof);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.releaseWithheldReserve(orgId, taxVault);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.createSealedRFP(orgId, "RFP", encAmount, proof);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.grantBatchAuditorAccess(orgId, epoch, auditor, uint64(block.timestamp + 1 days));

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.revokeBatchAuditorAccess(orgId, epoch, auditor);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.requestPublicSolvencyAttestation(orgId, epoch);

        vm.prank(emp2);
        vm.expectRevert(VeilBooks.EmployeeNotFound.selector);
        veilbooks.grantPayslipAuditorAccess(orgId, epoch, auditor);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.OrgNotFound.selector);
        veilbooks.withdrawTreasury(999, encAmount, proof);

        // Duplicate employee in a batch is rejected.
        address[] memory dup = new address[](2);
        dup[0] = emp1;
        dup[1] = emp1;
        TypedValue[] memory dupValues = new TypedValue[](2);
        dupValues[0] = tvUint64(0);
        dupValues[1] = tvUint64(0);
        EncryptedInput memory dupEnc = encryptValues(dupValues, address(veilbooks), cfo);
        externalEuint64[] memory dupBonuses = new externalEuint64[](2);
        dupBonuses[0] = dupEnc.externalEuint64At(0);
        dupBonuses[1] = dupEnc.externalEuint64At(1);
        vm.prank(cfo);
        vm.expectRevert(VeilBooks.DuplicateEmployee.selector);
        veilbooks.executePayrollBatch(orgId, dup, dupBonuses, dupEnc.inputProof());

        // Empty batch and too-large batch rejected.
        address[] memory empty = new address[](0);
        externalEuint64[] memory emptyBonuses = new externalEuint64[](0);
        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidBatchSize.selector);
        veilbooks.executePayrollBatch(orgId, empty, emptyBonuses, proof);

        address[] memory tooMany = new address[](veilbooks.MAX_BATCH_SIZE() + 1);
        externalEuint64[] memory tooManyBonuses = new externalEuint64[](veilbooks.MAX_BATCH_SIZE() + 1);
        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidBatchSize.selector);
        veilbooks.executePayrollBatch(orgId, tooMany, tooManyBonuses, proof);

        // Settling before award is rejected.
        (externalEuint64 encBudget, bytes memory budgetProof) = encryptUint64(100, address(veilbooks), cfo);
        vm.prank(cfo);
        uint256 rfpId = veilbooks.createSealedRFP(orgId, "RFP", encBudget, budgetProof);

        // Submit a valid bid so unauthorized award/settle hits the CFO check first.
        (externalEuint64 encBid, bytes memory bidProof) = encryptUint64(90, address(veilbooks), vendor1);
        vm.prank(vendor1);
        veilbooks.submitSealedBid(rfpId, encBid, bidProof);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.awardSealedRFP(rfpId, vendor1);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.NotOrgCFO.selector);
        veilbooks.settleVendorEscrow(rfpId);

        vm.prank(cfo);
        vm.expectRevert(VeilBooks.RFPAwardRequired.selector);
        veilbooks.settleVendorEscrow(rfpId);
    }

    // -------------------------------------------------------------------------
    // Wraparound & Boundary Hardening
    // -------------------------------------------------------------------------

    function test_payrollWraparoundAttemptByUnfundedOrgCannotDrainOtherOrg() public {
        uint256 victimOrg = _createOrg();
        _fundTreasury(victimOrg, funder, 10_000);

        uint256 attackerOrg = _createOrg();
        uint64 hugeSalary = uint64(1) << 63;
        _upsertEmployee(attackerOrg, emp1, hugeSalary, 0);
        _upsertEmployee(attackerOrg, emp2, hugeSalary, 0);

        address[] memory employees = new address[](2);
        employees[0] = emp1;
        employees[1] = emp2;
        uint64[] memory bonuses = new uint64[](2);

        uint256 epoch = _executePayroll(attackerOrg, employees, bonuses);

        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(attackerOrg, epoch);
        assertFalse(decrypt(isSolvent, address(veilbooks), CFO_PK));
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_claimableHandle(attackerOrg, emp1), address(veilbooks), EMP1_PK), 0);
        assertEq(decrypt(_claimableHandle(attackerOrg, emp2), address(veilbooks), EMP2_PK), 0);

        vm.prank(emp1);
        veilbooks.claimAllSalary(attackerOrg);
        vm.prank(emp2);
        veilbooks.claimAllSalary(attackerOrg);
        assertEq(_decryptTokenBalance(emp1, EMP1_PK), 0);
        assertEq(_decryptTokenBalance(emp2, EMP2_PK), 0);

        (externalEuint64 encAmount, bytes memory proof) = encryptUint64(10_000, address(veilbooks), cfo);
        vm.prank(cfo);
        veilbooks.withdrawTreasury(victimOrg, encAmount, proof);
        assertEq(decrypt(_treasuryHandle(victimOrg), address(veilbooks), CFO_PK), 0);
        assertEq(_decryptTokenBalance(cfo, CFO_PK), 10_000);
    }

    function test_payrollBonusWraparoundAndMulOverflowAttemptFailsClosed() public {
        uint256 orgId = _createOrg();
        _fundTreasury(orgId, funder, 10_000);

        // Case 1: base + bonus wraps euint64 back to 9; absent sumOk the batch would look solvent.
        _upsertEmployee(orgId, emp1, type(uint64).max - 10, 1_000);
        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        bonuses[0] = 20;

        uint256 epoch = _executePayroll(orgId, employees, bonuses);
        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        assertFalse(decrypt(isSolvent, address(veilbooks), CFO_PK));
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), 10_000);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 0);

        // Case 2: gross exceeds MAX_SAFE_GROSS for 5000 bps; fund the treasury above it so only
        // the multiplication-range guard can make the batch insolvent.
        uint64 exceedSafe = type(uint64).max / 5000 + 100;
        _fundTreasury(orgId, funder, exceedSafe);
        _upsertEmployee(orgId, emp1, exceedSafe, 5_000);
        bonuses[0] = 0;

        uint256 epoch2 = _executePayroll(orgId, employees, bonuses);
        assertEq(epoch2, 1);
        (totalGross, totalWithheld, isSolvent) = _batchHandles(orgId, epoch2);
        assertFalse(decrypt(isSolvent, address(veilbooks), CFO_PK));
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), uint64(exceedSafe + 10_000));
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), 0);
    }

    function test_duplicateBidAndInvalidEpochUseDedicatedErrors() public {
        uint256 orgId = _createOrg();

        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidEpoch.selector);
        veilbooks.grantBatchAuditorAccess(orgId, 0, auditor, uint64(block.timestamp + 1 days));

        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidEpoch.selector);
        veilbooks.revokeBatchAuditorAccess(orgId, 0, auditor);

        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidEpoch.selector);
        veilbooks.grantPayslipAuditorAccess(orgId, 0, auditor);

        vm.prank(cfo);
        vm.expectRevert(VeilBooks.InvalidEpoch.selector);
        veilbooks.requestPublicSolvencyAttestation(orgId, 0);

        vm.prank(attacker);
        vm.expectRevert(VeilBooks.InvalidEpoch.selector);
        veilbooks.verifyPublicSolvencyAttestation(orgId, 0, true, new bytes(0));

        (externalEuint64 encBudget, bytes memory budgetProof) = encryptUint64(1_000, address(veilbooks), cfo);
        vm.prank(cfo);
        uint256 rfpId = veilbooks.createSealedRFP(orgId, "Duplicate Bid RFP", encBudget, budgetProof);

        (externalEuint64 encBid, bytes memory bidProof) = encryptUint64(900, address(veilbooks), vendor1);
        vm.prank(vendor1);
        veilbooks.submitSealedBid(rfpId, encBid, bidProof);

        vm.prank(vendor1);
        vm.expectRevert(VeilBooks.DuplicateBid.selector);
        veilbooks.submitSealedBid(rfpId, encBid, bidProof);
    }

    // -------------------------------------------------------------------------
    // Fuzz
    // -------------------------------------------------------------------------

    function testFuzz_payrollCalculationAndSolvency(uint64 salary, uint64 bonus, uint16 taxBps) public {
        uint64 boundedSalary = uint64(bound(salary, 0, 1_000_000_000));
        uint64 boundedBonus = uint64(bound(bonus, 0, 1_000_000_000));
        uint16 boundedBps = uint16(bound(taxBps, 0, 20_000));

        uint64 grossExpected = boundedSalary + boundedBonus;
        uint64 effectiveBps = boundedBps > 5_000 ? 5_000 : boundedBps;
        uint64 withheldExpected = uint64((uint256(grossExpected) * uint256(effectiveBps)) / 10_000);
        uint64 netExpected = grossExpected - withheldExpected;

        bool even = (boundedBps % 2 == 0);
        uint256 treasuryFunding = even ? grossExpected : (grossExpected > 0 ? grossExpected - 1 : 0);
        bool solvent = treasuryFunding >= grossExpected;

        uint256 orgId = _createOrg();
        if (treasuryFunding > 0) {
            _fundTreasury(orgId, funder, treasuryFunding);
        }
        _upsertEmployee(orgId, emp1, boundedSalary, boundedBps);

        address[] memory employees = new address[](1);
        employees[0] = emp1;
        uint64[] memory bonuses = new uint64[](1);
        bonuses[0] = boundedBonus;

        uint256 epoch = _executePayroll(orgId, employees, bonuses);

        (euint64 totalGross, euint64 totalWithheld, ebool isSolvent) = _batchHandles(orgId, epoch);
        assertEq(decrypt(isSolvent, address(veilbooks), CFO_PK), solvent);
        assertEq(decrypt(totalGross, address(veilbooks), CFO_PK), solvent ? grossExpected : 0);
        assertEq(decrypt(totalWithheld, address(veilbooks), CFO_PK), solvent ? withheldExpected : 0);
        assertEq(decrypt(_treasuryHandle(orgId), address(veilbooks), CFO_PK), solvent ? 0 : treasuryFunding);
        assertEq(decrypt(_reserveHandle(orgId), address(veilbooks), CFO_PK), solvent ? withheldExpected : 0);
        assertEq(decrypt(_claimableHandle(orgId, emp1), address(veilbooks), EMP1_PK), solvent ? netExpected : 0);
    }
}
