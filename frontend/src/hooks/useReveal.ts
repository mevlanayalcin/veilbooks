import { useCallback, useEffect, useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useAccount, useChainId } from "wagmi";
import type { Address, Hex } from "viem";
import { formatUnits6, isZeroHandle } from "../lib/format";
import { describeError, isAclDenial, isUserRejection } from "../lib/errors";

export type RevealState =
  | { status: "sealed" }
  | { status: "decrypting" }
  | { status: "clear"; text: string }
  | { status: "denied"; detail: string }
  | { status: "error"; detail: string };

export type ClearFormatter = (value: bigint | boolean) => string;

export const formatAmount6: ClearFormatter = (value) => formatUnits6(typeof value === "boolean" ? 0n : value);

const defaultFormatter: ClearFormatter = (value) => (typeof value === "boolean" ? String(value) : value.toString());

/**
 * User decryption for one contract. Every ciphertext handle is decrypted through the
 * relayer, which enforces the FHEVM ACL; a rejected handle is rendered as an explicit
 * "ACL denied" outcome so selective disclosure is visible instead of silently blank.
 *
 * Decrypted state is scoped to the connected address, chain, contract and handle so
 * switching wallets or networks never leaks a previous wallet's clear values.
 */
export function useReveal(contractAddress: Address | null) {
  const sdk = useZamaSDK();
  const { address } = useAccount();
  const chainId = useChainId();
  const [states, setStates] = useState<Record<string, RevealState>>({});

  const keyFor = useCallback(
    (handle: Hex) =>
      `${address?.toLowerCase() ?? "disconnected"}:${chainId}:${contractAddress?.toLowerCase() ?? "none"}:${handle.toLowerCase()}`,
    [address, chainId, contractAddress],
  );

  useEffect(() => {
    setStates({});
  }, [address, chainId, contractAddress]);

  const reveal = useCallback(
    async (
      handle: Hex | undefined,
      format: ClearFormatter = defaultFormatter,
      options?: { zeroLabel?: string },
    ) => {
      if (!handle) return;
      const key = keyFor(handle);

      if (!address) {
        setStates((current) => ({
          ...current,
          [key]: { status: "error", detail: "Connect a wallet to decrypt." },
        }));
        return;
      }

      if (isZeroHandle(handle)) {
        const text = options?.zeroLabel !== undefined ? options.zeroLabel : format(0n);
        setStates((current) => ({ ...current, [key]: { status: "clear", text } }));
        return;
      }

      if (!contractAddress) {
        setStates((current) => ({
          ...current,
          [key]: { status: "error", detail: "No contract address configured for this build." },
        }));
        return;
      }

      setStates((current) => ({ ...current, [key]: { status: "decrypting" } }));
      try {
        const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress }]);
        const clear = values[handle] ?? values[handle.toLowerCase() as Hex];
        if (clear === undefined) {
          setStates((current) => ({
            ...current,
            [key]: { status: "error", detail: "Relayer returned no clear value for this handle." },
          }));
          return;
        }
        const normalized: bigint | boolean =
          typeof clear === "boolean" ? clear : BigInt(String(clear));
        setStates((current) => ({ ...current, [key]: { status: "clear", text: format(normalized) } }));
      } catch (error) {
        setStates((current) => ({
          ...current,
          [key]: isAclDenial(error)
            ? { status: "denied", detail: "ACL denied — this wallet is not on the ciphertext allow-list." }
            : isUserRejection(error)
              ? { status: "error", detail: "Wallet signature rejected." }
              : { status: "error", detail: describeError(error) },
        }));
      }
    },
    [address, contractAddress, keyFor, sdk],
  );

  const reset = useCallback(() => setStates({}), []);
  const stateFor = useCallback(
    (handle: Hex | undefined): RevealState => {
      if (!handle) return { status: "sealed" };
      return states[keyFor(handle)] ?? { status: "sealed" };
    },
    [keyFor, states],
  );

  return { reveal, reset, stateFor, states };
}
