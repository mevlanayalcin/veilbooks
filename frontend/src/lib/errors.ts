import { BaseError } from "viem";

const MAX_MESSAGE = 220;

function shorten(message: string): string {
  const single = message.replace(/\s+/g, " ").trim();
  return single.length > MAX_MESSAGE ? `${single.slice(0, MAX_MESSAGE)}…` : single;
}

function errorMessages(error: unknown): string[] {
  const messages: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string" && value.length > 0) messages.push(value);
  };

  if (error instanceof Error) push(error.message);
  else push(typeof error === "string" ? error : undefined);

  if (typeof error === "object" && error !== null) {
    const record = error as { shortMessage?: unknown; details?: unknown; message?: unknown; cause?: unknown };
    push(record.shortMessage);
    push(record.details);
    push(record.message);
    const cause = record.cause;
    if (cause instanceof Error) {
      push(cause.message);
    } else if (typeof cause === "object" && cause !== null) {
      const nested = cause as { shortMessage?: unknown; details?: unknown; message?: unknown; cause?: unknown };
      push(nested.shortMessage);
      push(nested.details);
      push(nested.message);
      const nestedCause = nested.cause;
      if (nestedCause instanceof Error) push(nestedCause.message);
      else push(typeof nestedCause === "string" ? nestedCause : undefined);
    } else {
      push(cause);
    }
  }

  return messages;
}

/**
 * Turns a wallet / relayer / contract failure into one readable sentence.
 * Hex blobs and stack traces are noise in a ledger UI, so they never reach the screen.
 */
export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    const primary = error.shortMessage || error.details || error.message;
    return shorten(primary);
  }
  if (error instanceof Error) return shorten(error.message);
  if (typeof error === "string") return shorten(error);
  return "The operation failed without a reason.";
}

/** EIP-1193 user rejections surface as code 4001, often on a wrapped viem error's cause. */
export function isUserRejection(error: unknown): boolean {
  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; cause?: unknown };
    if (record.code === 4001 || record.cause === 4001) return true;
    if (typeof record.cause === "object" && record.cause !== null) {
      const cause = record.cause as { code?: unknown };
      if (cause.code === 4001) return true;
    }
  }
  const message = errorMessages(error).join(" ");
  return /user rejected|user denied transaction|user denied signature|rejected the request|request rejected/i.test(message);
}

/**
 * The Zama relayer reports an ACL rejection when the connected wallet is not on the
 * ciphertext's allow-list. That is the protocol working as intended, not a bug, so the
 * UI surfaces it as a disclosure outcome rather than an error.
 *
 * Only confirmed ACL / allow-list denials match; bare "acl", "403" and "denied" are too
 * broad (wallet rejections and generic 403s are not disclosure outcomes).
 */
export function isAclDenial(error: unknown): boolean {
  if (isUserRejection(error)) return false;
  const message = errorMessages(error).join(" ");
  return /not authori[sz]ed|user is not authorized|not allowed on (?:the )?acl|not on (?:the )?ciphertext allow-?list|not permitted to decrypt|is not allowed to decrypt/i.test(
    message,
  );
}
