"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  STATUSES,
  STATUS_LABELS,
  type TaskStatus,
} from "@/lib/roles";
import {
  updateTaskProgress,
  updateTaskStatus,
} from "@/app/(_authenticated)/tugas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/weact/status-badge";

type TaskStatusPanelProps = {
  taskId: string;
  status: TaskStatus;
  progress: number | null;
  canUpdate: boolean;
};

export function TaskStatusPanel({
  taskId,
  status,
  progress,
  canUpdate,
}: TaskStatusPanelProps) {
  const router = useRouter();
  const [statusBusy, setStatusBusy] = useState(false);
  const [progressSeed, setProgressSeed] = useState(progress);
  const [progressValue, setProgressValue] = useState(
    progress === null ? "" : String(progress),
  );
  const [progressBusy, setProgressBusy] = useState(false);

  if (progress !== progressSeed) {
    setProgressSeed(progress);
    setProgressValue(progress === null ? "" : String(progress));
  }

  const completed = status === "completed";
  const displayProgress = completed ? 100 : (progress ?? 0);

  async function changeStatus(next: TaskStatus) {
    if (next === status || statusBusy) return;

    setStatusBusy(true);
    const result = await updateTaskStatus(taskId, next);
    setStatusBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(`Status diubah menjadi ${STATUS_LABELS[next].toLowerCase()}.`);
    router.refresh();
  }

  async function saveProgress() {
    const trimmed = progressValue.trim();
    const next = trimmed === "" ? null : Number(trimmed);

    if (
      next !== null &&
      (!Number.isInteger(next) || next < 0 || next > 100)
    ) {
      toast.error("Progres harus bilangan bulat 0 sampai 100.");
      return;
    }

    setProgressBusy(true);
    const result = await updateTaskProgress(taskId, next);
    setProgressBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setProgressValue(next === null ? "" : String(next));
    toast.success("Progres disimpan.");
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-6">
        <div>
          <Label htmlFor="task-status" className="text-xs text-muted-foreground">
            Status tugas
          </Label>

          {canUpdate ? (
            <Select
              value={status}
              onValueChange={(value) => void changeStatus(value as TaskStatus)}
              disabled={statusBusy}
            >
              <SelectTrigger
                id="task-status"
                className="mt-1.5 h-11 w-full md:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {STATUS_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="mt-1.5">
              <StatusBadge status={status} />
            </div>
          )}

          <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
            {statusBusy
              ? "Menyimpan status…"
              : "Setiap perubahan status tercatat di riwayat."}
          </p>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs text-muted-foreground">Progres</span>
            <span className="text-sm font-medium tnum">
              {completed
                ? "100%"
                : progress === null
                  ? "Belum diisi"
                  : `${progress}%`}
            </span>
          </div>

          <Progress
            value={displayProgress}
            className="mt-1.5 h-1.5"
            aria-label={`Progres tugas ${displayProgress} persen`}
          />

          {canUpdate && !completed ? (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void saveProgress();
              }}
            >
              <div className="space-y-1">
                <Label
                  htmlFor="task-progress"
                  className="text-xs text-muted-foreground"
                >
                  Progres (%)
                </Label>
                <Input
                  id="task-progress"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  max={100}
                  value={progressValue}
                  onChange={(event) => setProgressValue(event.target.value)}
                  placeholder="0-100"
                  className="h-11 w-24 md:h-8"
                />
              </div>
              <Button
                type="submit"
                variant="outline"
                className="h-11 md:h-8"
                disabled={progressBusy}
              >
                {progressBusy ? "Menyimpan…" : "Simpan"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Boleh dikosongkan bila progres belum diukur.
              </p>
            </form>
          ) : null}
        </div>
      </div>
    </section>
  );
}
