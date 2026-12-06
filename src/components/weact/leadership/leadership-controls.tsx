"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Download,
  Printer,
  RefreshCw,
} from "lucide-react";
import {
  LEADERSHIP_PERIODS,
  LEADERSHIP_PERIOD_LABELS,
  LEADERSHIP_SECTION_LABELS,
  LEADERSHIP_SECTIONS,
  flattenUnitTree,
  leadershipQuery,
  type LeadershipParams,
  type LeadershipPeriod,
  type LeadershipUnit,
} from "@/lib/leadership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

type LeadershipControlsProps = {
  units: LeadershipUnit[];
  allowedUnitIds: string[];
  params: LeadershipParams;
  selectedUnitId: string | null;
  seesAll: boolean;
  updatedAt: string;
};

export function LeadershipControls({
  units,
  allowedUnitIds,
  params,
  selectedUnitId,
  seesAll,
  updatedAt,
}: LeadershipControlsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [customFrom, setCustomFrom] = useState(params.periodStart);
  const [customTo, setCustomTo] = useState(params.periodEnd);
  const [lastRange, setLastRange] = useState(
    `${params.periodStart}:${params.periodEnd}`,
  );
  const [pending, startTransition] = useTransition();

  // Saat navigasi menerapkan rentang baru, input tanggal ikut menyesuaikan.
  const range = `${params.periodStart}:${params.periodEnd}`;
  if (range !== lastRange) {
    setLastRange(range);
    setCustomFrom(params.periodStart);
    setCustomTo(params.periodEnd);
  }

  const tree = flattenUnitTree(units, new Set(allowedUnitIds));

  function go(
    overrides: Partial<{
      period: LeadershipPeriod;
      periodStart: string;
      periodEnd: string;
      unitId: string | null;
      includeChildren: boolean;
    }>,
  ) {
    const query = leadershipQuery(params, overrides);
    startTransition(() => {
      router.push(`${pathname}?${query}`);
    });
  }

  function changePeriod(value: string) {
    const period = value as LeadershipPeriod;

    if (period === "kustom") {
      go({
        period,
        periodStart: params.customFrom ?? params.periodStart,
        periodEnd: params.customTo ?? params.periodEnd,
      });
      return;
    }

    go({ period });
  }

  function applyCustomRange() {
    if (!customFrom || !customTo || customFrom > customTo) return;

    go({ period: "kustom", periodStart: customFrom, periodEnd: customTo });
  }

  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      <Select
        value={selectedUnitId ?? "all"}
        onValueChange={(value) =>
          go({ unitId: value === "all" ? null : value })
        }
      >
        <SelectTrigger
          aria-label="Pilih unit"
          className="h-11 w-full sm:w-56 md:h-8"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            {seesAll ? "Seluruh instansi" : "Unit saya"}
          </SelectItem>
          {tree.map((unit) => (
            <SelectItem
              key={unit.id}
              value={unit.id}
              style={{ paddingLeft: `${0.5 + unit.depth * 0.75}rem` }}
            >
              {unit.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex w-full items-center gap-2 sm:w-auto">
        <Select value={params.period} onValueChange={changePeriod}>
          <SelectTrigger
            aria-label="Pilih periode"
            className="h-11 w-full sm:w-40 md:h-8"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEADERSHIP_PERIODS.map((period) => (
              <SelectItem key={period} value={period}>
                {LEADERSHIP_PERIOD_LABELS[period]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {params.period === "kustom" ? (
          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              aria-label="Tanggal mulai"
              className="h-11 w-[8.5rem] md:h-8"
            />
            <span className="text-xs text-muted-foreground">–</span>
            <Input
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              aria-label="Tanggal akhir"
              className="h-11 w-[8.5rem] md:h-8"
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-8"
              onClick={applyCustomRange}
              disabled={!customFrom || !customTo || customFrom > customTo}
            >
              <CalendarDays aria-hidden="true" />
              Terapkan
            </Button>
          </div>
        ) : null}
      </div>

      <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground md:min-h-0">
        <Switch
          checked={params.includeChildren}
          onCheckedChange={(checked) => go({ includeChildren: checked })}
          aria-label="Termasuk sub-unit"
        />
        Termasuk sub-unit
      </label>

      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-8"
              disabled={pending}
            >
              <Download aria-hidden="true" />
              Ekspor
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Ekspor CSV</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {LEADERSHIP_SECTIONS.map((section) => (
              <DropdownMenuItem key={section} asChild>
                <a
                  href={`${pathname}/ekspor?bagian=${section}&${leadershipQuery(
                    params,
                  )}`}
                  className="cursor-pointer"
                >
                  {LEADERSHIP_SECTION_LABELS[section]}
                </a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-8"
          onClick={() => window.print()}
        >
          <Printer aria-hidden="true" />
          Cetak
        </Button>
      </div>

      <span className="flex items-center gap-1 text-[11px] text-muted-foreground tnum">
        Diperbarui {updatedAt}
        <button
          type="button"
          onClick={() => router.refresh()}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Muat ulang data dashboard"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}
