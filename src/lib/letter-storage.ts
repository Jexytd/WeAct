import { sanitizeFileName } from "@/lib/task-comment-text";

/**
 * Path objek berkas surat di bucket privat `letters`:
 * `<unit_id>/<letter_id>/<uuid>_<nama aman>`.
 */
export function letterStoragePath(
  unitId: string,
  letterId: string,
  fileName: string,
) {
  const safe = sanitizeFileName(fileName);
  return `${unitId}/${letterId}/${crypto.randomUUID()}_${safe}`;
}

export function validLetterStoragePath(
  path: string,
  unitId: string,
  letterId: string,
) {
  const prefix = `${unitId}/${letterId}/`;
  return (
    path.startsWith(prefix) &&
    path.length > prefix.length &&
    !path.includes("\\") &&
    !path.split("/").includes("..")
  );
}
