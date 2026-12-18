# VeilBooks — Live BSC Testnet Verification Dossier

- **Network:** BNB Smart Chain Testnet (`chainId = 97`)
- **VeilBooks Contract:** `0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F`
- **Deployer EOA:** `0x61c12E916f3Cf791e3463d33B2419971888b0ca5`
- **Deploy Tx:** `0xcd624b4020a063006735442588d05b99f611b6ee1fe256a7cefb40b8cc183493` (Block `148877069`, `3,776,436` gas)
- **Sourcify Verified Match:** `matchId = 62289602` (`match = match`, `creationMatch = match`, `runtimeMatch = match`) — https://repo.sourcify.dev/97/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F
- **Live Web Demo:** https://mevlanayalcin.github.io/veilbooks/
- **Underlying ERC-20 (`USDCMock`):** `0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc`
- **Confidential Wrapper (`cUSDCMock`, ERC-7984):** `0xbD875FBC6048461f703691793049Da082CeF9e78`
- **Zama Testnet Relayer:** `https://relayer.testnet.zama.org`

## Dual KMS Solvency Proof (Branchless Side-Channel Resistance Live on Chain 97)

VeilBooks is verified live on BSC Testnet across **both** positive and negative solvency paths using real Zama KMS threshold signatures checked on chain by `FHE.checkSignatures`:

1. **Epoch 0 (`orgId=1, epoch=0`) — Solvent Payroll (`attestedSolvent = true`):**
   - Request: [`0xb7d8f456b44ad68f6d9492139334a18aa4729a22fd7ea5e17a0156d5c8e1b8e7`](https://testnet.bscscan.com/tx/0xb7d8f456b44ad68f6d9492139334a18aa4729a22fd7ea5e17a0156d5c8e1b8e7) (Block `148877779`)
   - KMS Verify (`solvent=true`): [`0x63377162472207deae2d0ba37df4a8d69feea1f21866db5f4ae778569384c4bb`](https://testnet.bscscan.com/tx/0x63377162472207deae2d0ba37df4a8d69feea1f21866db5f4ae778569384c4bb) (Block `148877808`)
2. **Epoch 1 (`orgId=1, epoch=1`) — Insolvent Payroll (`attestedSolvent = false`, zero-revert no-op):**
   - Execute (`500,000 cUSDC` encrypted bonus > treasury, mined with status `1` — no revert!): [`0x719ef6bc4c69309de7afce9710311ec18e90cab28b7bb14641a834ecbfb990d8`](https://testnet.bscscan.com/tx/0x719ef6bc4c69309de7afce9710311ec18e90cab28b7bb14641a834ecbfb990d8) (Block `149158512`)
   - Request: [`0x837cbcbe2c735723185207593995384d0d82a2c9877ead2d0d94f3cb7b265b3a`](https://testnet.bscscan.com/tx/0x837cbcbe2c735723185207593995384d0d82a2c9877ead2d0d94f3cb7b265b3a) (Block `149158665`)
   - KMS Verify (`solvent=false`): [`0x5edcf88f002ab702f0e2685db5bc8122edd1115110f506d4b904e48291fedf30`](https://testnet.bscscan.com/tx/0x5edcf88f002ab702f0e2685db5bc8122edd1115110f506d4b904e48291fedf30) (Block `149158704`)

## Dual Sealed-Bid RFP Escrow Proof

1. **RFP #1 (`Q1 FHE Security Audit`, in-budget `3,500 <= 5,000`):**
   - Create: `0xb3c78894c052a6bd2d05025de730d8a7252efab829f16a39c0f9279f7598fcac`
   - Bid: `0xb9707a1dd364c583bbcca652517ba3b8b704c5f62093253d63a88d68ab88f2be`
   - Award: `0xc2a5a29359c659ca9d67eb5ead57ecfef28cb6b96c723976a7c6f21b47da9720`
   - Settle: `0x33bb9cd2b4209a19845ce92028e3220cb949caccbe9f9bae298f8ea2a7e6795b`
2. **RFP #2 (`Q2 Zero-Knowledge Compliance Audit`, over-budget `2,500 > 1,000`, fail-closed zero escrow):**
   - Create: `0x883af12aa4612d471a0010e548981844dc321415afe513240a6f9b828caac967`
   - Bid: `0xe7febbd7578caf1564c4480c4c0da7dea6de738f3da52d149bd4f7ac3534d832`
   - Award (0 escrow): `0xd039184caa4015cb7066dc1194d9105cd1c5e318cfa42b1fa88d6b8082767e94`
   - Settle (0 transfer): `0x2f63518a954dddb3e69d61500d76761d5245984685fcadfb708c54bc5493cd8b`

## Additional Live Lifecycle Transactions

- `grantBatchAuditorAccess(org=1, epoch=0)`: `0xd49c558f54d7ef3980340b8afe1fc5970fad639bfc046391bb7c6df49f7de13a` (Block `148877771`)
- `claimAllSalary(org=1)`: `0xe5230cca91b41eb1ed0951e2cf1f9d573c5930beebceaa897482e61b5e785362` (Block `148877817`)
- `releaseWithheldReserve(org=1, taxVault)`: `0x2391923da87ec4eaf35c4e6a9fea22b700f5f2b0719f254c1f565bd89c2a482f` (Block `149158728`)
- `revokeBatchAuditorAccess(org=1, epoch=0)`: `0x1bea677e32d1ba6493c3a8b2be6ddb0fc7288cf407fc372ef4b40241ff4ac3ab` (Block `149158744`)

## Independent Judge Verification Commands

```bash
# 1. Verify Sourcify Match (creationMatch=match, runtimeMatch=match)
curl -s https://sourcify.dev/server/v2/contract/97/0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F

# 2. Verify live on-chain state & dual KMS solvency proofs via smoke.mjs
cd frontend && node scripts/smoke.mjs

# 3. Verify all 20 Foundry FHEVM tests & HCU scaling matrix
forge test -vv
```
