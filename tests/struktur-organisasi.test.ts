import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_MEMBERSHIP_DRAFT,
  buildOrgTree,
  buildUnitTree,
  dayBefore,
  findActiveLeader,
  flattenUnits,
  isActivePeriod,
  isMemberActive,
  membershipDraftSchema,
  nodeScope,
  normalizeMembershipNode,
  positionDraftSchema,
  positionsForScope,
  type OrgMember,
  type OrgPosition,
  type OrgTeam,
  type OrgUnit,
} from "../src/lib/org.ts";
import {
  APPROVER_TYPES,
  APPROVER_TYPE_DESCRIPTIONS,
  APPROVER_TYPE_LABELS,
} from "../src/lib/approvals.ts";

function unit(overrides: Partial<OrgUnit>): OrgUnit {
  return {
    id: "unit-1",
    code: "UNIT",
    name: "Unit",
    short_name: null,
    parent_id: null,
    sort_order: 0,
    is_active: true,
    ...overrides,
  };
}

function team(overrides: Partial<OrgTeam>): OrgTeam {
  return {
    id: "team-1",
    unit_id: "teknis",
    code: "TEAM",
    name: "Tim",
    short_name: null,
    sort_order: 0,
    is_active: true,
    ...overrides,
  };
}

function position(overrides: Partial<OrgPosition>): OrgPosition {
  return {
    id: "position-1",
    code: "POS",
    title: "Jabatan",
    scope: "team",
    is_leader: false,
    is_acting: false,
    default_role: null,
    sort_order: 0,
    is_active: true,
    ...overrides,
  };
}

function member(overrides: {
  id?: string;
  scope?: OrgPosition["scope"];
  isLeader?: boolean;
  unitId?: string | null;
  teamId?: string | null;
  startDate?: string;
  endDate?: string | null;
}): OrgMember {
  const scope = overrides.scope ?? "team";
  return {
    membership: {
      id: overrides.id ?? "membership-1",
      user_id: "user-1",
      unit_id: overrides.unitId ?? null,
      team_id: overrides.teamId ?? null,
      position_id: "position-1",
      is_primary: false,
      start_date: overrides.startDate ?? "2026-01-01",
      end_date: overrides.endDate ?? null,
      note: null,
    },
    person: {
      id: "user-1",
      full_name: "Pegawai Uji",
      role: "staf",
      role_id: null,
      is_active: true,
    },
    position: position({
      scope,
      is_leader: overrides.isLeader ?? false,
    }),
    unit: null,
    team: null,
  };
}

test("buildOrgTree: unit bertingkat, tim hanya pada TEKNIS, hitungan anggota", () => {
  const units = [
    unit({ id: "pimpinan", code: "PIMPINAN", name: "Pimpinan", sort_order: 10 }),
    unit({ id: "umum", code: "UMUM", name: "Subbagian Umum", sort_order: 20 }),
    unit({
      id: "umum-anak",
      code: "UMUM-ANAK",
      name: "Seksi Umum",
      parent_id: "umum",
      sort_order: 10,
    }),
    unit({ id: "teknis", code: "TEKNIS", name: "Tim Teknis", sort_order: 40 }),
  ];
  const teams = [
    team({ id: "pti", unit_id: "teknis", code: "PTI", name: "PTI", sort_order: 10 }),
    team({ id: "pss", unit_id: "teknis", code: "PSS", name: "PSS", sort_order: 20 }),
    team({ id: "lain", unit_id: "umum", code: "LAIN", name: "Tim Lain" }),
  ];
  const memberships = [
    { unit_id: null, team_id: null, position: position({ scope: "organization" }) },
    { unit_id: "umum", team_id: null, position: position({ scope: "unit" }) },
    { unit_id: "teknis", team_id: "pti", position: position({ scope: "team" }) },
    { unit_id: "umum", team_id: "lain", position: position({ scope: "team" }) },
  ];

  const tree = buildOrgTree(units, teams, memberships);

  assert.deepEqual(
    tree.units.map((node) => node.code),
    ["PIMPINAN", "UMUM", "TEKNIS"],
  );

  const pimpinan = tree.units[0];
  const umum = tree.units[1];
  const teknis = tree.units[2];

  assert.equal(pimpinan.memberCount, 1);
  assert.equal(umum.memberCount, 2);
  assert.equal(umum.children[0].id, "umum-anak");
  assert.deepEqual(
    teknis.teams.map((node) => node.code),
    ["PTI", "PSS"],
  );
  assert.equal(teknis.teams[0].memberCount, 1);
  assert.equal(teknis.teams[1].memberCount, 0);
  assert.equal(tree.teams.length, 2);
  assert.equal(tree.memberCount, 4);
});

