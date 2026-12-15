import { useCallback, useState } from "react";
import { useWriteContract } from "wagmi";
import type { Address, Abi, Hash } from "viem";
import { describeError } from "../lib/errors";

export interface WriteRequest {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
}

export interface TxOutcome {
  hash: Hash;
}

/**
 * Single write path for every panel: tracks a label so buttons can show what is running,
 * clears stale errors, and normalises viem errors into one line of text.
 */
export function useTx() {
  const { writeContractAsync } = useWriteContract();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<Hash | null>(null);

  const run = useCallback(
    async (label: string, request: WriteRequest): Promise<TxOutcome | null> => {
      setError(null);
      setPending(label);
      try {
        const hash = await writeContractAsync(
          request as unknown as Parameters<typeof writeContractAsync>[0],
        );
        setLastHash(hash);
        return { hash };
      } catch (caught) {
        setError(describeError(caught));
        return null;
      } finally {
        setPending(null);
      }
    },
    [writeContractAsync],
  );

  return { run, pending, error, setError, lastHash };
}
