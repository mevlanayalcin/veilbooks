import type { Address } from "viem";

/**
 * BSC Testnet (chainId 97) protocol addresses. The two token addresses are the live
 * Zama deployment used by the protocol; `VeilBooks` is supplied at build time because
 * it is deployed by `script/DeployVeilBooks.s.sol`.
 */
export const CUSDC_ADDRESS = "0xbD875FBC6048461f703691793049Da082CeF9e78" as Address;
export const USDC_ADDRESS = "0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc" as Address;
export const RELAYER_URL = "https://relayer.testnet.zama.org";

const configured = (import.meta.env.VITE_VEILBOOKS_ADDRESS ?? "").trim();

/** Deployed VeilBooks address, or `null` when the build has no deployment configured. */
export const VEILBOOKS_ADDRESS: Address | null = /^0x[0-9a-fA-F]{40}$/.test(configured)
  ? (configured as Address)
  : null;

export const BSCSCAN = "https://testnet.bscscan.com";

export const bscscanAddress = (address: string) => `${BSCSCAN}/address/${address}`;
export const bscscanTx = (hash: string) => `${BSCSCAN}/tx/${hash}`;
