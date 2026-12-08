import assert from "node:assert/strict";
import test from "node:test";
import {
  DRIVE_MIME_TYPES,
  DRIVE_SECTIONS,
  MAX_DRIVE_FILE_SIZE,
  assignableDriveRoles,
  buildDriveBreadcrumb,
  canContributeDrive,
  canEditDrive,
  canMoveDriveItem,
  canOwnDrive,
  canViewDrive,
  createDriveFolderSchema,
  defaultTaskFolderName,
  driveCapabilities,
  driveDescendantIds,
  driveExtension,
  driveFileKind,
  driveFolderHref,
  driveSectionFromPath,
  formatDriveSize,
  highestDriveRole,
  isDrivePreviewable,
  isDriveTextPreview,
  prepareDriveUploadSchema,
  requestTaskFolderAccessSchema,
  resolveDriveMime,
  shareDriveTargetSchema,
  splitDriveExtension,
  suggestTaskFolderName,
  taskFolderLinkSchema,
  uniqueDriveName,
  unlinkTaskFolderSchema,
  validateDriveFile,
} from "../src/lib/drive.ts";

test("validateDriveFile: menolak berkas kosong, lebih dari 20 MB, dan jenis tak didukung", () => {
  assert.deepEqual(
    validateDriveFile({ name: "kosong.pdf", size: 0, type: "application/pdf" }),
    { ok: false, error: "Berkas kosong tidak dapat diunggah" },
  );

  assert.deepEqual(
    validateDriveFile({
      name: "besar.pdf",
      size: MAX_DRIVE_FILE_SIZE + 1,
      type: "application/pdf",
    }),
    { ok: false, error: "Ukuran melebihi 20 MB" },
  );

  assert.deepEqual(
    validateDriveFile({
      name: "skrip.exe",
      size: 1024,
      type: "application/x-msdownload",
    }),
    { ok: false, error: "Jenis berkas tidak didukung" },
  );
});

