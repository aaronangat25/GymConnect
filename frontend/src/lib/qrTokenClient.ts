export interface ParsedQrToken {
  membershipId: string;
  nonce: string;
  expiresAtUnix: number;
  signature: string;
}

const HEX32_REGEX = /^[0-9a-f]{32}$/i;
const HEX16_REGEX = /^[0-9a-f]{16}$/i;
const SIG24_REGEX = /^[0-9a-f]{24}$/i;

function formatHexAsUuid(hex32: string): string {
  const lower = hex32.toLowerCase();
  return `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20, 32)}`;
}

/**
 * Parse signed QR tokens of the form `gc1:<32-hex>:<16-hex>:<unix_ts>.<24-hex-sig>`
 * for provisional local offline kiosk validation against the cached branch snapshot.
 * Unsigned shortcuts are rejected; final HMAC verification occurs on server sync.
 */
export function parseQrTokenClient(rawToken: string): ParsedQrToken | null {
  const trimmed = rawToken.trim();
  if (!trimmed.startsWith("gc1:")) return null;

  const dotIndex = trimmed.lastIndexOf(".");
  if (dotIndex <= 0) return null;

  const payload = trimmed.slice(0, dotIndex);
  const signature = trimmed.slice(dotIndex + 1);
  if (!SIG24_REGEX.test(signature)) return null;

  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "gc1") return null;

  const memHex = parts[1];
  const nonce = parts[2];
  const expStr = parts[3];
  if (!memHex || !nonce || !expStr) return null;
  if (!HEX32_REGEX.test(memHex) || !HEX16_REGEX.test(nonce)) return null;

  const expiresAtUnix = Number(expStr);
  if (!Number.isInteger(expiresAtUnix) || expiresAtUnix <= 0) return null;

  return {
    membershipId: formatHexAsUuid(memHex),
    nonce,
    expiresAtUnix,
    signature,
  };
}
