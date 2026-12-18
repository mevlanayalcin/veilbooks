import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http as viemHttp, parseAbi } from "viem";
import { createConfig as createWagmiConfig, http } from "wagmi";
import { bscTestnet as bscTestnetWagmi } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";

const VEILBOOKS = "0x9c9cD521df417097642BB2c257Ad5E8aFFbA218F";
const SOURCIFY_MATCH = "62289602";

const wc = createWagmiConfig({
  chains: [bscTestnetWagmi],
  connectors: [injected()],
  transports: { [bscTestnetWagmi.id]: http("https://bsc-testnet-rpc.publicnode.com") },
  ssr: false,
});
const zc = createZamaConfig({
  chains: [bscTestnetFhe],
  wagmiConfig: wc,
  relayers: { [bscTestnetFhe.id]: web() },
});

if (zc.chains[0]?.id !== 97 || !zc.signer || !zc.provider) {
  throw new Error("Unexpected Zama/wagmi runtime config");
}

// Verify compiled dist bundle includes deployed VeilBooks address and Sourcify match ID
const assetsDir = path.resolve("dist/assets");
const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
if (jsFiles.length === 0) throw new Error("No built JS bundles in dist/assets");
const bundleText = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), "utf8")).join("\n");
if (!bundleText.includes(VEILBOOKS)) {
  throw new Error(`Built bundle missing live VeilBooks address ${VEILBOOKS}`);
}
if (!bundleText.includes(SOURCIFY_MATCH)) {
  throw new Error(`Built bundle missing Sourcify match ID ${SOURCIFY_MATCH}`);
}

let rpcSummary = "skipped";
if (process.env.SKIP_LIVE_RPC !== "1") {
  const client = createPublicClient({
    chain: bscTestnetWagmi,
    transport: viemHttp("https://bsc-testnet-rpc.publicnode.com"),
  });
  const abi = parseAbi([
    "function orgCount() view returns (uint256)",
    "function rfpCount() view returns (uint256)",
    "function getBatch(uint256 orgId, uint256 epoch) view returns (bytes32,bytes32,bytes32,uint64,bool,bool,bool)",
    "function getRFP(uint256 rfpId) view returns (uint256,string,bytes32,address,bytes32,bytes32,bytes32,bool,bool,bool)",
  ]);
  const [orgCount, rfpCount, batch0, batch1, rfp1, rfp2] = await Promise.all([
    client.readContract({ address: VEILBOOKS, abi, functionName: "orgCount" }),
    client.readContract({ address: VEILBOOKS, abi, functionName: "rfpCount" }),
    client.readContract({ address: VEILBOOKS, abi, functionName: "getBatch", args: [1n, 0n] }),
    client.readContract({ address: VEILBOOKS, abi, functionName: "getBatch", args: [1n, 1n] }),
    client.readContract({ address: VEILBOOKS, abi, functionName: "getRFP", args: [1n] }),
    client.readContract({ address: VEILBOOKS, abi, functionName: "getRFP", args: [2n] }),
  ]);
  if (orgCount < 1n || rfpCount < 2n) {
    throw new Error(`Unexpected counts on chain 97: orgCount=${orgCount}, rfpCount=${rfpCount}`);
  }
  if (!batch0[5] || !batch0[6]) {
    throw new Error(`Batch 0 solvency mismatch: attested=${batch0[5]} solvent=${batch0[6]}`);
  }
  if (!batch1[5] || batch1[6] !== false) {
    throw new Error(`Batch 1 insolvent no-op mismatch: attested=${batch1[5]} solvent=${batch1[6]}`);
  }
  if (!rfp1[8] || !rfp1[9] || !rfp2[8] || !rfp2[9]) {
    throw new Error(`RFP settlement mismatch: rfp1=(${rfp1[8]},${rfp1[9]}) rfp2=(${rfp2[8]},${rfp2[9]})`);
  }
  rpcSummary = `orgCount=${orgCount} rfpCount=${rfpCount} epoch0=solvent(true) epoch1=insolvent(false) rfp1+2=settled`;
}

console.log(`Frontend SDK/bundle/live-RPC smoke OK: chainId=${zc.chains[0].id} contract=${VEILBOOKS} rpc=[${rpcSummary}]`);
