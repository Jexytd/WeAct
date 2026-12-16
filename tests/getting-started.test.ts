import assert from "node:assert/strict";
import test from "node:test";
import {
  gettingStartedProgress,
  gettingStartedSteps,
  nextGettingStartedStep,
  type GettingStartedCounts,
} from "../src/lib/getting-started.ts";

const COMPLETE: GettingStartedCounts = {
  units: 1,
  activeProfiles: 2,
  letterRegistrars: 1,
  approvalFlows: 1,
  projects: 1,
  tasks: 1,
};

test("Kepala Kantor mendapat lima langkah penyiapan dengan progres", () => {
  const steps = gettingStartedSteps("kepala_kantor", COMPLETE);

  assert.equal(steps.length, 5);
  assert.ok(steps.every((step) => step.done === true));

  const progress = gettingStartedProgress(steps);

  assert.equal(progress.completed, 5);
  assert.equal(progress.total, 5);
  assert.equal(progress.available, true);
  assert.equal(progress.complete, true);
  assert.equal(nextGettingStartedStep(steps), null);
});

test("Langkah berikutnya adalah langkah pertama yang belum selesai", () => {
  const steps = gettingStartedSteps("kepala_kantor", {
    ...COMPLETE,
    units: 0,
  });
  const progress = gettingStartedProgress(steps);

  assert.equal(progress.completed, 4);
  assert.equal(progress.available, true);
  assert.equal(progress.complete, false);
  assert.equal(nextGettingStartedStep(steps)?.id, "units");
});

test("Hitungan yang gagal diperiksa tidak dianggap selesai", () => {
  const steps = gettingStartedSteps("kepala_kantor", {
    ...COMPLETE,
    units: null,
  });
  const progress = gettingStartedProgress(steps);

  assert.equal(steps.find((step) => step.id === "units")?.done, null);
  assert.equal(progress.available, false);
});

test("Wakil Kepala tidak memakai langkah administrator", () => {
  const steps = gettingStartedSteps("wakil_kepala", COMPLETE);

  assert.ok(steps.every((step) => step.href !== "/pengguna"));
  assert.ok(steps.every((step) => step.href !== "/admin/approval-flows"));
  assert.ok(steps.some((step) => step.href === "/pimpinan"));
});

test("Staf mendapat langkah kerja harian tanpa pengaturan administrator", () => {
  const steps = gettingStartedSteps("staf", COMPLETE);

  assert.equal(steps.length, 4);
  assert.ok(steps.every((step) => step.done === null));
  assert.ok(steps.some((step) => step.href === "/kalender"));
  assert.ok(steps.some((step) => step.href === "/dispositions"));
  assert.ok(steps.every((step) => step.href !== "/pengguna"));
});

test("Pimpinan unit mendapat langkah proyek, tugas, dan dashboard", () => {
  const steps = gettingStartedSteps("kepala_bagian", COMPLETE);

  assert.ok(steps.some((step) => step.href === "/projects"));
  assert.ok(steps.some((step) => step.href === "/tugas"));
  assert.ok(steps.some((step) => step.href === "/pimpinan"));
  assert.ok(steps.every((step) => step.href !== "/pengguna"));
});