test("buildUnitTree: induk tidak dikenal dijadikan akar dan anak terurut", () => {
  const tree = buildUnitTree([
    unit({ id: "b", name: "B", sort_order: 20 }),
    unit({ id: "a", name: "A", sort_order: 10, parent_id: "hilang" }),
    unit({ id: "a-anak", name: "Anak", parent_id: "a", sort_order: 5 }),
  ]);

  assert.deepEqual(
    tree.map((node) => node.id),
    ["a", "b"],
  );
  assert.equal(tree[0].children[0].id, "a-anak");
});

test("flattenUnits: kedalaman pohon mengikuti induk", () => {
  const flat = flattenUnits([
    unit({ id: "root", name: "Root", sort_order: 10 }),
    unit({ id: "child", name: "Child", parent_id: "root", sort_order: 10 }),
    unit({ id: "grand", name: "Grand", parent_id: "child", sort_order: 10 }),
  ]);

  assert.deepEqual(
    flat.map((row) => [row.unit.id, row.depth]),
    [
      ["root", 0],
      ["child", 1],
      ["grand", 2],
    ],
  );
});

test("positionsForScope: filter scope dan status aktif", () => {
  const positions = [
    position({ id: "1", title: "Ketua Tim", scope: "team", sort_order: 10 }),
    position({ id: "2", title: "Anggota Tim", scope: "team", sort_order: 20 }),
    position({
      id: "3",
      title: "Anggota Lama",
      scope: "team",
      is_active: false,
    }),
    position({ id: "4", title: "Kepala", scope: "organization" }),
  ];

  assert.deepEqual(
    positionsForScope(positions, "team").map((row) => row.id),
    ["1", "2"],
  );
  assert.deepEqual(
    positionsForScope(positions, "team", { activeOnly: false }).map((row) => row.id),
    ["3", "1", "2"],
  );
  assert.deepEqual(
    positionsForScope(positions, "organization").map((row) => row.id),
    ["4"],
  );
});

test("isActivePeriod dan isMemberActive memakai batas tanggal inklusif", () => {
  assert.equal(isActivePeriod("2026-01-01", null, "2026-12-07"), true);
  assert.equal(isActivePeriod("2026-12-07", "2026-12-07", "2026-12-07"), true);
  assert.equal(isActivePeriod("2026-12-06", "2026-12-06", "2026-12-07"), false);
  assert.equal(isActivePeriod("2026-12-08", null, "2026-12-07"), false);

  const active = member({ startDate: "2026-12-01" });
  const ended = member({ id: "m-2", startDate: "2026-11-01", endDate: "2026-12-06" });

  assert.equal(isMemberActive(active, "2026-12-07"), true);
  assert.equal(isMemberActive(ended, "2026-12-07"), false);
});

test("dayBefore melewati batas bulan dan tahun", () => {
  assert.equal(dayBefore("2026-01-01"), "2025-12-31");
  assert.equal(dayBefore("2026-03-01"), "2026-02-28");
  assert.equal(dayBefore("bukan-tanggal"), "bukan-tanggal");
});

