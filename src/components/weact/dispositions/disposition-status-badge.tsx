import { cn } from "@/lib/utils";
import {
  LETTER_STATUS_CLASSES,
  LETTER_STATUS_LABELS,
  RECIPIENT_STATUS_CLASSES,
  RECIPIENT_STATUS_LABELS,
  type DispositionRecipientStatus,
  type IncomingLetterStatus,
} from "@/lib/dispositions";

export function LetterStatusBadge({
  status,
  className,
}: {
  status: IncomingLetterStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap",
        LETTER_STATUS_CLASSES[status],
        className,
      )}
    >
      {LETTER_STATUS_LABELS[status]}
    </span>
  );
}

export function RecipientStatusBadge({
  status,
  className,
}: {
  status: DispositionRecipientStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap",
        RECIPIENT_STATUS_CLASSES[status],
        className,
      )}
    >
      {RECIPIENT_STATUS_LABELS[status]}
    </span>
  );
}
