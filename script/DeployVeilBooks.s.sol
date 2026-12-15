// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Script} from "forge-std/Script.sol";
import {VeilBooks} from "../src/VeilBooks.sol";

contract DeployVeilBooks is Script {
    /// @dev BSC Testnet (chainId 97) ERC-7984 cUSDCMock wrapper.
    address internal constant BSC_TESTNET_CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external returns (VeilBooks deployed) {
        address confidentialToken = vm.envOr("CONFIDENTIAL_TOKEN", BSC_TESTNET_CUSDC);

        vm.startBroadcast();
        deployed = new VeilBooks(confidentialToken);
        vm.stopBroadcast();
    }
}
