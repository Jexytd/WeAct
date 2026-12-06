import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function handleNewUserBody(migration: string): string {
  const url = new URL(`../supabase/migrations/${migration}`, import.meta.url);
  const sql = readFileSync(url, "utf8");
  const start = sql.indexOf(
    "create or replace function public.handle_new_user",
  );

  assert.notEqual(start, -1, `handle_new_user tidak ditemukan di ${migration}`);

  return sql.slice(start, sql.indexOf("$$;", start));
}

test("migrasi peran tidak membaca metadata otorisasi dari user metadata", () => {
  const body = handleNewUserBody("20261212000000_access_roles.sql");

  assert.match(body, /raw_app_meta_data/);
  assert.match(body, /weact_role/);
  assert.match(body, /weact_role_id/);
  assert.match(body, /weact_unit_id/);
  assert.match(body, /weact_position_id/);

  for (const key of ["role", "role_id", "unit_id", "position_id"]) {
    assert.equal(
      body.includes(`raw_user_meta_data ? '${key}'`),
      false,
      `handle_new_user masih membaca ${key} dari user metadata`,
    );
    assert.equal(
      body.includes(`raw_user_meta_data ->> '${key}'`),
      false,
      `handle_new_user masih membaca ${key} dari user metadata`,
    );
  }
});
