"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  ExternalLink,
  RotateCcw,
  Send,
} from "lucide-react";
import {
  DUE_TONE_CLASSES,
  dispositionDueLabel,
  dispositionDueTone,
  dispositionIndent,
  flattenDispositionTree,
  type DispositionNode,
} from "@/lib/dispositions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { RecipientStatusBadge } from "@/components/weact/dispositions/disposition-status-badge";

type DispositionTreeProps = {
  tree: DispositionNode[];
  currentUserId: string;
  forwardableNodeIds: string[];
  reopenableNodeIds: string[];
  onForward: (node: DispositionNode) => void;
  onReopen: (node: DispositionNode) => void;
};

function initialCollapsed(tree: DispositionNode[]) {
  const result = new Set<string>();

  function visit(nodes: DispositionNode[]) {
    for (const node of nodes) {
      if (node.depth >= 2 && node.children.length > 0) {
        result.add(node.id);
      }
      visit(node.children);
    }
  }

  visit(tree);
  return result;
}

function nodeDueTone(node: DispositionNode) {
  return dispositionDueTone(node.due_date, node.status);
}

export function DispositionTree({
  tree,
  currentUserId,
  forwardableNodeIds,
  reopenableNodeIds,
  onForward,
  onReopen,
}: DispositionTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    initialCollapsed(tree),
  );

  const rows = useMemo(
    () => flattenDispositionTree(tree, collapsed),
    [tree, collapsed],
  );

  const forwardable = new Set(forwardableNodeIds);
  const reopenable = new Set(reopenableNodeIds);

  function toggle(nodeId: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }

  return (
    <div role="tree" aria-label="Pohon disposisi" className="space-y-1.5">
      {rows.map(({ node, depth }) => {
        const hasChildren = node.children.length > 0;
        const expanded = !collapsed.has(node.id);
        const tone = nodeDueTone(node);
        const isMine =
          node.giver_id === currentUserId ||
          node.recipients.some(
            (recipient) => recipient.recipient_id === currentUserId,
          );

        return (
          <div
            key={node.id}
            role="treeitem"
            aria-level={depth + 1}
            aria-selected={false}
            aria-expanded={hasChildren ? expanded : undefined}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key !== "Enter" && event.key !== " ") return;
              if (!hasChildren) return;
              event.preventDefault();
              toggle(node.id);
            }}
            style={{ marginLeft: dispositionIndent(depth) }}
            className={cn(
              "rounded-md border border-border bg-card outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              depth > 0 && "border-l-2 border-l-status-progress-foreground/30",
              node.status === "done" && "bg-muted/30",
              isMine && "border-primary/40 bg-primary/5",
            )}
          >
            <div className="flex items-start gap-2 px-3 py-2.5">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggle(node.id)}
                  aria-label={
                    expanded
                      ? `Ciutkan disposisi dari ${node.giver_name}`
                      : `Bentangkan disposisi dari ${node.giver_name}`
                  }
                  className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <ChevronRight
                    className={cn(
                      "size-4 transition-transform",
                      expanded && "rotate-90",
                    )}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <span className="mt-0.5 size-7 shrink-0" aria-hidden="true" />
              )}

              <InitialAvatar name={node.giver_name} className="mt-0.5" />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {node.giver_name}
                  </p>
                  <span className="text-xs text-muted-foreground">
                    mendisposisikan
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium",
                      DUE_TONE_CLASSES[tone],
                    )}
                  >
                    {dispositionDueLabel(node.due_date)}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-5 items-center rounded-full px-2 text-xs font-medium",
                      node.status === "done"
                        ? "bg-status-done text-status-done-foreground"
                        : "bg-status-progress text-status-progress-foreground",
                    )}
                  >
                    {node.status === "done" ? "Selesai" : "Aktif"}
                  </span>
                </div>

                {node.instructions.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1">
                    {node.instructions.map((instruction) => (
                      <li
                        key={instruction.id}
                        className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                      >
                        {instruction.name}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <p className="mt-1.5 text-sm break-words whitespace-pre-line text-foreground">
                  {node.note}
                </p>

                <ul className="mt-2 space-y-1.5">
                  {node.recipients.map((recipient) => (
                    <li
                      key={recipient.id}
                      className="rounded-md border border-border/70 bg-background px-2.5 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium text-foreground">
                          {recipient.recipient_name}
                        </span>
                        {recipient.unit_name ? (
                          <span className="text-xs text-muted-foreground">
                            {recipient.unit_name}
                          </span>
                        ) : null}
                        <RecipientStatusBadge status={recipient.status} />
                        {recipient.task_id ? (
                          <Link
                            href={`/tugas/${recipient.task_id}`}
                            className="ml-auto inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            Lihat tugas
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </Link>
                        ) : null}
                      </div>
                      {recipient.completion_note ? (
                        <p className="mt-1 text-xs break-words whitespace-pre-line text-muted-foreground">
                          {recipient.completion_note}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex shrink-0 flex-col gap-1">
                {forwardable.has(node.id) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => onForward(node)}
                  >
                    <Send aria-hidden="true" />
                    <span className="hidden sm:inline">Teruskan</span>
                  </Button>
                ) : null}
                {reopenable.has(node.id) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => onReopen(node)}
                  >
                    <RotateCcw aria-hidden="true" />
                    <span className="hidden sm:inline">Buka kembali</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