test("nodeScope dan normalizeMembershipNode menyesuaikan scope jabatan", () => {
  assert.equal(nodeScope({ kind: "organization" }), "organization");
  assert.equal(nodeScope({ kind: "unit", unitId: "u" }), "unit");
  assert.equal(nodeScope({ kind: "team", unitId: "u", teamId: "t" }), "team");

  assert.deepEqual(
    normalizeMembershipNode(position({ scope: "organization" }), "u", "t"),
    { unitId: null, teamId: null },
  );
  assert.deepEqual(normalizeMembershipNode(position({ scope: "unit" }), "u", "t"), {
    unitId: "u",
    teamId: null,
  });
  assert.deepEqual(normalizeMembershipNode(position({ scope: "team" }), "u", "t"), {
    unitId: "u",
    teamId: "t",
  });
});

test("findActiveLeader: hanya pemimpin jabatan yang masih aktif pada node", () => {
  const members = [
    member({
      id: "ketua-lama",
      scope: "team",
      isLeader: true,
      unitId: "teknis",
      teamId: "pti",
      startDate: "2025-01-01",
      endDate: "2026-12-06",
    }),
    member({
      id: "anggota",
      scope: "team",
      unitId: "teknis",
      teamId: "pti",
      startDate: "2025-01-01",
    }),
    member({
      id: "ketua-baru",
      scope: "team",
      isLeader: true,
      unitId: "teknis",
      teamId: "pti",
      startDate: "2026-12-07",
    }),
  ];

  const leader = findActiveLeader(
    members,
    { kind: "team", unitId: "teknis", teamId: "pti" },
    "2026-12-07",
  );

  assert.equal(leader?.membership.id, "ketua-baru");
  assert.equal(
    findActiveLeader(
      members,
      { kind: "unit", unitId: "teknis" },
      "2026-12-07",
    ),
    null,
  );
});

test("membershipDraftSchema menolak periode terbalik dan tanggal tidak valid", () => {
  const valid = membershipDraftSchema.safeParse({
    ...EMPTY_MEMBERSHIP_DRAFT,
    user_id: "11111111-1111-4111-8111-111111111111",
    position_id: "22222222-2222-4222-8222-222222222222",
    start_date: "2026-12-01",
    end_date: "2026-12-31",
  });
  assert.equal(valid.success, true);

  const reversed = membershipDraftSchema.safeParse({
    ...EMPTY_MEMBERSHIP_DRAFT,
    user_id: "11111111-1111-4111-8111-111111111111",
    position_id: "22222222-2222-4222-8222-222222222222",
    start_date: "2026-12-31",
    end_date: "2026-12-01",
  });
  assert.equal(reversed.success, false);

  const badDate = membershipDraftSchema.safeParse({
    ...EMPTY_MEMBERSHIP_DRAFT,
    user_id: "11111111-1111-4111-8111-111111111111",
    position_id: "22222222-2222-4222-8222-222222222222",
    start_date: "31-12-2026",
  });
  assert.equal(badDate.success, false);
});

test("positionDraftSchema: Plt. hanya untuk jabatan pimpinan organisasi", () => {
  const base = {
    code: "PLT",
    title: "Plt. Kepala",
    scope: "organization" as const,
    is_leader: true,
    is_acting: true,
    default_role: "kepala_kantor" as const,
    sort_order: 10,
    is_active: true,
  };

  assert.equal(positionDraftSchema.safeParse(base).success, true);
  assert.equal(
    positionDraftSchema.safeParse({ ...base, scope: "unit" as const }).success,
    false,
  );
});

test("label dan deskripsi penyetuju tim serta pimpinan organisasi tersedia", () => {
  assert.equal(APPROVER_TYPES.includes("team_leader"), true);
  assert.equal(APPROVER_TYPES.includes("org_leader"), true);
  assert.equal(APPROVER_TYPE_LABELS.team_leader, "Ketua tim pengaju");
  assert.equal(APPROVER_TYPE_LABELS.org_leader, "Pimpinan organisasi");

  for (const type of APPROVER_TYPES) {
    assert.ok(APPROVER_TYPE_LABELS[type].length > 0);
    assert.ok(APPROVER_TYPE_DESCRIPTIONS[type].length > 0);
  }
});
