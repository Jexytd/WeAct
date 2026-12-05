import { ChevronRight } from "lucide-react";
import {
  DISPOSITION_EVENT_LABELS,
  type DispositionEventItem,
} from "@/lib/dispositions";
import { formatDateTime } from "@/lib/format";

export function DispositionTimeline({
  events,
}: {
  events: DispositionEventItem[];
}) {
  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        <h2 className="font-heading text-base leading-snug font-semibold">
          Riwayat
        </h2>
        <span className="ml-auto text-xs text-muted-foreground tnum">
          {events.length} peristiwa
        </span>
      </summary>

      <div className="border-t border-border px-4 py-3">
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Belum ada riwayat untuk surat ini.
          </p>
        ) : (
          <ol className="space-y-3">
            {events.map((event) => (
              <li key={event.id} className="flex gap-3">
                <span
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-border"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm text-foreground">
                    <span className="font-medium">
                      {DISPOSITION_EVENT_LABELS[event.type]}
                    </span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {event.actor_name ?? "Sistem"}
                    </span>
                  </p>
                  {event.note ? (
                    <p className="mt-0.5 text-sm break-words whitespace-pre-line text-muted-foreground">
                      {event.note}
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatDateTime(event.created_at)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
