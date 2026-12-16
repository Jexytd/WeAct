import type { AppRole } from "./roles";

export const TOUR_START_EVENT = "weact:tour:start";
export const TOUR_STORAGE_PREFIX = "weact:tour:v1";

export type TourLayout = "desktop" | "mobile";

export type TourPlacement = "top" | "bottom" | "left" | "right" | "center";

export type TourStep = {
  id: string;
  target: string | null;
  title: string;
  body: string;
  preferred?: TourPlacement[];
  cta?: string;
};

export type TourRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type TourSize = {
  width: number;
  height: number;
};

export type TourCardPosition = {
  top: number;
  left: number;
  placement: TourPlacement;
};

export function tourStorageKey(profileId: string) {
  return `${TOUR_STORAGE_PREFIX}:${profileId}`;
}

function navigationBody(role: AppRole) {
  if (role === "kepala_kantor") {
    return "Semua ruang kerja ada di sisi kiri. Sebagai Kepala Kantor, Anda juga melihat Pengguna dan Audit.";
  }

  if (role !== "staf") {
    return "Semua ruang kerja ada di sisi kiri. Sebagai pimpinan, Anda juga melihat Dashboard Pimpinan.";
  }

  return "Semua ruang kerja ada di sisi kiri. Menu yang tampil mengikuti peran Anda.";
}

export function tourSteps(role: AppRole, layout: TourLayout): TourStep[] {
  const welcome: TourStep = {
    id: "welcome",
    target: null,
    title: "Selamat datang di WeAct",
    body: "Ruang kerja kantor untuk tugas, proyek, persetujuan, dan surat. Tur singkat ini menunjukkan bagian utama aplikasi.",
  };

  if (layout === "mobile") {
    return [
      welcome,
      {
        id: "mobile-menu",
        target: "mobile-menu",
        title: "Navigasi ada di menu",
        body: "Ketuk ikon menu untuk membuka Mulai, Kalender, Tugas, Proyek, Persetujuan, Disposisi, Drive, dan Organisasi. Profil, Pengaturan, Tur aplikasi, dan Keluar ada di bagian bawah menu.",
        preferred: ["bottom", "right", "left", "top"],
      },
      {
        id: "notifications",
        target: "notifications",
        title: "Pemberitahuan",
        body: "Lonceng menandai pembaruan tugas, persetujuan, dan disposisi. Angka kecil menunjukkan yang belum dibaca.",
        preferred: ["bottom", "left", "right", "top"],
      },
      {
        id: "finish",
        target: null,
        title: "Mulai dari halaman Mulai",
        body: "Buka menu, pilih Mulai, lalu ikuti langkah sesuai peran. Anda dapat mengulang tur ini dari menu akun.",
        cta: "Selesai",
      },
    ];
  }

  return [
    welcome,
    {
      id: "nav",
      target: "sidebar-nav",
      title: "Navigasi utama",
      body: navigationBody(role),
      preferred: ["right", "bottom", "top", "left"],
    },
    {
      id: "mulai",
      target: "nav-mulai",
      title: "Mulai di sini",
      body: "Halaman Mulai merangkum langkah pertama sesuai peran dan menautkan ke alur kerja yang sering dipakai.",
      preferred: ["right", "bottom", "top", "left"],
    },
    {
      id: "kalender",
      target: "nav-kalender",
      title: "Kalender sebagai beranda",
      body: "Setelah masuk, Anda mendarat di Kalender: tenggat, pengajuan, dan disposisi yang menunggu tindakan.",
      preferred: ["right", "bottom", "top", "left"],
    },
    {
      id: "notifications",
      target: "notifications",
      title: "Pemberitahuan",
      body: "Lonceng menandai pembaruan tugas, persetujuan, dan disposisi. Angka kecil menunjukkan yang belum dibaca.",
      preferred: ["bottom", "left", "right", "top"],
    },
    {
      id: "user-menu",
      target: "user-menu",
      title: "Akun dan pengaturan",
      body: "Buka menu akun untuk Pengaturan, mengulang tur ini, atau keluar dari aplikasi.",
      preferred: ["right", "top", "bottom", "left"],
      cta: "Selesai",
    },
  ];
}

const PLACEMENT_ORDER: TourPlacement[] = ["bottom", "top", "right", "left"];

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}

function candidateFor(
  placement: Exclude<TourPlacement, "center">,
  target: TourRect,
  card: TourSize,
  gap: number,
) {
  const centerX = target.left + target.width / 2;
  const centerY = target.top + target.height / 2;

  switch (placement) {
    case "top":
      return {
        top: target.top - card.height - gap,
        left: centerX - card.width / 2,
      };
    case "right":
      return {
        top: centerY - card.height / 2,
        left: target.left + target.width + gap,
      };
    case "left":
      return {
        top: centerY - card.height / 2,
        left: target.left - card.width - gap,
      };
    case "bottom":
    default:
      return {
        top: target.top + target.height + gap,
        left: centerX - card.width / 2,
      };
  }
}

function overlapArea(first: TourRect, second: TourRect) {
  const width =
    Math.min(first.left + first.width, second.left + second.width) -
    Math.max(first.left, second.left);
  const height =
    Math.min(first.top + first.height, second.top + second.height) -
    Math.max(first.top, second.top);

  return width > 0 && height > 0 ? width * height : 0;
}

export function positionTourCard({
  target,
  card,
  viewport,
  preferred,
  gap = 12,
  margin = 16,
}: {
  target: TourRect | null;
  card: TourSize;
  viewport: TourSize;
  preferred?: TourPlacement[];
  gap?: number;
  margin?: number;
}): TourCardPosition {
  const maxLeft = viewport.width - card.width - margin;
  const maxTop = viewport.height - card.height - margin;

  if (!target) {
    return {
      top: clamp((viewport.height - card.height) / 2, margin, maxTop),
      left: clamp((viewport.width - card.width) / 2, margin, maxLeft),
      placement: "center",
    };
  }

  const order = [...(preferred ?? []), ...PLACEMENT_ORDER].filter(
    (placement, index, all) =>
      placement !== "center" && all.indexOf(placement) === index,
  ) as Exclude<TourPlacement, "center">[];

  const candidates = order.map((placement) => {
    const raw = candidateFor(placement, target, card, gap);
    const top = clamp(raw.top, margin, maxTop);
    const left = clamp(raw.left, margin, maxLeft);

    return {
      placement,
      top,
      left,
      fits:
        raw.top >= margin &&
        raw.left >= margin &&
        raw.top + card.height <= viewport.height - margin &&
        raw.left + card.width <= viewport.width - margin,
      overlap: overlapArea(
        { top, left, width: card.width, height: card.height },
        target,
      ),
    };
  });

  const fitting = candidates.find((entry) => entry.fits);
  const chosen =
    fitting ??
    candidates.reduce((best, entry) =>
      entry.overlap < best.overlap ? entry : best,
    );

  return {
    top: chosen.top,
    left: chosen.left,
    placement: chosen.placement,
  };
}
