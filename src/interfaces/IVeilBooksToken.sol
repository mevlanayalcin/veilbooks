// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice Minimal ERC-20 surface used for the public underlying token.
interface IERC20Minimal {
    function mint(address to, uint256 amount) external;

    function approve(address spender, uint256 amount) external returns (bool);

    function balanceOf(address account) external view returns (uint256);

    function allowance(address owner, address spender) external view returns (uint256);
}

/// @notice ERC-7984 confidential fungible token surface used by VeilBooks custody.
interface IConfidentialERC7984 {
    function confidentialBalanceOf(address account) external view returns (euint64);

    function confidentialTransfer(address to, euint64 amount) external returns (euint64);

    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64);

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64);

    function setOperator(address operator, uint48 until) external;

    function isOperator(address holder, address spender) external view returns (bool);

    function wrap(address to, uint256 amount) external returns (euint64);

    function unwrap(address from, address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32);

    function underlying() external view returns (address);
}
