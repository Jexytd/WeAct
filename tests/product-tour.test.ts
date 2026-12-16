import assert from "node:assert/strict";
import test from "node:test";
import {
  positionTourCard,
  tourSteps,
  tourStorageKey,
} from "../src/lib/product-tour.ts";

const VIEWPORT = { width: 1280, height: 800 };
const CARD = { width: 320, height: 180 };

test("Tur desktop memakai target sidebar dan berakhir di menu akun", () => {
  const steps = tourSteps("kepala_kantor", "desktop");

  assert.equal(steps.length, 6);
  assert.equal(steps[0]?.target, null);
  assert.ok(steps.some((step) => step.target === "sidebar-nav"));
  assert.ok(steps.some((step) => step.target === "nav-mulai"));
  assert.ok(steps.some((step) => step.target === "nav-kalender"));
  assert.ok(steps.some((step) => step.target === "notifications"));
  assert.equal(steps.at(-1)?.target, "user-menu");
  assert.equal(steps.at(-1)?.cta, "Selesai");
});

test("Salinan navigasi mengikuti peran pengguna", () => {
  const admin = tourSteps("kepala_kantor", "desktop").find(
    (step) => step.id === "nav",
  );
  const leader = tourSteps("kepala_bagian", "desktop").find(
    (step) => step.id === "nav",
  );
  const staff = tourSteps("staf", "desktop").find((step) => step.id === "nav");

  assert.match(admin?.body ?? "", /Pengguna dan Audit/);
  assert.match(leader?.body ?? "", /Dashboard Pimpinan/);
  assert.doesNotMatch(staff?.body ?? "", /Pengguna dan Audit/);
  assert.doesNotMatch(staff?.body ?? "", /Dashboard Pimpinan/);
});

test("Tur ponsel hanya memakai kontrol yang terlihat di header", () => {
  const steps = tourSteps("staf", "mobile");
  const targets = steps.map((step) => step.target);

  assert.equal(steps.length, 4);
  assert.ok(targets.includes("mobile-menu"));
  assert.ok(targets.includes("notifications"));
  assert.ok(!targets.includes("sidebar-nav"));
  assert.ok(!targets.includes("nav-mulai"));
  assert.equal(steps.at(-1)?.cta, "Selesai");
});

test("Kartu tur diletakkan di bawah target bila ruang cukup", () => {
  const position = positionTourCard({
    target: { top: 300, left: 600, width: 80, height: 40 },
    card: CARD,
    viewport: VIEWPORT,
    preferred: ["bottom"],
  });

  assert.equal(position.placement, "bottom");
  assert.equal(position.top, 352);
  assert.equal(position.left, 480);
});

test("Kartu tur berpindah ke atas target bila ruang bawah tidak cukup", () => {
  const position = positionTourCard({
    target: { top: 700, left: 600, width: 80, height: 40 },
    card: CARD,
    viewport: VIEWPORT,
    preferred: ["bottom", "top"],
  });

  assert.equal(position.placement, "top");
  assert.equal(position.top, 508);
});

test("Kartu tur dapat diletakkan di samping target sidebar", () => {
  const position = positionTourCard({
    target: { top: 100, left: 20, width: 200, height: 400 },
    card: CARD,
    viewport: VIEWPORT,
    preferred: ["right", "bottom"],
  });

  assert.equal(position.placement, "right");
  assert.equal(position.left, 232);
  assert.equal(position.top, 210);
});

test("Kartu tur tetap berada di dalam viewport pada layar sempit", () => {
  const position = positionTourCard({
    target: { top: 280, left: 16, width: 328, height: 60 },
    card: { width: 328, height: 400 },
    viewport: { width: 360, height: 640 },
    preferred: ["bottom"],
  });

  assert.equal(position.left, 16);
  assert.equal(position.top, 224);
});

test("Tanpa target, kartu tur berada di tengah dan tidak melewati tepi", () => {
  const centered = positionTourCard({
    target: null,
    card: CARD,
    viewport: VIEWPORT,
  });
  const narrow = positionTourCard({
    target: null,
    card: { width: 328, height: 500 },
    viewport: { width: 360, height: 640 },
  });

  assert.equal(centered.placement, "center");
  assert.equal(centered.top, 310);
  assert.equal(centered.left, 480);
  assert.equal(narrow.top, 70);
  assert.equal(narrow.left, 16);
});

test("Kunci penyimpanan tur terpisah untuk setiap profil", () => {
  assert.equal(tourStorageKey("profil-a"), "weact:tour:v1:profil-a");
  assert.notEqual(tourStorageKey("profil-a"), tourStorageKey("profil-b"));
});
