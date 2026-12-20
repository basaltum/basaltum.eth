(function () {
  "use strict";

  const CONTRACT_ADDRESS = "0x37FE3F31193CcFD4c58B98f033Bb56Ea8bDBF304";
  const RPC_URLS = [
    "https://ethereum-rpc.publicnode.com",
    "https://eth.llamarpc.com",
    "https://1rpc.io/eth"
  ];

  const ABI = [
    "function floorPrice() view returns (uint256)",
    "function backingReserve() view returns (uint256)",
    "function totalBorrowed() view returns (uint256)",
    "function totalSupply() view returns (uint256)",
    "function totalStaked() view returns (uint256)",
    "function stakingEthReserved() view returns (uint256)"
  ];

  const I18N = {
    es: {
      "nav.home": "Inicio",
      "nav.mechanisms": "Mecanismos",
      "nav.economics": "Modelo Económico",
      "nav.parameters": "Parámetros",
      "nav.security": "Seguridad",
      "nav.whitepaper": "Whitepaper",
      "nav.legal": "Aviso Legal",
      "nav.launch": "Abrir App",
      "wp.print": "Imprimir / PDF",
      "wp.tocTitle": "Índice del Documento",
      "hero.pillLive": "Activo en Ethereum Mainnet (L1)",
      "hero.pillImmutable": "Inmutable • Sin Owner • Sin Oráculos",
      "hero.title": "Dinero autónomo en Ethereum con <span class=\"hl\">Precio Piso en ETH</span> que solo sube.",
      "hero.lead": "Basaltum (BALT) es un contrato inteligente único, sin administrador ni dependencias externas. Combina liquidez perpetua respaldada en ETH nativo, préstamos renovables al 90% LTV sin liquidaciones por volatilidad y rendimiento real en ETH.",
      "hero.ctaApp": "Lanzar Aplicación (app.basaltum.org)",
      "hero.ctaWp": "Leer Whitepaper",
      "contract.label": "Contrato Oficial Verificado — Ethereum Mainnet (Bloque 26592930)",
      "contract.copy": "Copiar",
      "contract.copied": "Copiado ✓",
      "telemetry.title": "Telemetría On-Chain en Vivo — Lectura Directa desde Ethereum L1",
      "telemetry.loading": "Consultando Ethereum Mainnet…",
      "telemetry.live": "En vivo • Mainnet",
      "telemetry.fallback": "Verificable on-chain (RPC no disponible)",
      "telemetry.floor": "Precio Piso Contable",
      "telemetry.backing": "Respaldo Contable Total",
      "telemetry.supply": "Suministro en Circulación",
      "telemetry.solvency": "Prueba de Solvencia Física",
      "telemetry.solvent": "SOLVENTE",
      "telemetry.liquidSub": "Reserva líquida",
      "telemetry.stakedSub": "En staking",
      "telemetry.coverageSub": "Cobertura física",
      "telemetry.genesisSub": "Génesis: 0.001000 ETH",
      "telemetry.liquidInit": "Reserva líquida: —",
      "telemetry.stakedInit": "En staking: —",
      "telemetry.solvencyInit": "Balance ETH vs pasivos",
      "mech.eyebrow": "Arquitectura del Núcleo",
      "mech.c1Num": "01 • SWAP INTEGRADO",
      "mech.c2Num": "02 • PRÉSTAMOS SIN ORÁCULOS",
      "mech.c2Formula": "90% principal + 9% interés máx. (180d) + 1% keeper = 100% V₀",
      "mech.c3Num": "03 • RENDIMIENTO REAL",
      "mech.c3Formula": "0% inflación de tokens • escala 1e36 • 0 wei atrapados",
      "mech.c4Formula": "Colateral mínimo 0.50 ETH → propina mínima 0.005 ETH",
      "mech.title": "Cuatro motores que se refuerzan en un solo contrato",
      "mech.desc": "Sin servidores centrales, sin tokens de gobernanza y sin emisión inflacionaria. Toda actividad económica alimenta la bóveda en ETH nativo.",
      "mech.c1Title": "Liquidez perpetua y Precio Piso no decreciente",
      "mech.c1Desc": "El contrato actúa como emisor y comprador de último recurso en cualquier bloque. Acuñar (mint) tiene una prima del 3% y quemar (burn) una comisión del 2%; el 70% de cada ingreso permanece en la reserva de respaldo, elevando matemáticamente el valor piso de cada BALT.",
      "mech.c2Title": "Crédito al 90% LTV inmune a caídas de mercado",
      "mech.c2Desc": "Bloquea tus BALT y recibe el 90% de su valor piso en ETH nativo por períodos de 180 días renovables indefinidamente (0.05% diario sobre el valor piso inicial). Al no depender de oráculos externos, ningún desplome del mercado secundario puede liquidar un préstamo vigente.",
      "mech.c3Title": "Staking 100% en ETH nativo sin bloqueos",
      "mech.c3Desc": "Los participantes que bloquean BALT (mínimo 0.05 ETH en valor piso) reciben el 30% de las comisiones de swaps, intereses de préstamos y excedentes de liquidación en un flujo suavizado de 7 días en ETH nativo. Retira en cualquier bloque con exit() o migra atómicamente con exitTo().",
      "mech.c4Title": "Mantenimiento abierto y sin permisos",
      "mech.c4Desc": "Si un préstamo supera su fecha de vencimiento sin renovarse ni repagarse, cualquier operador externo puede liquidarlo individualmente o en lote. El colateral se quema permanentemente, el keeper cobra el 1% de V₀ en ETH y el excedente restante capitaliza a los tenedores y stakers.",
      "econ.eyebrow": "Contabilidad Segregada",
      "econ.title": "Respaldo verificable sin confiar en address(this).balance",
      "econ.desc": "Basaltum aísla su contabilidad interna frente a envíos forzados de ETH y exige que la reserva líquida cubra en todo momento la redención completa de todo el suministro desbloqueado.",
      "econ.eqLabel": "Identidad del Precio Piso y Corrida Bancaria",
      "econ.eqMain": "P_piso = (R_líquido + B_prestado) / S_total\u00a0\u00a0|\u00a0\u00a0R_líquido − (U × P_piso) ≥ 0.10 × ∑ V₀",
      "econ.eqDesc": "Donde R_líquido es el ETH físico disponible en bóveda, B_prestado es el principal activo respaldado por colateral inmovilizado y U es el suministro libre no bloqueado en préstamos. Incluso ante una redención simultánea del 100% del suministro libre, la bóveda mantiene un excedente líquido reservado para intereses y liquidaciones.",
      "econ.b1Title": "Lanzamiento Justo (0% Pre-minado)",
      "econ.b1Desc": "Ninguna cuenta recibió tokens gratuitos. El génesis en el bloque 26592930 ancló 0.01 ETH (10 BALT) de forma permanente en 0x...dEaD a 0.001 ETH/BALT.",
      "econ.b2Title": "ETH Nativo Puro",
      "econ.b2Desc": "Sin envoltorios, sin LSTs (wstETH/rETH) y sin stablecoins. Se elimina el riesgo de gobernanza, depeg o fallo de contratos de terceros.",
      "econ.b3Title": "Composabilidad Limpia",
      "econ.b3Desc": "Transferencias ERC-20 con 0% de comisión. Sin ERC20Permit (ecrecover) para minimizar deuda criptográfica a largo plazo, y con funciones *For / *To listas para periféricos.",
      "param.eyebrow": "Constantes On-Chain",
      "param.title": "Parámetros inmutables de Basaltum",
      "param.desc": "Grabados en el bytecode desplegado en Ethereum Mainnet. Ninguna llave ni votación puede modificar estos valores.",
      "param.thMod": "Módulo",
      "param.thParam": "Parámetro",
      "param.thVal": "Valor Mainnet",
      "param.thNote": "Regla técnica",
      "param.r1m": "Génesis",
      "param.r1n": "Acuñó 10 BALT iniciales a 0.001 ETH/BALT enviados a 0x...dEaD.",
      "param.r2m": "Swap",
      "param.r2n": "Costo ida y vuelta de 4.94%. Define banda natural [0.98×, 1.0309×] del piso.",
      "param.r3m": "Reparto",
      "param.r3n": "Aplicado a swaps, intereses y liquidaciones. Con totalStaked == 0, 100% a reserva.",
      "param.r4m": "Préstamos",
      "param.r4n": "Principal en ETH nativo; 10% retenido en reserva líquida para interés y propina.",
      "param.r5m": "Préstamos",
      "param.r5n": "Interés lineal por segundo (mínimo 1 día), topado en 9% V₀ por período renovable.",
      "param.r6m": "Préstamos",
      "param.r6n": "Expresado en valor piso (wei). Garantiza propina mínima de 0.005 ETH por liquidación.",
      "param.r7m": "Keepers",
      "param.r7n": "Liquidación individual o en lote sin permisos tras vencer dueDate.",
      "param.r8m": "Staking",
      "param.r8n": "Flujo móvil continuo (escala 1e36). Barrido automático a reserva si el pool queda vacío.",
      "sec.eyebrow": "Seguridad y Verificación",
      "sec.title": "No confíes: verifica el bytecode y las 11 invariantes",
      "sec.desc": "Validado con 29 suites unitarias y adversariales, 125,000 llamadas de fuzzing con estado sobre 11 invariantes y análisis estático con Slither (0 hallazgos críticos, altos o medios).",
      "sec.i1t": "Monotonicidad y solvencia física",
      "sec.i1d": "floorPrice(t+1) ≥ floorPrice(t) y balance físico de ETH ≥ backingReserve + stakingEthReserved en toda transición.",
      "sec.i2t": "Protección de reentrancia EIP-1153",
      "sec.i2d": "Patrón estricto CEI con ReentrancyGuardTransient verificado contra ataques en las 10 rutas de salida de ETH.",
      "sec.i3t": "Aislamiento de envíos forzados",
      "sec.i3d": "receive(), fallback() y transferencias de BALT hacia el propio contrato revierten; ETH forzado vía selfdestruct no altera el precio.",
      "sec.i4t": "Cero ETH atrapado en staking",
      "sec.i4d": "Al vaciarse totalStaked, el remanente no devengado y el polvo de redondeo regresan automáticamente al wei exacto a backingReserve.",
      "sec.i5t": "Migración y compatibilidad con contratos",
      "sec.i5d": "claimRewardsTo() y exitTo() evitan fondos retenidos en contratos sin receive() y habilitan migraciones atómicas de billetera.",
      "sec.i6t": "Interfaz 100% estática y sin backend",
      "sec.i6d": "Sin servidores propios, sin rastreadores, sin CDNs externos, con CSP estricto y espejo descentralizado vía IPFS / ENS.",
      "ver.contract": "Contrato (Mainnet)",
      "ver.block": "Bloque de despliegue",
      "ver.compiler": "Compilador",
      "ver.size": "Bytecode Runtime",
      "ver.sizeVal": "12,516 bytes (50% límite EIP-170)",
      "ver.ens": "Acceso Descentralizado",
      "ver.btnEtherscan": "Ver Código en Etherscan ↗",
      "ver.btnSourcify": "Ver Exact Match en Sourcify ↗",
      "ver.btnGithub": "Ver Código en GitHub ↗",
      "ver.btnWp": "Consultar Whitepaper Técnico Completo",
      "cta.title": "Interactúa directo con el contrato en Ethereum",
      "cta.desc": "Opera en modo solo lectura o conecta tu billetera para acuñar, quemar, tomar préstamos renovables, hacer staking en ETH o verificar la solvencia en tiempo real.",
      "cta.btnApp": "Abrir Panel (app.basaltum.org)",
      "cta.btnWp": "Leer Whitepaper",
      "footer.desc": "Protocolo autónomo, inmutable y sin custodios sobre Ethereum Mainnet. Licencia MIT.",
      "footer.author": "Autor:"
    },
    en: {
      "nav.home": "Home",
      "nav.mechanisms": "Mechanisms",
      "nav.economics": "Economics",
      "nav.parameters": "Parameters",
      "nav.security": "Security",
      "nav.whitepaper": "Whitepaper",
      "nav.legal": "Legal & Risks",
      "nav.launch": "Launch App",
      "wp.print": "Print / PDF",
      "wp.tocTitle": "Table of Contents",
      "hero.pillLive": "Live on Ethereum Mainnet (L1)",
      "hero.pillImmutable": "Immutable • Ownerless • Oracle-Free",
      "hero.title": "Autonomous Ethereum money with a <span class=\"hl\">strictly rising ETH floor</span>.",
      "hero.lead": "Basaltum (BALT) is a single, ownerless smart contract with zero external dependencies. It combines perpetual native-ETH liquidity, oracle-free 90% LTV renewable loans immune to market volatility, and real ETH yield.",
      "hero.ctaApp": "Launch App (app.basaltum.org)",
      "hero.ctaWp": "Read Whitepaper",
      "contract.label": "Official Verified Contract — Ethereum Mainnet (Block 26592930)",
      "contract.copy": "Copy",
      "contract.copied": "Copied ✓",
      "telemetry.title": "Live On-Chain Telemetry — Read Directly from Ethereum L1",
      "telemetry.loading": "Querying Ethereum Mainnet…",
      "telemetry.live": "Live • Mainnet",
      "telemetry.fallback": "Verifiable on-chain (RPC unavailable)",
      "telemetry.floor": "Accounting Floor Price",
      "telemetry.backing": "Total Accounting Backing",
      "telemetry.supply": "Total Supply",
      "telemetry.solvency": "Physical Solvency Proof",
      "telemetry.solvent": "SOLVENT",
      "telemetry.liquidSub": "Liquid reserve",
      "telemetry.stakedSub": "Staked",
      "telemetry.coverageSub": "Physical coverage",
      "telemetry.genesisSub": "Genesis: 0.001000 ETH",
      "telemetry.liquidInit": "Liquid reserve: —",
      "telemetry.stakedInit": "Staked: —",
      "telemetry.solvencyInit": "ETH balance vs liabilities",
      "mech.eyebrow": "Core Architecture",
      "mech.c1Num": "01 • INTEGRATED SWAP",
      "mech.c2Num": "02 • ORACLE-FREE LOANS",
      "mech.c2Formula": "90% principal + 9% max interest (180d) + 1% keeper = 100% V₀",
      "mech.c3Num": "03 • REAL YIELD",
      "mech.c3Formula": "0% token inflation • 1e36 scale • 0 wei trapped",
      "mech.c4Formula": "0.50 ETH min collateral → 0.005 ETH min tip",
      "mech.title": "Four reinforcing engines inside a single contract",
      "mech.desc": "No central servers, no governance tokens, and zero inflationary emissions. Every protocol action strengthens the native ETH vault.",
      "mech.c1Title": "Perpetual liquidity & non-decreasing Floor Price",
      "mech.c1Desc": "The contract acts as issuer and buyer of last resort on any block. Minting carries a 3% premium and burning a 2% fee; 70% of all revenue stays in the backing reserve, mathematically raising the floor value of every BALT.",
      "mech.c2Title": "90% LTV credit immune to market crashes",
      "mech.c2Desc": "Lock BALT and borrow 90% of its floor value in native ETH for 180-day terms renewable indefinitely (0.05% daily on initial floor value). With zero price oracles, secondary market volatility cannot liquidate an active loan.",
      "mech.c3Title": "100% native ETH staking with no lockups",
      "mech.c3Desc": "Stakers (0.05 ETH floor minimum) earn 30% of swap fees, loan interest, and liquidation surplus streamed smoothly over 7 days in native ETH. Exit on any block with exit() or migrate atomically via exitTo().",
      "mech.c4Title": "Permissionless keeper maintenance",
      "mech.c4Desc": "If a loan passes its due date without being extended or repaid, anyone can liquidate it solo or in batches. Collateral is permanently burned, the keeper earns 1% of V₀ in ETH, and the remaining surplus accrues to holders and stakers.",
      "econ.eyebrow": "Segregated Accounting",
      "econ.title": "Verifiable backing without trusting address(this).balance",
      "econ.desc": "Basaltum isolates internal accounting from forced ETH sends and mathematically requires liquid ETH to cover full redemption of the entire unlocked supply at all times.",
      "econ.eqLabel": "Floor Price & Bank-Run Identity",
      "econ.eqMain": "P_floor = (R_liquid + B_borrowed) / S_total\u00a0\u00a0|\u00a0\u00a0R_liquid − (U × P_floor) ≥ 0.10 × ∑ V₀",
      "econ.eqDesc": "Where R_liquid is physical ETH held in the vault, B_borrowed is active loan principal backed by locked collateral, and U is unlocked supply. Even under a simultaneous 100% redemption of free supply, the vault retains a liquid buffer reserved for interest and liquidations.",
      "econ.b1Title": "Fair Launch (0% Pre-Mine)",
      "econ.b1Desc": "No address received free tokens. Block 26592930 genesis permanently anchored 0.01 ETH (10 BALT) to 0x...dEaD at 0.001 ETH/BALT.",
      "econ.b2Title": "Pure Native ETH",
      "econ.b2Desc": "No wrapped assets, no LSTs (wstETH/rETH), and no stablecoins—eliminating third-party smart contract, governance, and depeg risk.",
      "econ.b3Title": "Clean Composability",
      "econ.b3Desc": "0% fee ERC-20 transfers. No ERC20Permit (ecrecover) to avoid long-term off-chain ECDSA dependencies, with *For / *To hooks ready for non-custodial peripherals.",
      "param.eyebrow": "On-Chain Constants",
      "param.title": "Immutable parameters of Basaltum",
      "param.desc": "Hardcoded in the bytecode deployed on Ethereum Mainnet. No admin key or governance vote can alter these rules.",
      "param.thMod": "Module",
      "param.thParam": "Parameter",
      "param.thVal": "Mainnet Value",
      "param.thNote": "Technical rule",
      "param.r1m": "Genesis",
      "param.r1n": "Minted 10 initial BALT at 0.001 ETH/BALT sent permanently to 0x...dEaD.",
      "param.r2m": "Swap",
      "param.r2n": "4.94% round-trip cost. Establishes natural [0.98×, 1.0309×] DEX arbitrage band.",
      "param.r3m": "Split",
      "param.r3n": "Uniform across swaps, interest, and liquidations. When totalStaked == 0, 100% to reserve.",
      "param.r4m": "Loans",
      "param.r4n": "Native ETH principal; 10% retained in liquid reserve for interest and keeper tip.",
      "param.r5m": "Loans",
      "param.r5n": "Linear per second (1-day min), capped at 9% V₀ per renewable term.",
      "param.r6m": "Loans",
      "param.r6n": "Denominated in floor value (wei). Guarantees a 0.005 ETH minimum liquidation tip.",
      "param.r7m": "Keepers",
      "param.r7n": "Permissionless solo or batch liquidation once dueDate passes.",
      "param.r8m": "Staking",
      "param.r8n": "Rolling 7-day stream (1e36 scale). Automatic sweep to reserve when pool empties.",
      "sec.eyebrow": "Security & Verification",
      "sec.title": "Don't trust: verify the bytecode and all 11 invariants",
      "sec.desc": "Validated across 29 unit and adversarial test suites, 125,000 stateful fuzz calls over 11 invariants, and Slither static analysis (0 critical, high, or medium findings).",
      "sec.i1t": "Monotonicity & physical solvency",
      "sec.i1d": "floorPrice(t+1) ≥ floorPrice(t) and physical ETH balance ≥ backingReserve + stakingEthReserved across every transition.",
      "sec.i2t": "EIP-1153 reentrancy protection",
      "sec.i2d": "Strict CEI pattern with ReentrancyGuardTransient tested against attacks on all 10 ETH outflow paths.",
      "sec.i3t": "Forced-ETH isolation",
      "sec.i3d": "receive(), fallback(), and direct BALT transfers to the contract revert; forced selfdestruct ETH cannot distort pricing.",
      "sec.i4t": "Zero trapped staking ETH",
      "sec.i4d": "When totalStaked reaches 0, unallocated rewards and rounding dust sweep back to backingReserve to the exact wei.",
      "sec.i5t": "Smart-wallet migration ready",
      "sec.i5d": "claimRewardsTo() and exitTo() prevent stuck rewards in contracts without receive() and enable atomic wallet migration.",
      "sec.i6t": "100% static, serverless interface",
      "sec.i6d": "No proprietary backend, no trackers, no external CDNs, strict CSP headers, and decentralized IPFS / ENS mirror.",
      "ver.contract": "Contract (Mainnet)",
      "ver.block": "Deployment Block",
      "ver.compiler": "Compiler",
      "ver.size": "Runtime Bytecode",
      "ver.sizeVal": "12,516 bytes (50% of EIP-170 limit)",
      "ver.ens": "Decentralized Access",
      "ver.btnEtherscan": "View Verified Code on Etherscan ↗",
      "ver.btnSourcify": "View Exact Match on Sourcify ↗",
      "ver.btnGithub": "View Source on GitHub ↗",
      "ver.btnWp": "Read Full Technical Whitepaper",
      "cta.title": "Interact directly with the Ethereum contract",
      "cta.desc": "Inspect live solvency in read-only mode or connect your wallet to mint, burn, open renewable loans, or stake for native ETH yield.",
      "cta.btnApp": "Open App (app.basaltum.org)",
      "cta.btnWp": "Read Whitepaper",
      "footer.desc": "Autonomous, immutable, non-custodial protocol on Ethereum Mainnet. MIT License.",
      "footer.author": "Author:"
    }
  };

  let currentLang = detectLang();
  let lastMetrics = null;

  function detectLang() {
    try {
      const saved = localStorage.getItem("basaltum_lang");
      if (saved === "es" || saved === "en") return saved;
    } catch (_) {}
    return "en";
  }

  function t(key) {
    return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
  }

  function applyLanguage(lang) {
    currentLang = lang === "en" ? "en" : "es";
    document.documentElement.lang = currentLang;
    try {
      localStorage.setItem("basaltum_lang", currentLang);
    } catch (_) {}

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });

    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      const key = el.getAttribute("data-i18n-html");
      el.innerHTML = t(key);
    });

    document.querySelectorAll("[data-lang-block]").forEach((el) => {
      const blockLang = el.getAttribute("data-lang-block");
      el.classList.toggle("hidden", blockLang !== currentLang);
    });

    const toggleBtn = document.getElementById("langToggle");
    if (toggleBtn) {
      toggleBtn.textContent = currentLang === "en" ? "EN | es" : "en | ES";
    }

    syncTableLabels();

    if (lastMetrics) {
      renderMetrics(lastMetrics);
    }
  }

  function syncTableLabels() {
    document.querySelectorAll("table").forEach((table) => {
      const headers = Array.from(table.querySelectorAll("thead th")).map((th) =>
        th.textContent.trim()
      );
      if (!headers.length) return;
      table.querySelectorAll("tbody tr").forEach((tr) => {
        Array.from(tr.children).forEach((cell, idx) => {
          if (headers[idx]) {
            cell.setAttribute("data-label", headers[idx]);
          }
        });
      });
    });
  }

  function fmtEth(wei, decimals) {
    const val = Number(window.ethers.formatEther(wei));
    return val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function renderMetrics(m) {
    const elFloor = document.getElementById("mFloor");
    const elFloorSub = document.getElementById("mFloorSub");
    const elBacking = document.getElementById("mBacking");
    const elBackingSub = document.getElementById("mBackingSub");
    const elSupply = document.getElementById("mSupply");
    const elSupplySub = document.getElementById("mSupplySub");
    const elSolvency = document.getElementById("mSolvency");
    const elSolvencySub = document.getElementById("mSolvencySub");
    const pill = document.getElementById("rpcStatusPill");

    if (!elFloor) return;

    const totalBacking = m.backingReserve + m.totalBorrowed;
    const liabilities = m.backingReserve + m.stakingEthReserved;
    const isSolvent = m.ethBalance >= liabilities;
    const covPct = liabilities > 0n
      ? Number((m.ethBalance * 10000n) / liabilities) / 100
      : 100;

    elFloor.textContent = `${fmtEth(m.floorPrice, 6)} ETH`;
    elFloorSub.textContent = t("telemetry.genesisSub");

    elBacking.textContent = `${fmtEth(totalBacking, 4)} ETH`;
    elBackingSub.textContent = `${t("telemetry.liquidSub")}: ${fmtEth(m.backingReserve, 4)} ETH`;

    elSupply.textContent = `${fmtEth(m.totalSupply, 2)} BALT`;
    elSupplySub.textContent = `${t("telemetry.stakedSub")}: ${fmtEth(m.totalStaked, 2)} BALT`;

    elSolvency.textContent = isSolvent ? t("telemetry.solvent") : "CHECK";
    elSolvency.className = `metric-v ${isSolvent ? "ok" : ""}`;
    elSolvencySub.textContent = `${t("telemetry.coverageSub")}: ${covPct.toFixed(2)}%`;

    if (pill) {
      pill.className = "pill pill-live";
      pill.textContent = t("telemetry.live");
    }
  }

  async function fetchLiveMetrics() {
    if (document.body.getAttribute("data-page") !== "home") return;
    if (typeof window.ethers === "undefined") return;

    const pill = document.getElementById("rpcStatusPill");

    for (const url of RPC_URLS) {
      try {
        const provider = new window.ethers.JsonRpcProvider(url, 1, { staticNetwork: true });
        const contract = new window.ethers.Contract(CONTRACT_ADDRESS, ABI, provider);

        const [
          floorPrice,
          backingReserve,
          totalBorrowed,
          totalSupply,
          totalStaked,
          stakingEthReserved,
          ethBalance
        ] = await Promise.all([
          contract.floorPrice(),
          contract.backingReserve(),
          contract.totalBorrowed(),
          contract.totalSupply(),
          contract.totalStaked(),
          contract.stakingEthReserved(),
          provider.getBalance(CONTRACT_ADDRESS)
        ]);

        lastMetrics = {
          floorPrice,
          backingReserve,
          totalBorrowed,
          totalSupply,
          totalStaked,
          stakingEthReserved,
          ethBalance
        };
        renderMetrics(lastMetrics);
        return;
      } catch (_) {
        // Try next public RPC endpoint
      }
    }

    if (pill) {
      pill.textContent = t("telemetry.fallback");
    }
  }

  function setupEvents() {
    const langBtn = document.getElementById("langToggle");
    if (langBtn) {
      langBtn.addEventListener("click", () => {
        applyLanguage(currentLang === "es" ? "en" : "es");
      });
    }

    const menuBtn = document.getElementById("menuToggle");
    const navLinks = document.getElementById("navLinks");
    if (menuBtn && navLinks) {
      menuBtn.addEventListener("click", () => {
        navLinks.classList.toggle("open");
      });
      navLinks.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => navLinks.classList.remove("open"));
      });
    }

    const copyBtn = document.getElementById("copyContractBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(CONTRACT_ADDRESS);
          copyBtn.textContent = t("contract.copied");
          setTimeout(() => {
            copyBtn.textContent = t("contract.copy");
          }, 1800);
        } catch (_) {}
      });
    }

    const printBtn = document.getElementById("printWpBtn");
    if (printBtn) {
      printBtn.addEventListener("click", () => window.print());
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    setupEvents();
    applyLanguage(currentLang);
    fetchLiveMetrics();
  });
})();