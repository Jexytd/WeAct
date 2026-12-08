import {
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
} from "lucide-react";
import { DRIVE_KIND_COLORS, driveFileKind } from "@/lib/drive";
import { cn } from "@/lib/utils";

type DriveKind = ReturnType<typeof driveFileKind>;

export function driveKindIcon(kind: DriveKind) {
  switch (kind) {
    case "pdf":
    case "word":
    case "text":
      return FileText;
    case "excel":
      return FileSpreadsheet;
    case "powerpoint":
      return Presentation;
    case "image":
      return FileImage;
    default:
      return File;
  }
}

export function DriveFileIcon({
  mimeType,
  className,
}: {
  mimeType: string | null | undefined;
  className?: string;
}) {
  const kind = driveFileKind(mimeType);
  const iconClassName = cn(
    "size-5 shrink-0",
    DRIVE_KIND_COLORS[kind as keyof typeof DRIVE_KIND_COLORS],
    className,
  );

  switch (kind) {
    case "pdf":
    case "word":
    case "text":
      return <FileText className={iconClassName} aria-hidden="true" />;
    case "excel":
      return <FileSpreadsheet className={iconClassName} aria-hidden="true" />;
    case "powerpoint":
      return <Presentation className={iconClassName} aria-hidden="true" />;
    case "image":
      return <FileImage className={iconClassName} aria-hidden="true" />;
    default:
      return <File className={iconClassName} aria-hidden="true" />;
  }
}
