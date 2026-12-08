import assert from "node:assert/strict";
import test from "node:test";
import { isAuthorizedCronRequest } from "../src/lib/cron-auth.ts";
import { isPublicPath } from "../src/lib/public-paths.ts";

const SECRET = "weact-cron-secret-uji";

test("cron: menolak permintaan tanpa header Authorization", () => {
  assert.equal(isAuthorizedCronRequest(null, SECRET), false);
});

test("cron: menolak header Authorization yang salah", () => {
  assert.equal(isAuthorizedCronRequest("Bearer salah", SECRET), false);
  assert.equal(isAuthorizedCronRequest(SECRET, SECRET), false);
  assert.equal(
    isAuthorizedCronRequest(`Basic ${SECRET}`, SECRET),
    false,
  );
});

test("cron: menolak saat CRON_SECRET kosong atau tidak diatur", () => {
  assert.equal(isAuthorizedCronRequest(`Bearer ${SECRET}`, undefined), false);
  assert.equal(isAuthorizedCronRequest(`Bearer ${SECRET}`, ""), false);
  assert.equal(isAuthorizedCronRequest(null, undefined), false);
});

test("cron: menolak 'Bearer undefined' saat secret tidak diatur", () => {
  assert.equal(isAuthorizedCronRequest("Bearer undefined", undefined), false);
  assert.equal(isAuthorizedCronRequest("Bearer undefined", ""), false);
});

test("cron: menerima header dengan secret yang benar", () => {
  assert.equal(isAuthorizedCronRequest(`Bearer ${SECRET}`, SECRET), true);
});

test("proxy: hanya /api/cron dan turunannya yang publik", () => {
  assert.equal(isPublicPath("/api/cron"), true);
  assert.equal(isPublicPath("/api/cron/purge-drive"), true);
  assert.equal(isPublicPath("/api/cron/purge-documents"), true);
  assert.equal(isPublicPath("/api/cronx"), false);
  assert.equal(isPublicPath("/api/cronx/purge-drive"), false);
  assert.equal(isPublicPath("/api/cron-other"), false);
});

test("proxy: halaman masuk tetap publik tanpa membuka jalur lain", () => {
  assert.equal(isPublicPath("/masuk"), true);
  assert.equal(isPublicPath("/masuk/lupa-sandi"), true);
  assert.equal(isPublicPath("/dasbor"), false);
});
