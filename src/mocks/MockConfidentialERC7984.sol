// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialERC7984} from "../interfaces/IVeilBooksToken.sol";
import {MockERC20} from "./MockERC20.sol";

/// @title MockConfidentialERC7984
/// @notice Local ERC-7984 wrapper that mirrors cUSDCMock runtime semantics:
///         - transfers of insufficient balance move zero instead of reverting
///         - confidentialTransferFrom returns the actually transferred amount and grants a
///           transient ACL allowance on it to msg.sender
///         - every persisted balance handle is retained for the token contract (allowThis)
contract MockConfidentialERC7984 is IConfidentialERC7984, ZamaMultiChainConfig {
    MockERC20 public immutable underlyingToken;
    string public name;
    string public symbol;
    uint8 public constant decimals = 6;

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;
    mapping(bytes32 => address) private _unwrapRequests;
    euint64 private _totalSupply;

    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event ConfidentialTransfer(address indexed from, address indexed to, euint64 amount);
    event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, euint64 amount);
    event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, uint64 cleartextAmount);

    error UnauthorizedSpender();
    error UnauthorizedEncryptedAmount();
    error InvalidReceiver();
    error InvalidSender();
    error InvalidUnwrapRequest();
    error AmountTooLarge();
    error TransferFailed();

    constructor(MockERC20 underlyingToken_, string memory name_, string memory symbol_) {
        underlyingToken = underlyingToken_;
        name = name_;
        symbol = symbol_;
    }

    function underlying() external view override returns (address) {
        return address(underlyingToken);
    }

    function confidentialBalanceOf(address account) external view override returns (euint64) {
        return _balances[account];
    }

    function confidentialTotalSupply() external view returns (euint64) {
        return _totalSupply;
    }

    function isOperator(address holder, address spender) public view override returns (bool) {
        // Operator expiry mirrors ERC-7984 deadline semantics; one-block drift is acceptable.
        // forge-lint: disable-next-line(block-timestamp)
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    function setOperator(address operator, uint48 until) external override {
        _operators[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    function confidentialTransfer(address to, euint64 amount) external override returns (euint64) {
        if (!FHE.isAllowed(amount, msg.sender)) revert UnauthorizedEncryptedAmount();
        return _transfer(msg.sender, to, amount);
    }

    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        override
        returns (euint64)
    {
        return _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function confidentialTransferFrom(address from, address to, euint64 amount)
        external
        override
        returns (euint64)
    {
        if (!FHE.isAllowed(amount, msg.sender)) revert UnauthorizedEncryptedAmount();
        if (!isOperator(from, msg.sender)) revert UnauthorizedSpender();
        euint64 transferred = _transfer(from, to, amount);
        FHE.allowTransient(transferred, msg.sender);
        return transferred;
    }

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external override returns (euint64) {
        if (!isOperator(from, msg.sender)) revert UnauthorizedSpender();
        euint64 transferred = _transfer(from, to, FHE.fromExternal(encryptedAmount, inputProof));
        FHE.allowTransient(transferred, msg.sender);
        return transferred;
    }

    function wrap(address to, uint256 amount) external override returns (euint64) {
        if (amount > type(uint64).max) revert AmountTooLarge();
        if (to == address(0)) revert InvalidReceiver();
        if (!underlyingToken.transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        // Safe: the amount > type(uint64).max check above bounds the cast.
        // forge-lint: disable-next-line(unsafe-typecast)
        euint64 wrapped = _mint(to, FHE.asEuint64(uint64(amount)));
        FHE.allowTransient(wrapped, msg.sender);
        return wrapped;
    }

    function unwrap(address from, address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        override
        returns (bytes32)
    {
        return _unwrap(from, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function unwrap(address from, address to, euint64 amount) external returns (bytes32) {
        if (!FHE.isAllowed(amount, msg.sender)) revert UnauthorizedEncryptedAmount();
        return _unwrap(from, to, amount);
    }

    function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes calldata decryptionProof)
        external
    {
        address to = _unwrapRequests[unwrapRequestId];
        if (to == address(0)) revert InvalidUnwrapRequest();
        delete _unwrapRequests[unwrapRequestId];

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = unwrapRequestId;
        bytes memory cleartexts = abi.encode(unwrapAmountCleartext);
        FHE.checkSignatures(handles, cleartexts, decryptionProof);

        if (!underlyingToken.transfer(to, unwrapAmountCleartext)) revert TransferFailed();
        // FHE verifier calls are trusted protocol calls, not attacker-controlled reentrancy vectors.
        // forge-lint: disable-next-line(reentrancy-events)
        emit UnwrapFinalized(to, unwrapRequestId, unwrapAmountCleartext);
    }

    function _mint(address to, euint64 amount) internal returns (euint64 transferred) {
        if (to == address(0)) revert InvalidReceiver();
        return _update(address(0), to, amount);
    }

    function _unwrap(address from, address to, euint64 amount) internal returns (bytes32) {
        if (to == address(0)) revert InvalidReceiver();
        if (from == address(0)) revert InvalidSender();
        if (from != msg.sender && !isOperator(from, msg.sender)) revert UnauthorizedSpender();

        euint64 burned = _update(from, address(0), amount);
        FHE.makePubliclyDecryptable(burned);

        bytes32 unwrapRequestId = euint64.unwrap(burned);
        _unwrapRequests[unwrapRequestId] = to;
        // forge-lint: disable-next-line(reentrancy-events)
        emit UnwrapRequested(to, unwrapRequestId, burned);
        return unwrapRequestId;
    }

    function _transfer(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        if (from == address(0)) revert InvalidSender();
        if (to == address(0)) revert InvalidReceiver();
        return _update(from, to, amount);
    }

    function _update(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        ebool success;
        euint64 ptr;

        if (from == address(0)) {
            (success, ptr) = _tryIncrease(_totalSupply, amount);
            FHE.allowThis(ptr);
            _totalSupply = ptr;
        } else {
            euint64 fromBalance = _balances[from];
            (success, ptr) = _tryDecrease(fromBalance, amount);
            FHE.allowThis(ptr);
            FHE.allow(ptr, from);
            _balances[from] = ptr;
        }

        transferred = FHE.select(success, amount, FHE.asEuint64(0));

        if (to == address(0)) {
            ptr = FHE.sub(_totalSupply, transferred);
            FHE.allowThis(ptr);
            _totalSupply = ptr;
        } else {
            euint64 toBalance = _balances[to];
            ptr = FHE.add(toBalance, transferred);
            FHE.allowThis(ptr);
            FHE.allow(ptr, to);
            _balances[to] = ptr;
        }

        if (from != address(0)) FHE.allow(transferred, from);
        if (to != address(0)) FHE.allow(transferred, to);
        FHE.allowThis(transferred);

        // forge-lint: disable-next-line(reentrancy-events)
        emit ConfidentialTransfer(from, to, transferred);
    }

    function _tryIncrease(euint64 oldValue, euint64 delta) internal returns (ebool success, euint64 updated) {
        if (!FHE.isInitialized(oldValue)) {
            return (FHE.asEbool(true), delta);
        }
        euint64 newValue = FHE.add(oldValue, delta);
        success = FHE.ge(newValue, oldValue);
        updated = FHE.select(success, newValue, oldValue);
    }

    function _tryDecrease(euint64 oldValue, euint64 delta) internal returns (ebool success, euint64 updated) {
        if (!FHE.isInitialized(oldValue)) {
            if (!FHE.isInitialized(delta)) {
                return (FHE.asEbool(true), oldValue);
            }
            return (FHE.eq(delta, uint64(0)), FHE.asEuint64(0));
        }
        success = FHE.ge(oldValue, delta);
        updated = FHE.select(success, FHE.sub(oldValue, delta), oldValue);
    }
}
