import Link from "next/link";
import {
  formatNumber,
  isHighWorkload,
  listHref,
  median,
  type LeadershipParams,
  type LeadershipWorkloadRow,
} from "@/lib/leadership";
import { leadershipData } from "@/lib/leadership.server";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DashboardSection,
  SectionLink,
} from "@/components/weact/leadership/dashboard-section";
import { SectionError } from "@/components/weact/leadership/section-error";

function HighWorkloadLabel() {
  return (
    <span className="inline-flex items-center rounded-[4px] border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
      Beban tinggi
    </span>
  );
}

function EmployeeLink({ row }: { row: LeadershipWorkloadRow }) {
  return (
    <Link
      href={`/tugas?assignee=${row.profile_id}`}
      className="font-medium text-foreground underline-offset-4 hover:underline"
    >
      {row.full_name}
    </Link>
  );
}

export async function LeadershipWorkload({
  params,
}: {
  params: LeadershipParams;
}) {
  let rows: LeadershipWorkloadRow[];

  try {
    rows = await leadershipData.workload(params);
  } catch (error) {
    console.error(
      "LeadershipWorkload: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  const sorted = [...rows].sort(
    (left, right) =>
      right.active_tasks - left.active_tasks ||
      left.full_name.localeCompare(right.full_name, "id"),
  );

  const medianActive = median(sorted.map((row) => row.active_tasks));
  const highCount = sorted.filter((row) =>
    isHighWorkload(row.active_tasks, medianActive),
  ).length;

  return (
    <DashboardSection
      title="Beban kerja pegawai"
      description={
        highCount > 0
          ? `${highCount} pegawai di atas 1,5× median unit (${formatNumber(
              medianActive,
            )} tugas aktif).`
          : "Tugas aktif per pegawai, termasuk yang belum memiliki tugas."
      }
      action={
        <SectionLink
          href={listHref("/tugas", params, { status: "aktif" })}
        >
          Lihat semua tugas
        </SectionLink>
      }
      bodyClassName="p-0"
    >
      {sorted.length === 0 ? (
        <p className="px-4 py-8 text-sm text-muted-foreground">
          Belum ada pegawai aktif di unit ini.
        </p>
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <caption className="sr-only">
                Beban kerja setiap pegawai aktif di unit yang dipilih.
              </caption>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="px-4 py-2 text-xs">Pegawai</TableHead>
                  <TableHead className="px-4 py-2 text-right text-xs">
                    Tugas aktif
                  </TableHead>
                  <TableHead className="px-4 py-2 text-right text-xs">
                    Terlambat
                  </TableHead>
                  <TableHead className="px-4 py-2 text-right text-xs">
                    Jatuh tempo 7 hari
                  </TableHead>
                  <TableHead className="px-4 py-2 text-right text-xs">
                    Disposisi terbuka
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((row) => {
                  const high = isHighWorkload(
                    row.active_tasks,
                    medianActive,
                  );

                  return (
                    <TableRow key={row.profile_id}>
                      <TableCell className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <EmployeeLink row={row} />
                          {high ? <HighWorkloadLabel /> : null}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.position_name ?? "Jabatan belum diatur"}
                        </p>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right font-medium tnum">
                        {formatNumber(row.active_tasks)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "px-4 py-3 text-right tnum",
                          row.overdue_tasks > 0 && "text-destructive",
                        )}
                      >
                        {formatNumber(row.overdue_tasks)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "px-4 py-3 text-right tnum",
                          row.due_7d > 0 &&
                            "text-status-hold-foreground",
                        )}
                      >
                        {formatNumber(row.due_7d)}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right tnum">
                        {formatNumber(row.open_dispositions)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y divide-border/70 md:hidden">
            {sorted.map((row) => {
              const high = isHighWorkload(row.active_tasks, medianActive);

              return (
                <li key={row.profile_id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <EmployeeLink row={row} />
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.position_name ?? "Jabatan belum diatur"}
                      </p>
                    </div>
                    {high ? <HighWorkloadLabel /> : null}
                  </div>

                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Tugas aktif</dt>
                      <dd className="font-medium tnum">
                        {formatNumber(row.active_tasks)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Terlambat</dt>
                      <dd
                        className={cn(
                          "tnum",
                          row.overdue_tasks > 0 && "text-destructive",
                        )}
                      >
                        {formatNumber(row.overdue_tasks)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">
                        Jatuh tempo 7 hari
                      </dt>
                      <dd
                        className={cn(
                          "tnum",
                          row.due_7d > 0 &&
                            "text-status-hold-foreground",
                        )}
                      >
                        {formatNumber(row.due_7d)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">
                        Disposisi terbuka
                      </dt>
                      <dd className="tnum">
                        {formatNumber(row.open_dispositions)}
                      </dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </DashboardSection>
  );
}
