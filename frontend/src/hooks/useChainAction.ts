import { useCallback, useState } from "react";
import { usePublicClient } from "wagmi";
import { useTx, type WriteRequest } from "./useTx";
import { describeError } from "../lib/errors";

/**
 * Write → mine → refresh. Panels pass a refresh callback so the ciphertext handles they
 * display are the post-transaction ones; handles rotate on every write, so skipping this
 * would leave the UI pointing at stale ciphertexts.
 */
export function useChainAction(onSettled?: () => void | Promise<void>) {
  const tx = useTx();
  const publicClient = usePublicClient();
  const [mining, setMining] = useState<string | null>(null);

  const send = useCallback(
    async (label: string, request: WriteRequest) => {
      const outcome = await tx.run(label, request);
      if (!outcome) return null;
      if (publicClient) {
        setMining(label);
        try {
          const receipt = await publicClient.waitForTransactionReceipt({ hash: outcome.hash });
          if (receipt.status !== "success") {
            tx.setError(`${label}: the transaction reverted on chain.`);
            return null;
          }
        } catch (caught) {
          tx.setError(describeError(caught));
          return null;
        } finally {
          setMining(null);
        }
      }
      await onSettled?.();
      return outcome;
    },
    [onSettled, publicClient, tx],
  );

  return { send, pending: tx.pending ?? mining, error: tx.error, lastHash: tx.lastHash, setError: tx.setError };
}
