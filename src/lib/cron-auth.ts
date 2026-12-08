import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Otorisasi endpoint cron: header harus `Bearer <CRON_SECRET>` dan secret
 * wajib diatur. Perbandingan memakai digest SHA-256 agar panjang input tidak
 * memengaruhi waktu pembandingan. Secret kosong selalu ditolak.
 */
export function isAuthorizedCronRequest(
  authorization: string | null,
  secret: string | undefined,
): boolean {
  if (!secret) return false;

  const expected = digest(`Bearer ${secret}`);
  const actual = digest(authorization ?? "");

  return timingSafeEqual(expected, actual);
}
