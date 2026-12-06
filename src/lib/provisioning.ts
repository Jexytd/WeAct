/**
 * Metadata yang dipakai saat membuat akun lewat Admin API.
 *
 * Kunci otorisasi harus berada di `app_metadata`: hanya service role yang
 * dapat menulis field itu. `user_metadata` dapat diubah sendiri oleh pemilik
 * akun, sehingga tidak pernah dipakai untuk peran, unit, atau jabatan.
 */
export const PROVISIONING_META = {
  role: "weact_role",
  roleId: "weact_role_id",
  unitId: "weact_unit_id",
  positionId: "weact_position_id",
} as const;

export type ProvisioningInput = {
  role: string;
  roleId?: string | null;
  unitId?: string | null;
  positionId?: string | null;
};

export function buildProvisioningAppMetadata(
  input: ProvisioningInput,
): Record<string, string> {
  const metadata: Record<string, string> = {
    [PROVISIONING_META.role]: input.role,
  };

  if (input.roleId) {
    metadata[PROVISIONING_META.roleId] = input.roleId;
  }

  if (input.unitId) {
    metadata[PROVISIONING_META.unitId] = input.unitId;
  }

  if (input.positionId) {
    metadata[PROVISIONING_META.positionId] = input.positionId;
  }

  return metadata;
}

/** Metadata tampilan yang aman dikirim sebagai `user_metadata`. */
export function buildDisplayUserMetadata(fullName: string): {
  full_name: string;
} {
  return { full_name: fullName };
}

export const BOOTSTRAP_ADMIN_EXISTS_MESSAGE =
  "Akun Kepala Kantor sudah ada. Silakan masuk dengan akun tersebut.";

/**
 * Bootstrap pertama hanya boleh berjalan saat belum ada Kepala Kantor sama
 * sekali. Halaman /siapkan bersifat publik, jadi keputusan ini harus diulang
 * di server action, bukan hanya saat render.
 */
export function canBootstrapFirstAdmin(adminCount: number): boolean {
  return adminCount === 0;
}
