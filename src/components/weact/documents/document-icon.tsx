import {
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
} from "lucide-react";
import {
  DOCUMENT_KIND_COLORS,
  documentKind,
  type DocumentKind,
} from "@/lib/documents";
import { cn } from "@/lib/utils";

const ICONS: Record<DocumentKind, typeof FileText> = {
  pdf: FileText,
  word: FileText,
  excel: FileSpreadsheet,
  powerpoint: Presentation,
  image: FileImage,
};

export function DocumentIcon({
  mimeType,
  kind,
  className,
}: {
  mimeType?: string | null;
  kind?: DocumentKind;
  className?: string;
}) {
  const resolved = kind ?? documentKind(mimeType);
  const Icon = ICONS[resolved];

  return (
    <Icon
      className={cn(
        "shrink-0",
        DOCUMENT_KIND_COLORS[resolved],
        className ?? "size-5",
      )}
      aria-hidden="true"
    />
  );
}
