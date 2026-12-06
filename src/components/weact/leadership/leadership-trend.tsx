import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import {
  formatNumber,
  listHref,
  type LeadershipParams,
  type LeadershipTrendRow,
} from "@/lib/leadership";
import { leadershipData } from "@/lib/leadership.server";
import { cn } from "@/lib/utils";
import {
  DashboardSection,
  SectionLink,
} from "@/components/weact/leadership/dashboard-section";
import { SectionError } from "@/components/weact/leadership/section-error";

function bucketLabel(bucketStart: string, monthly: boolean) {
  const date = parseISO(bucketStart);
  return format(date, monthly ? "MMM" : "d MMM", { locale: localeId });
}

function bucketTitle(bucketStart: string, monthly: boolean) {
  const date = parseISO(bucketStart);
  return format(date, monthly ? "MMMM yyyy" : "d MMMM yyyy", {
    locale: localeId,
  });
}

function TrendChart({
  rows,
  monthly,
}: {
  rows: LeadershipTrendRow[];
  monthly: boolean;
}) {
  const maxCompleted = Math.max(...rows.map((row) => row.completed), 1);
  const step = Math.max(1, Math.ceil(maxCompleted / 2));
  const top = step * 2;

  const totalCompleted = rows.reduce((sum, row) => sum + row.completed, 0);
  const totalOnTime = rows.reduce((sum, row) => sum + row.on_time, 0);

  return (
    <figure>
      <div className="flex gap-2" aria-hidden="true">
        <div className="flex h-40 w-8 shrink-0 flex-col justify-between text-right text-[10px] leading-none text-muted-foreground tnum sm:h-48">
          <span>{formatNumber(top)}</span>
          <span>{formatNumber(step)}</span>
          <span>0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-40 border-b border-border sm:h-48">
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
              <span className="border-t border-border/60" />
              <span className="border-t border-border/60" />
              <span className="border-t border-border/60" />
            </div>

            <div className="relative flex h-full items-end gap-1">
              {rows.map((row) => {
                const completedHeight = (row.completed / top) * 100;
                const onTimeHeight = (row.on_time / top) * 100;

                return (
                  <div
                    key={row.bucket_start}
                    className="flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]"
                    title={`${bucketTitle(row.bucket_start, monthly)}: ${formatNumber(
                      row.completed,
                    )} selesai, ${formatNumber(row.on_time)} tepat waktu.`}
                  >
                    <span
                      className="w-2 rounded-t-[2px] bg-chart-1 sm:w-2.5"
                      style={{
                        height: `${completedHeight}%`,
                        minHeight: row.completed > 0 ? 2 : 0,
                      }}
                    />
                    <span
                      className="w-2 rounded-t-[2px] bg-chart-2 sm:w-2.5"
                      style={{
                        height: `${onTimeHeight}%`,
                        minHeight: row.on_time > 0 ? 2 : 0,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-1.5 flex gap-1">
            {rows.map((row, index) => (
              <span
                key={row.bucket_start}
                className={cn(
                  "min-w-0 flex-1 truncate text-center text-[10px] leading-tight text-muted-foreground",
                  index % 2 === 1 && "hidden sm:block",
                )}
              >
                {bucketLabel(row.bucket_start, monthly)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2 rounded-[2px] bg-chart-1"
            aria-hidden="true"
          />
          Selesai
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2 rounded-[2px] bg-chart-2"
            aria-hidden="true"
          />
          Tepat waktu
        </span>
        <span className="ml-auto tnum">
          {formatNumber(totalCompleted)} selesai ·{" "}
          {formatNumber(totalOnTime)} tepat waktu
        </span>
      </figcaption>

      {totalCompleted === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Belum ada tugas selesai pada rentang ini.
        </p>
      ) : null}

      <table className="sr-only">
        <caption>
          Tren penyelesaian tugas, {monthly ? "12 bulan" : "12 minggu terakhir"}
        </caption>
        <thead>
          <tr>
            <th scope="col">Periode</th>
            <th scope="col">Selesai</th>
            <th scope="col">Tepat waktu</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.bucket_start}>
              <th scope="row">{bucketTitle(row.bucket_start, monthly)}</th>
              <td>{row.completed}</td>
              <td>{row.on_time}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export async function LeadershipTrend({
  params,
}: {
  params: LeadershipParams;
}) {
  let rows: LeadershipTrendRow[];

  try {
    rows = await leadershipData.trend(params);
  } catch (error) {
    console.error(
      "LeadershipTrend: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  const span =
    differenceInCalendarDays(
      parseISO(params.periodEnd),
      parseISO(params.periodStart),
    ) + 1;
  const monthly = span >= 300;

  return (
    <DashboardSection
      title="Tren penyelesaian"
      description={
        monthly ? "12 bulan pada periode ini" : "12 minggu terakhir"
      }
      action={
        <SectionLink
          href={listHref("/tugas", params, {
            status: "selesai-periode",
            dari: params.periodStart,
            sampai: params.periodEnd,
          })}
        >
          Lihat tugas selesai
        </SectionLink>
      }
    >
      {rows.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          Belum ada data tren pada periode ini.
        </p>
      ) : (
        <TrendChart rows={rows} monthly={monthly} />
      )}
    </DashboardSection>
  );
}
