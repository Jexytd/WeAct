import type { AppRole } from "@/lib/roles";

export type GettingStartedCounts = {
  units: number | null;
  activeProfiles: number | null;
  letterRegistrars: number | null;
  approvalFlows: number | null;
  projects: number | null;
  tasks: number | null;
};

export type GettingStartedStep = {
  id: string;
  title: string;
  description: string;
  href: string;
  action: string;
  done: boolean | null;
};

export type GettingStartedProgress = {
  completed: number;
  trackable: number;
  total: number;
  available: boolean;
  complete: boolean;
};

function hasAny(value: number | null): boolean | null {
  if (value === null) return null;
  return value > 0;
}

function hasMoreThanOne(value: number | null): boolean | null {
  if (value === null) return null;
  return value > 1;
}

function either(first: boolean | null, second: boolean | null): boolean | null {
  if (first === true || second === true) return true;
  if (first === null || second === null) return null;
  return false;
}

function adminSteps(counts: GettingStartedCounts): GettingStartedStep[] {
  return [
    {
      id: "units",
      title: "Isi struktur organisasi",
      description:
        "Unit dan jabatan menjadi dasar akun, alur persetujuan, dan folder dokumen.",
      href: "/organisasi",
      action: "Buka Organisasi",
      done: hasAny(counts.units),
    },
    {
      id: "users",
      title: "Buat akun pegawai",
      description:
        "Kata sandi sementara hanya tampil sekali saat akun dibuat. Serahkan melalui saluran yang aman.",
      href: "/pengguna",
      action: "Buka Pengguna",
      done: hasMoreThanOne(counts.activeProfiles),
    },
    {
      id: "mail",
      title: "Tentukan registrar surat",
      description:
        "Registrar mencatat surat masuk untuk unitnya. Instruksi disposisi juga diatur di halaman ini.",
      href: "/pengaturan",
      action: "Buka Pengaturan",
      done: hasAny(counts.letterRegistrars),
    },
    {
      id: "approvals",
      title: "Siapkan alur persetujuan",
      description:
        "Tanpa alur yang cocok, pengajuan tidak dapat dikirim. Uji alur dengan pengajuan percobaan.",
      href: "/admin/approval-flows",
      action: "Buka Kelola alur",
      done: hasAny(counts.approvalFlows),
    },
    {
      id: "work",
      title: "Buat pekerjaan pertama",
      description:
        "Proyek mengelompokkan tugas dan milestone. Tugas mandiri juga bisa dibuat dari menu Tugas.",
      href: "/projects",
      action: "Buka Proyek",
      done: either(hasAny(counts.projects), hasAny(counts.tasks)),
    },
  ];
}

function deputySteps(counts: GettingStartedCounts): GettingStartedStep[] {
  return [
    {
      id: "units",
      title: "Periksa struktur organisasi",
      description:
        "Pastikan unit dan jabatan sudah sesuai sebelum pekerjaan berjalan.",
      href: "/organisasi",
      action: "Buka Organisasi",
      done: hasAny(counts.units),
    },
    {
      id: "dashboard",
      title: "Tinjau Dashboard Pimpinan",
      description:
        "Lihat beban tugas, keterlambatan, dan proyek berisiko di lingkup Anda.",
      href: "/pimpinan",
      action: "Buka Dashboard",
      done: null,
    },
    {
      id: "projects",
      title: "Buat proyek pertama",
      description:
        "Proyek mengelompokkan tugas, milestone, dan anggota tim.",
      href: "/projects",
      action: "Buka Proyek",
      done: hasAny(counts.projects),
    },
    {
      id: "tasks",
      title: "Buat tugas pertama",
      description:
        "Tentukan pelaksana, prioritas, dan tenggat sejak awal.",
      href: "/tugas",
      action: "Buka Tugas",
      done: hasAny(counts.tasks),
    },
  ];
}

function leaderSteps(counts: GettingStartedCounts): GettingStartedStep[] {
  return [
    {
      id: "units",
      title: "Periksa unit dan jabatan Anda",
      description:
        "Hubungi Kepala Kantor bila unit atau jabatan belum benar.",
      href: "/organisasi",
      action: "Buka Organisasi",
      done: null,
    },
    {
      id: "projects",
      title: "Buat proyek pertama",
      description:
        "Proyek mengelompokkan tugas, milestone, dan anggota tim.",
      href: "/projects",
      action: "Buka Proyek",
      done: hasAny(counts.projects),
    },
    {
      id: "tasks",
      title: "Buat tugas pertama",
      description:
        "Tentukan pelaksana, prioritas, dan tenggat sejak awal.",
      href: "/tugas",
      action: "Buka Tugas",
      done: hasAny(counts.tasks),
    },
    {
      id: "dashboard",
      title: "Tinjau Dashboard Pimpinan",
      description:
        "Lihat beban tugas, keterlambatan, dan proyek berisiko di unit Anda.",
      href: "/pimpinan",
      action: "Buka Dashboard",
      done: null,
    },
    {
      id: "approvals",
      title: "Kenali persetujuan",
      description:
        "Pengajuan yang menunggu tindakan Anda juga muncul di Kalender.",
      href: "/approvals",
      action: "Buka Persetujuan",
      done: null,
    },
  ];
}

function staffSteps(): GettingStartedStep[] {
  return [
    {
      id: "calendar",
      title: "Buka Kalender",
      description:
        "Tenggat dan pekerjaan yang menunggu muncul di sini setiap hari.",
      href: "/kalender",
      action: "Buka Kalender",
      done: null,
    },
    {
      id: "tasks",
      title: "Kerjakan tugas pertama",
      description:
        "Buka detail tugas untuk mengubah status, progres, dan menulis komentar.",
      href: "/tugas",
      action: "Buka Tugas",
      done: null,
    },
    {
      id: "dispositions",
      title: "Baca disposisi",
      description:
        "Tandai disposisi selesai setelah ditindaklanjuti.",
      href: "/dispositions",
      action: "Buka Disposisi",
      done: null,
    },
    {
      id: "settings",
      title: "Atur notifikasi",
      description:
        "Pilih pemberitahuan yang ingin Anda terima.",
      href: "/pengaturan",
      action: "Buka Pengaturan",
      done: null,
    },
  ];
}

export function gettingStartedSteps(
  role: AppRole,
  counts: GettingStartedCounts,
): GettingStartedStep[] {
  switch (role) {
    case "kepala_kantor":
      return adminSteps(counts);
    case "wakil_kepala":
      return deputySteps(counts);
    case "staf":
      return staffSteps();
    default:
      return leaderSteps(counts);
  }
}

export function gettingStartedProgress(
  steps: GettingStartedStep[],
): GettingStartedProgress {
  const trackable = steps.filter((step) => step.done !== null);
  const completed = trackable.filter((step) => step.done === true).length;

  return {
    completed,
    trackable: trackable.length,
    total: steps.length,
    available: steps.length > 0 && trackable.length === steps.length,
    complete: steps.length > 0 && completed === steps.length,
  };
}

export function nextGettingStartedStep(
  steps: GettingStartedStep[],
): GettingStartedStep | null {
  return steps.find((step) => step.done === false) ?? null;
}
