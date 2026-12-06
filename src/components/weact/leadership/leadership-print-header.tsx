import {
  formatJakartaDateTime,
  formatPeriodContext,
  type LeadershipParams,
} from "@/lib/leadership";

export function LeadershipPrintHeader({
  scopeLabel,
  params,
}: {
  scopeLabel: string;
  params: LeadershipParams;
}) {
  return (
    <div className="hidden print:block">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2 border-b border-foreground/30 pb-2">
        <div>
          <p className="text-[10px] font-medium text-muted-foreground">
            WeAct · Dashboard Pimpinan
          </p>
          <h1 className="mt-0.5 font-heading text-2xl font-semibold">
            Dashboard Pimpinan
          </h1>
        </div>
        <div className="text-right text-[11px] leading-relaxed">
          <p className="font-medium text-foreground">{scopeLabel}</p>
          <p className="text-muted-foreground">
            {formatPeriodContext(params)}
          </p>
          <p className="text-muted-foreground">
            Dicetak {formatJakartaDateTime()}
          </p>
        </div>
      </div>
    </div>
  );
}
