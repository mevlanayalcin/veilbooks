import { createConfig as createWagmiConfig, http } from "wagmi";
import { bscTestnet as bscTestnetWagmi } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";

/** Plain wagmi config: one chain, one injected connector, no analytics. */
export const wagmiConfig = createWagmiConfig({
  chains: [bscTestnetWagmi],
  connectors: [injected()],
  transports: {
    [bscTestnetWagmi.id]: http("https://bsc-testnet-rpc.publicnode.com"),
  },
  ssr: false,
});

/**
 * Zama config: the FHE chain preset carries the ACL, KMS verifier and input-verifier
 * addresses for chain 97, and the browser relayer transport performs encryption and
 * user decryption (including the EIP-712 permit signature) locally.
 */
export const zamaConfig = createZamaConfig({
  chains: [bscTestnetFhe],
  wagmiConfig,
  relayers: {
    [bscTestnetFhe.id]: web(),
  },
});
