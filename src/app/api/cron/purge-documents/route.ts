import { NextResponse } from "next/server";
import { DOCUMENTS_BUCKET } from "@/lib/documents";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const RETENTION_DAYS = 30;
const PAGE_SIZE = 100;

type PurgeRow = {
  id: string;
  folder: { unit_id: string } | { unit_id: string }[] | null;
};

function firstFolderUnit(row: PurgeRow): string | null {
  const folder = Array.isArray(row.folder) ? row.folder[0] : row.folder;
  return folder?.unit_id ?? null;
}

async function listObjectPaths(
  admin: ReturnType<typeof createAdminClient>,
  prefix: string,
): Promise<string[]> {
  const paths: string[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await admin.storage
      .from(DOCUMENTS_BUCKET)
      .list(prefix, { limit: PAGE_SIZE, offset });

    if (error) {
      throw new Error(`Gagal membaca berkas ${prefix}: ${error.message}`);
    }

    const page = (data ?? []).filter((item) => item.id !== null);

    for (const item of page) {
      paths.push(`${prefix}/${item.name}`);
    }

    if (page.length < PAGE_SIZE) break;
  }

  return paths;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET belum diatur." },
      { status: 503 },
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json(
      { ok: false, error: "Tidak berwenang." },
      { status: 401 },
    );
  }

  const admin = createAdminClient();
  const cutoff = new Date(
    Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await admin
    .from("documents")
    .select(
      "id, folder:doc_folders!documents_folder_id_fkey(unit_id)",
    )
    .not("deleted_at", "is", null)
    .lt("deleted_at", cutoff)
    .order("deleted_at", { ascending: true })
    .limit(200);

  if (error) {
    console.error("purge-documents: failed to list documents", error.message);
    return NextResponse.json(
      { ok: false, error: "Gagal membaca dokumen lama." },
      { status: 500 },
    );
  }

  const rows = (data ?? []) as unknown as PurgeRow[];
  const result = {
    ok: true,
    examined: rows.length,
    deleted: 0,
    failed: 0,
  };

  for (const row of rows) {
    const unitId = firstFolderUnit(row);

    if (!unitId) {
      result.failed += 1;
      continue;
    }

    try {
      const prefix = `${unitId}/${row.id}`;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const paths = await listObjectPaths(admin, prefix);
        if (paths.length === 0) break;

        const { error: removeError } = await admin.storage
          .from(DOCUMENTS_BUCKET)
          .remove(paths);

        if (removeError) {
          throw new Error(removeError.message);
        }
      }

      const { error: detachError } = await admin
        .from("documents")
        .update({ current_version_id: null })
        .eq("id", row.id);

      if (detachError) {
        throw new Error(detachError.message);
      }

      const { error: deleteError } = await admin
        .from("documents")
        .delete()
        .eq("id", row.id);

      if (deleteError) {
        throw new Error(deleteError.message);
      }

      result.deleted += 1;
    } catch (purgeError) {
      result.failed += 1;
      console.error(
        "purge-documents: failed to purge document",
        row.id,
        purgeError instanceof Error ? purgeError.message : purgeError,
      );
    }
  }

  return NextResponse.json(result);
}