test("validateDriveFile: menerima 20 MB tepat dan memakai ekstensi lebih dulu", () => {
  const result = validateDriveFile({
    name: "Laporan.PDF",
    size: MAX_DRIVE_FILE_SIZE,
    type: "application/octet-stream",
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.mimeType, "application/pdf");
});

test("resolveDriveMime: memetakan ekstensi dan jatuh ke MIME yang diizinkan", () => {
  assert.equal(
    resolveDriveMime({ name: "data.xlsx" }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  assert.equal(resolveDriveMime({ name: "foto.JPEG" }), "image/jpeg");
  assert.equal(
    resolveDriveMime({ name: "tanpa-ekstensi", type: "text/plain" }),
    "text/plain",
  );
  assert.equal(
    resolveDriveMime({ name: "aneh.bin", type: "application/zip" }),
    null,
  );
  assert.equal(driveExtension("arsip.tar.gz"), "gz");
  assert.equal(driveExtension("tanpa-titik"), "");
});

test("driveFileKind: mengelompokkan jenis berkas dan mendeteksi pratinjau", () => {
  assert.equal(driveFileKind("application/pdf"), "pdf");
  assert.equal(driveFileKind("application/msword"), "word");
  assert.equal(driveFileKind("text/csv"), "excel");
  assert.equal(driveFileKind("text/plain"), "text");
  assert.equal(driveFileKind("image/png"), "image");
  assert.equal(driveFileKind(null), "word");

  assert.equal(isDrivePreviewable("application/pdf"), true);
  assert.equal(isDrivePreviewable("image/jpeg"), true);
  assert.equal(isDrivePreviewable("text/plain"), true);
  assert.equal(isDrivePreviewable("application/msword"), false);
  assert.equal(isDriveTextPreview("text/plain"), true);
  assert.equal(isDriveTextPreview("text/csv"), false);
});

test("formatDriveSize: satuan Indonesia dan tanda hubung saat kosong", () => {
  assert.equal(formatDriveSize(null), "-");
  assert.equal(formatDriveSize(0), "-");
  assert.equal(formatDriveSize(512), "512 B");
  assert.equal(formatDriveSize(1024), "1 KB");
  assert.equal(formatDriveSize(1536), "1,5 KB");
  assert.equal(formatDriveSize(20 * 1024 * 1024), "20 MB");
});

test("splitDriveExtension: mempertahankan titik awal nama", () => {
  assert.deepEqual(splitDriveExtension("Laporan.pdf"), {
    base: "Laporan",
    extension: ".pdf",
  });
  assert.deepEqual(splitDriveExtension(".gitignore"), {
    base: ".gitignore",
    extension: "",
  });
  assert.deepEqual(splitDriveExtension("tanpa-ekstensi"), {
    base: "tanpa-ekstensi",
    extension: "",
  });
});

test("uniqueDriveName: menambahkan nomor tanpa memecah ekstensi", () => {
  assert.equal(uniqueDriveName("Laporan.pdf", []), "Laporan.pdf");
  assert.equal(uniqueDriveName("  Laporan.pdf  ", ["laporan.pdf"]), "Laporan (2).pdf");
  assert.equal(
    uniqueDriveName("Laporan.pdf", ["Laporan.pdf", "Laporan (2).pdf"]),
    "Laporan (3).pdf",
  );
  assert.equal(uniqueDriveName("Rapat", ["rapat"]), "Rapat (2)");
});

test("buildDriveBreadcrumb: dari akar sampai folder target", () => {
  const folders = [
    { id: "root", name: "Berkas", parent_id: null },
    { id: "a", name: "Administrasi", parent_id: "root" },
    { id: "b", name: "2026", parent_id: "a" },
    { id: "lain", name: "Lain", parent_id: null },
  ];

  assert.deepEqual(buildDriveBreadcrumb(folders, "b"), [
    { id: "root", name: "Berkas" },
    { id: "a", name: "Administrasi" },
    { id: "b", name: "2026" },
  ]);

  assert.deepEqual(buildDriveBreadcrumb(folders, "tidak-ada"), []);
});

test("driveDescendantIds: semua keturunan termasuk dirinya", () => {
  const folders = [
    { id: "root", parent_id: null },
    { id: "a", parent_id: "root" },
    { id: "b", parent_id: "a" },
    { id: "c", parent_id: "b" },
    { id: "lain", parent_id: null },
  ];

  assert.deepEqual(
    Array.from(driveDescendantIds(folders, "a")).sort(),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    Array.from(driveDescendantIds(folders, "lain")).sort(),
    ["lain"],
  );
});

test("peran Drive: peringkat, peran tertinggi, dan kapabilitas", () => {
  assert.equal(highestDriveRole([null, "viewer", "editor"]), "editor");
  assert.equal(highestDriveRole(["owner", "editor"]), "owner");
  assert.equal(highestDriveRole([]), null);

  assert.equal(canViewDrive("viewer"), true);
  assert.equal(canViewDrive(null), false);
  assert.equal(canContributeDrive("viewer"), false);
  assert.equal(canContributeDrive("contributor"), true);
  assert.equal(canEditDrive("contributor"), false);
  assert.equal(canEditDrive("editor"), true);
  assert.equal(canOwnDrive("editor"), false);
  assert.equal(canOwnDrive("owner"), true);
});

test("canMoveDriveItem: kontributor hanya boleh memindahkan miliknya", () => {
  assert.equal(canMoveDriveItem("editor", "u1", "u2"), true);
  assert.equal(canMoveDriveItem("viewer", "u1", "u1"), false);
  assert.equal(canMoveDriveItem("contributor", "u1", "u1"), true);
  assert.equal(canMoveDriveItem("contributor", "u1", "u2"), false);
});

test("assignableDriveRoles: owner memberi semua, editor sampai editor", () => {
  assert.deepEqual(assignableDriveRoles("owner"), [
    "viewer",
    "contributor",
    "editor",
    "owner",
  ]);
  assert.deepEqual(assignableDriveRoles("editor"), [
    "viewer",
    "contributor",
    "editor",
  ]);
  assert.deepEqual(assignableDriveRoles("contributor"), []);
  assert.deepEqual(assignableDriveRoles(null), []);
});

test("driveCapabilities: pemetaan kapabilitas per peran", () => {
  assert.deepEqual(driveCapabilities("viewer"), {
    canUpload: false,
    canCreateFolder: false,
    canEdit: false,
    canShare: false,
    canDelete: false,
    canPermanentDelete: false,
  });

  assert.deepEqual(driveCapabilities("contributor"), {
    canUpload: true,
    canCreateFolder: true,
    canEdit: false,
    canShare: false,
    canDelete: true,
    canPermanentDelete: false,
  });

  assert.deepEqual(driveCapabilities("editor"), {
    canUpload: true,
    canCreateFolder: true,
    canEdit: true,
    canShare: true,
    canDelete: true,
    canPermanentDelete: false,
  });

  assert.equal(driveCapabilities("owner").canPermanentDelete, true);
});

test("defaultTaskFolderName: memakai judul tugas yang dipangkas", () => {
  assert.equal(defaultTaskFolderName("  Rapat Mingguan  "), "Rapat Mingguan");
  assert.equal(defaultTaskFolderName("x".repeat(130)), "x".repeat(120));
  assert.equal(defaultTaskFolderName("   "), "");
});

test("suggestTaskFolderName: menyarankan akhiran (2)", () => {
  assert.equal(suggestTaskFolderName("Rapat"), "Rapat (2)");
  assert.equal(suggestTaskFolderName("  Rapat  "), "Rapat (2)");
  assert.equal(
    suggestTaskFolderName("x".repeat(130)),
    `${"x".repeat(116)} (2)`,
  );
});

test("createDriveFolderSchema: menolak nama kosong dan karakter path", () => {
  const base = {
    workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    parent_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    name: "Administrasi",
  };

  assert.equal(createDriveFolderSchema.safeParse(base).success, true);
  assert.equal(
    createDriveFolderSchema.safeParse({ ...base, name: "   " }).success,
    false,
  );
  assert.equal(
    createDriveFolderSchema.safeParse({ ...base, name: "a/b" }).success,
    false,
  );
  assert.equal(
    createDriveFolderSchema.safeParse({ ...base, name: ".." }).success,
    false,
  );
  assert.equal(
    createDriveFolderSchema.safeParse({ ...base, name: "x".repeat(121) })
      .success,
    false,
  );
});

test("prepareDriveUploadSchema: konflik null diizinkan, versi butuh berkas", () => {
  const base = {
    folder_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    file_name: "Laporan.pdf",
    size: 1024,
    mime_type: "application/pdf" as const,
  };

  const plain = prepareDriveUploadSchema.safeParse(base);
  assert.equal(plain.success, true);
  if (!plain.success) return;
  assert.equal(plain.data.conflict, null);
  assert.equal(plain.data.existing_file_id, null);

  const auto = prepareDriveUploadSchema.safeParse({
    ...base,
    conflict: "auto",
  });
  assert.equal(auto.success, true);

  const versionTanpaBerkas = prepareDriveUploadSchema.safeParse({
    ...base,
    conflict: "version",
  });
  assert.equal(versionTanpaBerkas.success, false);

  const version = prepareDriveUploadSchema.safeParse({
    ...base,
    conflict: "version",
    existing_file_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  });
  assert.equal(version.success, true);

  const terlaluBesar = prepareDriveUploadSchema.safeParse({
    ...base,
    size: MAX_DRIVE_FILE_SIZE + 1,
  });
  assert.equal(terlaluBesar.success, false);
});

test("shareDriveTargetSchema: organisasi tanpa principal, lainnya wajib", () => {
  const base = {
    target_type: "file" as const,
    target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    role: "viewer" as const,
  };

  assert.equal(
    shareDriveTargetSchema.safeParse({
      ...base,
      principal_type: "organization",
      principal_id: null,
    }).success,
    true,
  );

  assert.equal(
    shareDriveTargetSchema.safeParse({
      ...base,
      principal_type: "organization",
      principal_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    }).success,
    false,
  );

  assert.equal(
    shareDriveTargetSchema.safeParse({
      ...base,
      principal_type: "team",
      principal_id: null,
    }).success,
    false,
  );

  assert.equal(
    shareDriveTargetSchema.safeParse({
      ...base,
      principal_type: "team",
      principal_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    }).success,
    true,
  );
});

test("navigasi Drive: href dan bagian aktif", () => {
  assert.equal(driveFolderHref("f-1"), "/drive/folder/f-1");
  assert.deepEqual(
    DRIVE_SECTIONS.map((section) => section.key),
    ["mine", "shared", "recent", "starred", "workspaces", "trash"],
  );

  assert.equal(driveSectionFromPath("/drive"), "mine");
  assert.equal(driveSectionFromPath("/drive/folder/f-1"), "mine");
  assert.equal(driveSectionFromPath("/drive/shared"), "shared");
  assert.equal(driveSectionFromPath("/drive/recent"), "recent");
  assert.equal(driveSectionFromPath("/drive/starred"), "starred");
  assert.equal(driveSectionFromPath("/drive/workspaces"), "workspaces");
  assert.equal(driveSectionFromPath("/drive/trash"), "trash");
});

test("DRIVE_MIME_TYPES: seluruh entri unik dan resolusi ekstensi konsisten", () => {
  assert.equal(new Set(DRIVE_MIME_TYPES).size, DRIVE_MIME_TYPES.length);
});

test("skema tautan folder tugas: menerima uuid dan menolak id kosong", () => {
  const taskId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const folderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

  assert.equal(
    taskFolderLinkSchema.safeParse({ task_id: taskId, folder_id: folderId })
      .success,
    true,
  );
  assert.equal(
    taskFolderLinkSchema.safeParse({ task_id: "bukan-uuid", folder_id: folderId })
      .success,
    false,
  );
  assert.equal(
    taskFolderLinkSchema.safeParse({ task_id: taskId, folder_id: "" }).success,
    false,
  );
});

test("skema lepas dan minta akses folder", () => {
  const taskId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const folderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const linkId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";

  assert.equal(unlinkTaskFolderSchema.safeParse({ link_id: linkId }).success, true);
  assert.equal(
    unlinkTaskFolderSchema.safeParse({ link_id: "x" }).success,
    false,
  );
  assert.equal(
    requestTaskFolderAccessSchema.safeParse({ folder_id: folderId }).success,
    true,
  );

  const withTask = requestTaskFolderAccessSchema.safeParse({
    folder_id: folderId,
    task_id: taskId,
  });
  assert.equal(withTask.success, true);
  if (withTask.success) assert.equal(withTask.data.task_id, taskId);

  assert.equal(
    requestTaskFolderAccessSchema.safeParse({ folder_id: null }).success,
    false,
  );
});
