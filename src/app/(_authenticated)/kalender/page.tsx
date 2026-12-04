import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { isOverdue } from "@/lib/format";
import { isLeader, seesAllTasks } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { loadDashboardPendingApprovals } from "@/lib/approvals.server";
import { isApprovalStepOverdue } from "@/lib/approvals";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { CalendarBoard } from "@/components/weact/calendar/calendar-board";
import {
  unitSubtreeIds,
  type CalendarPerson,
  type CalendarTask,
  type CalendarUnit,
} from "@/lib/calendar";

export const metadata: Metadata = {
  title: "Kalender",
};

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: CalendarTask["status"];
  priority: CalendarTask["priority"];
  progress: number | null;
  start_date: string;
  due_date: string;
  assignee_id: string | null;
  creator_id: string;
  unit_id: string;
  assignee: { id: string; full_name: string } | null;
  creator: { id: string; full_name: string } | null;
  unit: { id: string; name: string } | null;
};

function joinedName(value: TaskRow["assignee"]) {
  return value?.full_name ?? null;
}

export default async function KalenderPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [tasksResult, unitsResult, peopleResult] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        `id, title, description, status, priority, progress,
         start_date, due_date, assignee_id, creator_id, unit_id,
         assignee:profiles!tasks_assignee_id_fkey(id, full_name),
         creator:profiles!tasks_creator_id_fkey(id, full_name),
         unit:units!tasks_unit_id_fkey(id, name)`,
      )
      .is("parent_task_id", null)
      .order("start_date", { ascending: true }),
    supabase.from("units").select("id, name, parent_id").order("name"),
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("is_active", true)
      .order("full_name"),
  ]);

  const pendingApprovals = await loadDashboardPendingApprovals(
    supabase,
    profile.id,
  );

  if (tasksResult.error || unitsResult.error || peopleResult.error) {
    console.error(
      "KalenderPage: failed to load calendar data",
      tasksResult.error?.message ??
        unitsResult.error?.message ??
        peopleResult.error?.message,
    );

    return (
      <>
        <PageHeader title="Kalender" description="Tugas kantor dalam satu pandangan." />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Kalender belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const units: CalendarUnit[] = unitsResult.data ?? [];
  const people: CalendarPerson[] = peopleResult.data ?? [];
  const rows = (tasksResult.data ?? []) as unknown as TaskRow[];

  const leader = isLeader(profile.role);
  const seesAll = seesAllTasks(profile.role);
  const accessibleUnits = unitSubtreeIds(units, profile.unit_id);

  const tasks: CalendarTask[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    progress: row.progress,
    start_date: row.start_date,
    due_date: row.due_date,
    assignee_id: row.assignee_id,
    assignee_name: joinedName(row.assignee),
    creator_name: joinedName(row.creator),
    unit_id: row.unit_id,
    unit_name: row.unit?.name ?? null,
    can_edit_dates:
      seesAll ||
      row.creator_id === profile.id ||
      (leader && accessibleUnits.has(row.unit_id)),
  }));

  const overdueCount = tasks.filter((task) =>
    isOverdue(task.due_date, task.status),
  ).length;

  return (
    <>
      <PageHeader
        title="Kalender"
        description="Tugas kantor dalam satu pandangan."
        meta={
          <span>
            {tasks.length} tugas
            {overdueCount > 0 ? (
              <>
                {" · "}
                <span className="font-medium text-destructive">
                  {overdueCount} terlambat
                </span>
              </>
            ) : null}
          </span>
        }
      />

      {pendingApprovals.count > 0 ? (
        <section className="mt-5 rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <h2 className="font-heading text-base font-semibold">
                Menunggu persetujuan Anda
              </h2>
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground tnum">
                {pendingApprovals.count}
              </span>
            </div>
            <Link
              href="/approvals?tab=action"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-foreground underline-offset-4 hover:underline"
            >
              Lihat semua
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </header>

          <ul className="grid divide-y divide-border/70 md:grid-cols-3 md:divide-x md:divide-y-0">
            {pendingApprovals.items.map((item) => {
              const overdue = isApprovalStepOverdue(item.activated_at);

              return (
                <li key={`${item.request_id}-${item.step_order}`}>
                  <Link
                    href={`/approvals/${item.request_id}`}
                    className="block px-4 py-3 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                  >
                    <p className="line-clamp-2 text-sm font-medium text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.code} · Tahap {item.step_order}: {item.step_name}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.requester_name ?? "Pengguna"}
                      {overdue ? (
                        <span className="ml-1.5 inline-flex items-center rounded-[4px] bg-status-overdue px-1.5 py-0.5 text-[10px] font-medium text-status-overdue-foreground">
                          Tertunda {item.waiting_days} hari
                        </span>
                      ) : null}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <CalendarBoard
        tasks={tasks}
        units={units}
        people={people}
        currentUserId={profile.id}
      />
    </>
  );
}
