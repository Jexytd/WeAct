export type MentionQuery = {
  /** Index of the "@" character. */
  start: number;
  /** Caret position when the query was read. */
  end: number;
  /** Text between "@" and the caret. */
  query: string;
};

/**
 * Finds the mention token around the caret. An "@" only starts a mention at
 * the beginning of the text or after whitespace, so email addresses and URL
 * paths do not open the picker.
 */
export function findMentionQuery(
  value: string,
  caret: number,
): MentionQuery | null {
  if (caret < 0 || caret > value.length) return null;

  const before = value.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;

  const previous = at > 0 ? before[at - 1] : "";
  if (previous && !/\s/.test(previous)) return null;

  const query = before.slice(at + 1);
  if (query.length > 40) return null;
  if (query.includes("@") || query.includes("\n")) return null;

  return { start: at, end: caret, query };
}

export function applyMention(
  value: string,
  query: MentionQuery,
  name: string,
): { value: string; caret: number } {
  const suffix = value.slice(query.end);
  const spacer = /^\s/.test(suffix) ? "" : " ";
  const inserted = `@${name}${spacer}`;

  return {
    value: `${value.slice(0, query.start)}${inserted}${suffix}`,
    caret: query.start + inserted.length,
  };
}

export type CommentSegment =
  | { type: "text"; value: string }
  | { type: "mention"; value: string; name: string }
  | { type: "link"; value: string; href: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function trimUrlTail(url: string): { url: string; tail: string } {
  let next = url;
  let tail = "";

  while (/[.,!?;:]$/.test(next)) {
    tail = `${next.slice(-1)}${tail}`;
    next = next.slice(0, -1);
  }

  while (next.endsWith(")")) {
    const open = (next.match(/\(/g) ?? []).length;
    const close = (next.match(/\)/g) ?? []).length;
    if (open >= close) break;
    tail = `)${tail}`;
    next = next.slice(0, -1);
  }

  return { url: next, tail };
}

/** Splits a comment body into plain text, mention, and link segments. */
export function splitCommentBody(
  body: string,
  mentionNames: string[],
): CommentSegment[] {
  const names = [...new Set(mentionNames.filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );

  if (body.length === 0) return [];

  const mentionSource = names.map(escapeRegExp).join("|");
  const source =
    names.length > 0
      ? `${URL_PATTERN.source}|@(${mentionSource})`
      : URL_PATTERN.source;
  const pattern = new RegExp(source, "g");

  const segments: CommentSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(body)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: body.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      segments.push({
        type: "mention",
        value: match[0],
        name: match[1],
      });
      lastIndex = pattern.lastIndex;
      continue;
    }

    const { url, tail } = trimUrlTail(match[0]);
    segments.push({ type: "link", value: url, href: url });
    if (tail) segments.push({ type: "text", value: tail });

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < body.length) {
    segments.push({ type: "text", value: body.slice(lastIndex) });
  }

  return segments;
}

export function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes < 1024) return `${Math.round(bytes)} B`;

  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const rounded =
    value >= 100
      ? value.toFixed(0)
      : value.toFixed(1).replace(/\.0$/, "").replace(".", ",");

  return `${rounded} ${units[unit]}`;
}

/** Keeps letters, numbers, dots, dashes, and underscores for storage paths. */
export function sanitizeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "berkas";
  const cleaned = base
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/-+\./g, ".")
    .replace(/^[-.]+|[-.]+$/g, "");

  return (cleaned || "berkas").slice(0, 120);
}

export type TaskActivityType =
  | "status"
  | "assignee"
  | "due_date"
  | "priority"
  | "folder_link"
  | "folder_unlink"
  | "folder_create_link";

export type ActivityCopy = {
  statusLabels: Record<string, string>;
  priorityLabels: Record<string, string>;
  formatDate: (value: string | null) => string;
};

/** Indonesian sentence without the actor prefix. */
export function activitySentence(
  type: TaskActivityType,
  oldValue: string | null,
  newValue: string | null,
  copy: ActivityCopy,
) {
  if (type === "status") {
    const before = oldValue
      ? (copy.statusLabels[oldValue] ?? oldValue)
      : null;
    const after = newValue
      ? (copy.statusLabels[newValue] ?? newValue)
      : "-";

    if (!before) return `membuat tugas dengan status ${after}`;
    return `mengubah status dari ${before} ke ${after}`;
  }

  if (type === "assignee") {
    if (!oldValue && newValue) {
      return `menetapkan ${newValue} sebagai pelaksana`;
    }
    if (oldValue && !newValue) {
      return `melepas ${oldValue} dari pelaksana`;
    }
    return `mengganti pelaksana dari ${oldValue ?? "-"} ke ${newValue ?? "-"}`;
  }

  if (type === "due_date") {
    return `mengubah tenggat dari ${copy.formatDate(oldValue)} ke ${copy.formatDate(newValue)}`;
  }

  if (type === "folder_link") {
    return `menautkan folder ${newValue ?? "tanpa nama"}`;
  }

  if (type === "folder_create_link") {
    return `membuat dan menautkan folder ${newValue ?? "tanpa nama"}`;
  }

  if (type === "folder_unlink") {
    return `melepas tautan folder ${oldValue ?? "tanpa nama"}`;
  }

  const before = oldValue
    ? (copy.priorityLabels[oldValue] ?? oldValue)
    : "-";
  const after = newValue
    ? (copy.priorityLabels[newValue] ?? newValue)
    : "-";

  return `mengubah prioritas dari ${before} ke ${after}`;
}
