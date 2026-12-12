// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {Basaltum} from "../src/Basaltum.sol";
import {ProtocolMath} from "../src/libraries/ProtocolMath.sol";

contract DeployBasaltum is Script {
    error UnexpectedChainId(uint256 expected, uint256 actual);
    error InvalidDeployParam(string param, uint256 value);
    error PostDeployCheckFailed();

    function run() external returns (Basaltum deployed) {
        // Mandatory chain ID protection (31337 = Anvil, 11155111 = Sepolia, 1 = Mainnet)
        uint256 expectedChainId = vm.envUint("EXPECTED_CHAIN_ID");
        if (expectedChainId == 0 || block.chainid != expectedChainId) {
            revert UnexpectedChainId(expectedChainId, block.chainid);
        }

        string memory name = vm.envOr("TOKEN_NAME", string("Basaltum"));
        string memory symbol = vm.envOr("TOKEN_SYMBOL", string("BALT"));

        // L1 recommended defaults: 0.10 ETH genesis seed, 0.50 ETH min loan collateral floor value
        uint256 genesisSeed = vm.envOr("GENESIS_SEED_WEI", uint256(0.1 ether));
        uint256 minCollateral = vm.envOr("MIN_COLLATERAL_WEI", uint256(0.5 ether));

        if (
            genesisSeed < ProtocolMath.MIN_GENESIS_SEED
                || genesisSeed > 10 ether
                || genesisSeed % ProtocolMath.INITIAL_FLOOR_PRICE != 0
        ) {
            revert InvalidDeployParam("GENESIS_SEED_WEI", genesisSeed);
        }
        if (
            minCollateral < ProtocolMath.MIN_COLLATERAL_LOWER_BOUND
                || minCollateral > 100 ether
        ) {
            revert InvalidDeployParam("MIN_COLLATERAL_WEI", minCollateral);
        }

        vm.startBroadcast();
        deployed = new Basaltum{value: genesisSeed}(name, symbol, minCollateral);
        vm.stopBroadcast();

        uint256 expectedInitialSupply =
            (genesisSeed * ProtocolMath.PRECISION) / ProtocolMath.INITIAL_FLOOR_PRICE;
        if (
            deployed.floorPrice() != ProtocolMath.INITIAL_FLOOR_PRICE
                || deployed.backingReserve() != genesisSeed
                || deployed.MIN_COLLATERAL_FLOOR_VALUE() != minCollateral
                || deployed.totalSupply() != expectedInitialSupply
                || deployed.balanceOf(ProtocolMath.DEAD_ADDRESS) != expectedInitialSupply
        ) {
            revert PostDeployCheckFailed();
        }

        console2.log("========================================");
        console2.log("Chain ID:                     ", block.chainid);
        console2.log("Basaltum deployed at:         ", address(deployed));
        console2.log("Deployed bytecode (bytes):    ", address(deployed).code.length);
        console2.log("Token Name / Symbol:          ", name, symbol);
        console2.log("Initial floor price (wei):    ", deployed.floorPrice());
        console2.log("Genesis backing reserve (wei):", deployed.backingReserve());
        console2.log("Genesis total supply (wei):   ", deployed.totalSupply());
        console2.log("Min collateral floor (wei):   ", deployed.MIN_COLLATERAL_FLOOR_VALUE());
        console2.log("========================================");
    }
}