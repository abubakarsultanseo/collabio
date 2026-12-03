import { createHash } from "node:crypto";

export const shareTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const shareLifetimeMs = 7 * 24 * 60 * 60 * 1000;

export function shareTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function sharedText(value?: string | null) {
  return value?.trim() || "";
}
