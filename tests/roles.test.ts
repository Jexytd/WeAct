import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_ROLE_DRAFT,
  ROLES,
  ROLE_LABELS,
  displayRoleName,
  roleDraftSchema,
} from "../src/lib/roles.ts";
import { userCreateSchema, userUpdateSchema } from "../src/lib/user.ts";

const ROLE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

test("roleDraftSchema: menerima peran dengan level akses yang sah", () => {
  const result = roleDraftSchema.safeParse({
    name: "  Bendahara  ",
    description: "  Mengelola keuangan kantor.  ",
    base_role: "staf",
    sort_order: 60,
  });

  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.name, "Bendahara");
  assert.equal(result.data.description, "Mengelola keuangan kantor.");
  assert.equal(result.data.base_role, "staf");
});

test("roleDraftSchema: menolak nama kosong dan level akses tak dikenal", () => {
  const empty = roleDraftSchema.safeParse({
    ...EMPTY_ROLE_DRAFT,
    name: "   ",
  });
  assert.equal(empty.success, false);

  const unknown = roleDraftSchema.safeParse({
    name: "Koordinator",
    description: "",
    base_role: "direktur",
    sort_order: 0,
  });
  assert.equal(unknown.success, false);
});

test("roleDraftSchema: membatasi panjang dan urutan", () => {
  const longName = roleDraftSchema.safeParse({
    ...EMPTY_ROLE_DRAFT,
    name: "x".repeat(61),
  });
  assert.equal(longName.success, false);

  const longDescription = roleDraftSchema.safeParse({
    ...EMPTY_ROLE_DRAFT,
    name: "Analis",
    description: "x".repeat(201),
  });
  assert.equal(longDescription.success, false);

  const negativeOrder = roleDraftSchema.safeParse({
    ...EMPTY_ROLE_DRAFT,
    name: "Analis",
    sort_order: -1,
  });
  assert.equal(negativeOrder.success, false);
});

test("userCreateSchema: peran wajib berupa id peran yang sah", () => {
  const base = {
    full_name: "Budi Santoso",
    email: "budi@weact.test",
    unit_id: null,
    position_id: null,
  };

  const valid = userCreateSchema.safeParse({
    ...base,
    role_id: ROLE_ID,
  });
  assert.equal(valid.success, true);

  const missing = userCreateSchema.safeParse(base);
  assert.equal(missing.success, false);

  const blank = userCreateSchema.safeParse({ ...base, role_id: "" });
  assert.equal(blank.success, false);

  const malformed = userCreateSchema.safeParse({
    ...base,
    role_id: "staf",
  });
  assert.equal(malformed.success, false);
});

test("userUpdateSchema: memakai role_id, bukan enum peran lama", () => {
  const result = userUpdateSchema.safeParse({
    full_name: "Siti Aminah",
    role_id: ROLE_ID,
    unit_id: null,
    position_id: null,
  });
  assert.equal(result.success, true);

  const legacy = userUpdateSchema.safeParse({
    full_name: "Siti Aminah",
    role: "staf",
    unit_id: null,
    position_id: null,
  });
  assert.equal(legacy.success, false);
});

test("displayRoleName: memakai label buatan lalu jatuh ke label sistem", () => {
  assert.equal(
    displayRoleName(
      {
        name: "Bendahara",
      },
      "staf",
    ),
    "Bendahara",
  );
  assert.equal(displayRoleName(null, "kepala_bagian"), "Kepala Bagian");
});

test("ROLE_LABELS: mencakup seluruh level akses", () => {
  for (const role of ROLES) {
    assert.ok(ROLE_LABELS[role].length > 0);
  }
});
