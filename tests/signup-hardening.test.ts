import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BOOTSTRAP_ADMIN_EXISTS_MESSAGE,
  buildDisplayUserMetadata,
  buildProvisioningAppMetadata,
  canBootstrapFirstAdmin,
} from "../src/lib/provisioning.ts";
import { canManageUsers } from "../src/lib/roles.ts";

test("metadata otorisasi dikirim lewat app_metadata dengan kunci bernamespace", () => {
  const metadata = buildProvisioningAppMetadata({
    role: "kepala_kantor",
    roleId: "00000000-0000-4000-8000-000000000001",
    unitId: "11111111-1111-4111-8111-111111111111",
    positionId: null,
  });

  assert.deepEqual(metadata, {
    weact_role: "kepala_kantor",
    weact_role_id: "00000000-0000-4000-8000-000000000001",
    weact_unit_id: "11111111-1111-4111-8111-111111111111",
  });
  assert.equal("role" in metadata, false);
  assert.equal("role_id" in metadata, false);
});

test("user metadata hanya membawa nama tampilan", () => {
  assert.deepEqual(buildDisplayUserMetadata("Budi Santoso"), {
    full_name: "Budi Santoso",
  });
});

test("bootstrap hanya tersedia saat belum ada Kepala Kantor", () => {
  assert.equal(canBootstrapFirstAdmin(0), true);
  assert.equal(canBootstrapFirstAdmin(1), false);
  assert.equal(canBootstrapFirstAdmin(3), false);
  assert.match(BOOTSTRAP_ADMIN_EXISTS_MESSAGE, /sudah ada/i);
});

test("hanya Kepala Kantor yang lolos guard pengelolaan pengguna", () => {
  assert.equal(canManageUsers("kepala_kantor"), true);
  assert.equal(canManageUsers("wakil_kepala"), false);
  assert.equal(canManageUsers("kepala_bagian"), false);
  assert.equal(canManageUsers("staf"), false);
});

test("createUser memeriksa admin sebelum memakai service role", () => {
  const url = new URL(
    "../src/app/(_authenticated)/pengguna/actions.ts",
    import.meta.url,
  );
  const source = readFileSync(url, "utf8");

  assert.match(source, /const access = await guard\(\)/);
  assert.match(source, /canManageUsers\(profile\.role\)/);
  assert.match(source, /app_metadata: buildProvisioningAppMetadata/);
  assert.match(source, /user_metadata: buildDisplayUserMetadata/);
  assert.equal(source.includes("createClient"), false);

  const guardIndex = source.indexOf("const access = await guard();");
  const adminIndex = source.indexOf("const admin = createAdminClient();");
  assert.ok(
    guardIndex !== -1 && adminIndex > guardIndex,
    "createAdminClient harus dipanggil setelah guard",
  );
});

test("bootstrap menolak saat admin ada dan memeriksa peran setelah dibuat", () => {
  const url = new URL("../src/app/siapkan/actions.ts", import.meta.url);
  const source = readFileSync(url, "utf8");

  assert.match(source, /canBootstrapFirstAdmin\(count \?\? 0\)/);
  assert.match(
    source,
    /app_metadata: buildProvisioningAppMetadata\(\{ role: "kepala_kantor" \}\)/,
  );
  assert.match(source, /createdProfile\?\.role !== "kepala_kantor"/);
  assert.match(source, /firstAdmin\?\.\[0\]/);
});

test("handle_new_user tidak membaca metadata otorisasi dari user metadata", () => {
  const url = new URL(
    "../supabase/migrations/20261211590000_harden_signup_role.sql",
    import.meta.url,
  );
  const sql = readFileSync(url, "utf8");
  const start = sql.indexOf(
    "create or replace function public.handle_new_user",
  );
  const body = sql.slice(start, sql.indexOf("$$;", start));

  assert.notEqual(start, -1, "fungsi handle_new_user tidak ditemukan");
  assert.match(body, /raw_app_meta_data/);
  assert.match(body, /weact_role/);

  for (const key of ["'role'", "'role_id'", "'unit_id'", "'position_id'"]) {
    assert.equal(
      body.includes(`raw_user_meta_data ? ${key}`),
      false,
      `handle_new_user masih membaca ${key} dari user metadata`,
    );
    assert.equal(
      body.includes(`raw_user_meta_data ->> ${key}`),
      false,
      `handle_new_user masih membaca ${key} dari user metadata`,
    );
  }
});
