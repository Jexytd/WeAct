import { Lock, Minus, TriangleAlert, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CLASSIFICATION_BADGE_CLASSES,
  CLASSIFICATION_LABELS,
  type LetterClassification,
} from "@/lib/dispositions";

const ICONS = {
  biasa: Minus,
  penting: TriangleAlert,
  segera: Zap,
  rahasia: Lock,
} as const;

export function ClassificationBadge({
  classification,
  className,
}: {
  classification: LetterClassification;
  className?: string;
}) {
  const Icon = ICONS[classification];

  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        CLASSIFICATION_BADGE_CLASSES[classification],
        className,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {CLASSIFICATION_LABELS[classification]}
    </span>
  );
}
