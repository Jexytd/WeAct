import { type LeadershipParams } from "@/lib/leadership";
import { leadershipData } from "@/lib/leadership.server";
import { DashboardSection } from "@/components/weact/leadership/dashboard-section";
import { SectionError } from "@/components/weact/leadership/section-error";
import { LeadershipUnitTable } from "@/components/weact/leadership/leadership-unit-table";

export async function LeadershipUnitComparison({
  params,
}: {
  params: LeadershipParams;
}) {
  let units;

  try {
    units = await leadershipData.units(params);
  } catch (error) {
    console.error(
      "LeadershipUnitComparison: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  if (units.length === 0) return null;

  const hasTeams = units.some((unit) => unit.team_id);

  return (
    <DashboardSection
      title="Perbandingan unit"
      description={
        hasTeams
          ? "Angka setiap tim pada unit ini untuk periode dan cakupan yang sama."
          : "Angka setiap unit pada periode dan cakupan yang sama."
      }
      action={
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {hasTeams ? "Klik baris untuk memilih tim" : "Klik baris untuk memilih unit"}
        </span>
      }
      bodyClassName="p-0"
    >
      <LeadershipUnitTable units={units} params={params} />
    </DashboardSection>
  );
}
