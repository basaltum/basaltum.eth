<div align="center">
  <img src="site/favicon-192.png" alt="Basaltum" width="84" />
  <h1>Basaltum (BALT)</h1>
  <p><strong>English</strong> | <a href="README-es.md">Español</a></p>
</div>

---

Basaltum (BALT) is an autonomous, immutable, and ownerless ERC-20 monetary protocol deployed on Ethereum Mainnet and backed exclusively by native ETH.

It integrates a built-in mint/burn reserve with a mathematically non-decreasing floor price, oracle-free 90% LTV renewable loans, native ETH staking yield, and permissionless liquidations. It operates entirely on-chain with no admin keys, no upgrade proxies, no governance capture, and no external price oracles.


OFFICIAL DEPLOYMENT AND ACCESS

Ethereum Mainnet Contract: 0x37FE3F31193CcFD4c58B98f033Bb56Ea8bDBF304

Etherscan: https://etherscan.io/address/0x37FE3F31193CcFD4c58B98f033Bb56Ea8bDBF304

Source Verification: Verified on Etherscan and Sourcify (Exact Match)

Institutional Website: https://basaltum.org

Web dApp: https://app.basaltum.org

Decentralized Frontend (ENS / IPFS): basaltum.eth (https://basaltum.eth.limo)

IPFS CID (dApp): bafybeieukcqkie474jl4fjwrmh4hg4alym37nj7aftokdl2cn7wrvkpavq

Whitepaper: https://basaltum.org/whitepaper.html

Legal Notice: https://basaltum.org/legal.html

Contact: contact@basaltum.org


IMPORTANT NOTICE

Do not send ETH directly to the contract address. Direct transfers revert by design. All interactions must go through the protocol functions (mint, burn, staking, loans, or liquidations).


CORE DESIGN PRINCIPLES

1. Native ETH Backing and Non-Decreasing Floor Price: Every BALT token is minted and burned directly against the contract native ETH reserve under deterministic accounting rules.

2. Oracle-Free 90% LTV Renewable Loans: Collateralized borrowing priced solely against the internal floor price of the protocol, avoiding external price feeds and oracle manipulation risks.

3. Native ETH Staking Yield: Protocol activity accrues yield paid in native ETH directly to stakers on-chain.

4. Permissionless Liquidations: Expired positions can be liquidated by any participant (manually or via script/keeper.sh), keeping protocol solvency self-sustaining.

5. Immutable and Fair Launch: Deployed with zero pre-mine, no ICO or private sale, no pausing switches, and no privileged owner roles.

6. Self-Hosted, Censorship-Resistant Interfaces: Both the dApp (frontend/) and website (site/) are static builds with locally bundled dependencies (zero external CDNs) and are mirrored on IPFS via basaltum.eth.


REPOSITORY STRUCTURE

src/Basaltum.sol : Main immutable ERC-20 and protocol contract

src/core/BasaltumStorage.sol : State layout and storage definitions

src/interfaces/IBasaltum.sol : External protocol interface

src/libraries/ProtocolMath.sol : Deterministic floor, loan, and yield math

test/Basaltum.t.sol : Core unit and integration test suite

test/DeployBasaltum.t.sol : Deployment verification tests

test/invariant/BasaltumHandler.sol : Stateful fuzzing handler

test/invariant/BasaltumInvariant.t.sol : Protocol solvency and floor invariants

script/DeployBasaltum.s.sol : Foundry deployment script

script/keeper.sh : Permissionless liquidation keeper script

frontend/ : Static dApp (app.basaltum.org and IPFS)

site/ : Institutional website, whitepaper, and legal pages

dev/ : Local Anvil development sandbox

foundry.toml : Compiler, fuzz, and invariant configuration

remappings.txt and lib/ : Dependencies (forge-std and openzeppelin-contracts)


BUILD, TEST AND REPRODUCIBLE VERIFICATION

Requires Foundry: https://book.getfoundry.sh/getting-started/installation

Step 1 (clone with submodules): git clone --recurse-submodules https://github.com/basaltum/basaltum.eth.git

Step 2 (enter directory): cd basaltum.eth

Step 3 (compile contracts): forge build

Step 4 (run unit, fuzz, and invariant test suite): forge test -vv


COMPILER AND TEST PARAMETERS (foundry.toml)

Solidity: 0.8.24

EVM Target: cancun

Optimizer: Enabled (200 runs)

Fuzzing: 1000 runs

Invariant Suite: 1000 runs, depth 50, fail_on_revert = false


SECURITY AND DISCLAIMER

Basaltum is immutable, autonomous software provided "as is" without warranties of any kind. Users interact directly with the smart contract at their own risk and should review the verified source code, whitepaper, and legal notice (https://basaltum.org/legal.html) before participating.



