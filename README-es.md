<div align="center">
  <img src="site/favicon-192.png" alt="Basaltum" width="84" />
  <h1>Basaltum (BALT)</h1>
  <p><a href="README.md">English</a> | <strong>Español</strong></p>
</div>

---

Basaltum (BALT) es un protocolo monetario ERC-20 autonomo, inmutable y sin propietarios desplegado en Ethereum Mainnet, respaldado exclusivamente por ETH nativo.

Integra en un unico contrato una reserva de emision y quema (mint/burn) con precio piso matematicamente no decreciente, prestamos renovables al 90% de LTV sin oraculos externos, rendimiento por staking pagado en ETH nativo y liquidaciones sin permisos. Opera completamente on-chain, sin llaves de administracion, sin proxies actualizables ni gobernanza centralizada.


DESPLIEGUE OFICIAL Y ACCESOS

Contrato en Ethereum Mainnet: 0x37FE3F31193CcFD4c58B98f033Bb56Ea8bDBF304

Etherscan: https://etherscan.io/address/0x37FE3F31193CcFD4c58B98f033Bb56Ea8bDBF304

Verificacion de codigo: Verificado en Etherscan y Sourcify (Exact Match)

Sitio web institucional: https://basaltum.org

dApp web: https://app.basaltum.org

Acceso descentralizado (ENS / IPFS): basaltum.eth (https://basaltum.eth.limo)

CID en IPFS (dApp): bafybeieukcqkie474jl4fjwrmh4hg4alym37nj7aftokdl2cn7wrvkpavq

Whitepaper: https://basaltum.org/whitepaper.html

Aviso legal: https://basaltum.org/legal.html

Contacto: contact@basaltum.org


AVISO IMPORTANTE

No envies ETH directamente a la direccion del contrato. Las transferencias directas revierten por diseño. Toda operacion debe ejecutarse a traves de las funciones del protocolo (mint, burn, staking, prestamos o liquidaciones).


PRINCIPIOS DE DISENO

1. Respaldo en ETH nativo y precio piso no decreciente: Cada token BALT se emite y quema contra la reserva de ETH del propio contrato bajo reglas contables deterministas.

2. Prestamos renovables al 90% LTV sin oraculos: La colateralizacion se calcula unicamente contra el precio piso interno del protocolo, evitando la dependencia de feeds externos y el riesgo de manipulacion de oraculos.

3. Rendimiento en ETH nativo: La actividad del protocolo genera rendimiento en ETH nativo distribuido on-chain entre quienes hacen staking.

4. Liquidaciones sin permisos: Cualquier participante puede liquidar posiciones vencidas (de forma manual o ejecutando script/keeper.sh), manteniendo la solvencia del sistema de manera autonoma.

5. Inmutable y lanzamiento justo (fair launch): Desplegado sin pre-minado, sin ICO ni venta privada, sin funciones de pausa y sin roles privilegiados.

6. Interfaces estaticas y resistentes a censura: Tanto la dApp (frontend/) como el sitio institucional (site/) son estaticos, incluyen sus dependencias en local (sin CDNs externos) y cuentan con acceso en IPFS mediante basaltum.eth.


ESTRUCTURA DEL REPOSITORIO

src/Basaltum.sol : Contrato principal ERC-20 y logica del protocolo

src/core/BasaltumStorage.sol : Definicion de almacenamiento y estado

src/interfaces/IBasaltum.sol : Interfaz externa del protocolo

src/libraries/ProtocolMath.sol : Matematica determinista de piso, prestamos y yield

test/Basaltum.t.sol : Pruebas unitarias y de integracion

test/DeployBasaltum.t.sol : Pruebas de despliegue

test/invariant/BasaltumHandler.sol : Manejador de fuzzing con estado

test/invariant/BasaltumInvariant.t.sol : Invariantes de solvencia y precio piso

script/DeployBasaltum.s.sol : Script de despliegue con Foundry

script/keeper.sh : Bot keeper sin permisos para liquidaciones

frontend/ : dApp estatica (app.basaltum.org e IPFS)

site/ : Web institucional, whitepaper y aviso legal

dev/ : Entorno local de pruebas con Anvil

foundry.toml : Configuracion de compilador, fuzz e invariantes

remappings.txt y lib/ : Dependencias (forge-std y openzeppelin-contracts)


COMPILACION, PRUEBAS Y VERIFICACION REPRODUCIBLE

Requiere Foundry: https://book.getfoundry.sh/getting-started/installation

Paso 1 (clonar incluyendo submodulos): git clone --recurse-submodules https://github.com/basaltum/basaltum.eth.git

Paso 2 (entrar a la carpeta): cd basaltum.eth

Paso 3 (compilar contratos): forge build

Paso 4 (ejecutar pruebas unitarias, fuzz e invariantes): forge test -vv


PARAMETROS DE COMPILACION Y PRUEBAS (foundry.toml)

Solidity: 0.8.24

Version EVM: cancun

Optimizador: Activado (200 runs)

Fuzzing: 1000 ejecuciones

Invariantes: 1000 ejecuciones, profundidad 50, fail_on_revert = false


SEGURIDAD Y AVISO LEGAL

Basaltum es software autonomo e inmutable provisto tal cual, sin garantias de ningun tipo. Cada usuario interactua directamente con el contrato inteligente bajo su propia responsabilidad y debe revisar el codigo fuente verificado, el whitepaper y el aviso legal (https://basaltum.org/legal.html) antes de operar.