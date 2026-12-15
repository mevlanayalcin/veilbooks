import type { Hex } from "viem";

export const ZERO_HANDLE: Hex = "0x0000000000000000000000000000000000000000000000000000000000000000";

/** A never-written ciphertext handle. Reading it yields zero, never a decryption round-trip. */
export function isZeroHandle(handle: string | undefined): boolean {
  if (!handle) return true;
  return /^0x0*$/.test(handle);
}

/** `1234567n` -> `"1.234567"` for the 6-decimal token pair. */
export function formatUnits6(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 1_000_000n;
  const fraction = (absolute % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${body}` : body;
}

/** Parses a decimal string into 6-decimal base units without floating point. */
export function parseUnits6(input: string): bigint | null {
  const trimmed = input.trim();
  if (trimmed === "" || !/^\d*\.?\d*$/.test(trimmed)) return null;
  const [whole = "0", fraction = ""] = trimmed.split(".");
  if (fraction.length > 6) return null;
  const padded = fraction.padEnd(6, "0");
  try {
    return BigInt(whole === "" ? "0" : whole) * 1_000_000n + BigInt(padded === "" ? "0" : padded);
  } catch {
    return null;
  }
}

export function bpsToPercent(bps: bigint | number): string {
  const value = typeof bps === "bigint" ? Number(bps) : bps;
  return `${(value / 100).toFixed(2)}%`;
}

export function shortAddress(address: string, size = 4): string {
  if (address.length <= 2 + size * 2) return address;
  return `${address.slice(0, 2 + size)}…${address.slice(-size)}`;
}

export function shortHandle(handle: string): string {
  if (isZeroHandle(handle)) return "uninitialised";
  return `${handle.slice(0, 10)}…${handle.slice(-6)}`;
}

/** Deterministic placeholder ciphertext used while a value is still sealed. */
export function cipherPlaceholder(seed: string, length = 28): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let out = "";
  let state = hash || 1;
  while (out.length < length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out += (state % 36).toString(36);
  }
  return out.slice(0, length);
}

export function formatTimestamp(seconds: bigint | number): string {
  const value = typeof seconds === "bigint" ? Number(seconds) : seconds;
  if (!Number.isFinite(value) || value <= 0) return "—";
  return new Date(value * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}
