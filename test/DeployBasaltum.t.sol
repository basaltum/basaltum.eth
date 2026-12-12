// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployBasaltum} from "../script/DeployBasaltum.s.sol";
import {Basaltum} from "../src/Basaltum.sol";

contract DeployBasaltumTest is Test {
    DeployBasaltum internal deployer;

    function setUp() public {
        deployer = new DeployBasaltum();
        vm.deal(address(this), 20 ether);
        vm.deal(address(deployer), 20 ether);
        vm.deal(msg.sender, 20 ether);
    }

    function test_DeployValidationAndSuccess() public {
        // 1. Revert when chainId does not match EXPECTED_CHAIN_ID
        vm.setEnv("EXPECTED_CHAIN_ID", "1");
        vm.chainId(11155111);

        vm.expectRevert(
            abi.encodeWithSelector(DeployBasaltum.UnexpectedChainId.selector, 1, 11155111)
        );
        deployer.run();

        // 2. Revert on out-of-range GENESIS_SEED_WEI and MIN_COLLATERAL_WEI
        vm.chainId(31337);
        vm.setEnv("EXPECTED_CHAIN_ID", "31337");
        vm.setEnv("GENESIS_SEED_WEI", vm.toString(uint256(0.005 ether)));
        vm.setEnv("MIN_COLLATERAL_WEI", vm.toString(uint256(0.5 ether)));
        vm.expectRevert(
            abi.encodeWithSelector(
                DeployBasaltum.InvalidDeployParam.selector, "GENESIS_SEED_WEI", 0.005 ether
            )
        );
        deployer.run();

        vm.setEnv("GENESIS_SEED_WEI", vm.toString(uint256(0.1 ether + 1)));
        vm.expectRevert(
            abi.encodeWithSelector(
                DeployBasaltum.InvalidDeployParam.selector, "GENESIS_SEED_WEI", 0.1 ether + 1
            )
        );
        deployer.run();

        vm.setEnv("GENESIS_SEED_WEI", vm.toString(uint256(0.1 ether)));
        vm.setEnv("MIN_COLLATERAL_WEI", vm.toString(uint256(101 ether)));
        vm.expectRevert(
            abi.encodeWithSelector(
                DeployBasaltum.InvalidDeployParam.selector, "MIN_COLLATERAL_WEI", 101 ether
            )
        );
        deployer.run();

        // 3. Succeed when chainId and params are valid
        vm.setEnv("GENESIS_SEED_WEI", vm.toString(uint256(0.1 ether)));
        vm.setEnv("MIN_COLLATERAL_WEI", vm.toString(uint256(0.5 ether)));

        Basaltum deployed = deployer.run();

        assertEq(deployed.name(), "Basaltum");
        assertEq(deployed.symbol(), "BALT");
        assertEq(deployed.floorPrice(), 0.001 ether);
        assertEq(deployed.backingReserve(), 0.1 ether);
        assertEq(deployed.MIN_COLLATERAL_FLOOR_VALUE(), 0.5 ether);
    }
}