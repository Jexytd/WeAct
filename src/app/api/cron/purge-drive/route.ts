import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const REMOVE_CHUNK = 100;

type PurgeObject = {
  storage_bucket: string;
  storage_path: string;
};

export async function GET(request: Request) {
  if (
    !isAuthorizedCronRequest(
      request.headers.get("authorization"),
      process.env.CRON_SECRET,
    )
  ) {
    return NextResponse.json(
      { ok: false, error: "Tidak berwenang." },
      { status: 401 },
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("drive_purge_expired");

  if (error) {
    console.error("purge-drive: failed to purge rows", error.message);
    return NextResponse.json(
      { ok: false, error: "Gagal membersihkan WeAct Drive." },
      { status: 500 },
    );
  }

  const objects = (data ?? []) as unknown as PurgeObject[];
  const byBucket = new Map<string, string[]>();

  for (const object of objects) {
    if (!object.storage_bucket || !object.storage_path) continue;

    const paths = byBucket.get(object.storage_bucket) ?? [];
    paths.push(object.storage_path);
    byBucket.set(object.storage_bucket, paths);
  }

  let removed = 0;
  let failed = 0;

  for (const [bucket, paths] of byBucket) {
    for (let index = 0; index < paths.length; index += REMOVE_CHUNK) {
      const chunk = paths.slice(index, index + REMOVE_CHUNK);
      const { error: removeError } = await admin.storage
        .from(bucket)
        .remove(chunk);

      if (removeError) {
        failed += chunk.length;
        console.error(
          "purge-drive: failed to remove objects",
          bucket,
          removeError.message,
        );
        continue;
      }

      removed += chunk.length;
    }
  }

  return NextResponse.json({
    ok: true,
    examined: objects.length,
    removed,
    failed,
  });
}
