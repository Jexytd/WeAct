import { NextResponse, type NextRequest } from "next/server";
import {
  LEADERSHIP_SECTIONS,
  parseLeadershipParams,
  type LeadershipSection,
} from "@/lib/leadership";
import {
  LeadershipAccessError,
  loadLeadershipExport,
} from "@/lib/leadership.server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const rawSection = searchParams.get("bagian") ?? "";

  if (
    !LEADERSHIP_SECTIONS.includes(rawSection as LeadershipSection)
  ) {
    return NextResponse.json(
      { error: "Bagian ekspor tidak dikenal." },
      { status: 400 },
    );
  }

  const params = parseLeadershipParams(
    Object.fromEntries(searchParams.entries()),
  );

  try {
    const result = await loadLeadershipExport(
      rawSection as LeadershipSection,
      params,
    );

    return new NextResponse(result.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof LeadershipAccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    console.error(
      "leadership export: failed",
      error instanceof Error ? error.message : error,
    );

    return NextResponse.json(
      { error: "Ekspor belum dapat dibuat. Coba lagi." },
      { status: 500 },
    );
  }
}
