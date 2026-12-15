import { createConfig as createWagmiConfig, http } from "wagmi";
import { bscTestnet as bscTestnetWagmi } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";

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
console.log(`Frontend SDK/wagmi runtime smoke OK: chainId=${zc.chains[0].id}`);
