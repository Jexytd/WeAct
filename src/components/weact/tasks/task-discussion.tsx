"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import {
  loadTaskActivity,
  loadTaskComments,
  createTaskComment,
} from "@/app/(_authenticated)/tugas/comment-actions";
import type {
  MentionPerson,
  TaskActivityItem,
  TaskCommentItem,
} from "@/lib/task-comments";
import type { CommentAttachmentDraft } from "@/lib/task-comments";
import {
  PendingTaskComment,
  TaskCommentRow,
  type PendingComment,
} from "@/components/weact/tasks/task-comment-item";
import { TaskCommentComposer } from "@/components/weact/tasks/task-comment-composer";
import { TaskActivityList } from "@/components/weact/tasks/task-activity-list";

type TabValue = "comments" | "activity";

type TaskDiscussionProps = {
  taskId: string;
  currentUser: { id: string; full_name: string };
  canModerate: boolean;
  initialComments: TaskCommentItem[] | null;
  initialError: string | null;
  mentionCandidates: MentionPerson[];
};

type ComposerPayload = {
  body: string;
  mentionIds: string[];
  attachments: CommentAttachmentDraft[];
};

export function TaskDiscussion({
  taskId,
  currentUser,
  canModerate,
  initialComments,
  initialError,
  mentionCandidates,
}: TaskDiscussionProps) {
  const [tab, setTab] = useState<TabValue>("comments");
  const [comments, setComments] = useState<TaskCommentItem[] | null>(
    initialComments,
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(
    initialError ??
      (initialComments === null
        ? "Komentar belum dapat dimuat. Coba lagi."
        : null),
  );
  const [pending, setPending] = useState<PendingComment[]>([]);

  const [activity, setActivity] = useState<TaskActivityItem[] | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef(0);
  const scrolledHashRef = useRef<string | null>(null);

  useEffect(() => {
    function scrollToComment() {
      const hash = window.location.hash;
      if (!hash.startsWith("#komentar-")) return;

      const target = document.getElementById(hash.slice(1));
      target?.scrollIntoView({ block: "start" });
    }

    const frame = requestAnimationFrame(scrollToComment);
    window.addEventListener("hashchange", scrollToComment);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", scrollToComment);
    };
  }, []);

  const refresh = useCallback(
    async (showLoading = false) => {
      const request = requestRef.current + 1;
      requestRef.current = request;

      if (showLoading) setLoading(true);

      const result = await loadTaskComments(taskId);
      if (request !== requestRef.current) return;

      if (result.ok) {
        setComments(result.comments);
        setLoadError(null);
      } else {
        setLoadError(result.error);
      }

      setLoading(false);
    },
    [taskId],
  );

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function subscribe() {
      // Realtime captures the token when the channel joins, so make sure the
      // browser client has hydrated its session from cookies first.
      await supabase.auth.getSession();
      await supabase.realtime.setAuth();
      if (cancelled) return;

      channel = supabase
        .channel(
          `task-comments-${taskId}-${Math.random().toString(36).slice(2, 10)}`,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "task_comments",
            filter: `task_id=eq.${taskId}`,
          },
          () => {
            void refresh(false);
          },
        )
        .subscribe();
    }

    void subscribe();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [taskId, refresh]);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;

    // A notification link may point at a specific comment. Keep that comment
    // in view instead of jumping to the newest one.
    const hash = window.location.hash;
    if (scrolledHashRef.current !== hash && hash.startsWith("#komentar-")) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        scrolledHashRef.current = hash;
        target.scrollIntoView({ block: "start" });
        return;
      }
    }

    element.scrollTop = element.scrollHeight;
  }, [comments, pending, tab]);

  const loadActivity = useCallback(async () => {
    if (activityLoading) return;

    setActivityLoading(true);
    const result = await loadTaskActivity(taskId);

    if (result.ok) {
      setActivity(result.activity);
      setActivityError(null);
    } else {
      setActivityError(result.error);
    }

    setActivityLoading(false);
  }, [activityLoading, taskId]);

  function changeTab(value: string) {
    const next = value as TabValue;
    setTab(next);

    if (next === "activity" && activity === null && !activityLoading) {
      void loadActivity();
    }
  }

  async function deliver(item: PendingComment) {
    setPending((current) =>
      current.map((entry) =>
        entry.id === item.id
          ? { ...entry, status: "sending", error: null }
          : entry,
      ),
    );

    const result = await createTaskComment({
      taskId,
      body: item.body,
      mentionIds: item.mentionIds,
      attachments: item.attachments,
    });

    if (result.ok) {
      setPending((current) => current.filter((entry) => entry.id !== item.id));
      await refresh(false);
      return;
    }

    setPending((current) =>
      current.map((entry) =>
        entry.id === item.id
          ? { ...entry, status: "failed", error: result.error }
          : entry,
      ),
    );
  }

  function handleSend(payload: ComposerPayload) {
    const mentionNames = payload.mentionIds
      .map((id) => mentionCandidates.find((person) => person.id === id))
      .filter((person): person is MentionPerson => person !== undefined)
      .map((person) => person.full_name);

    const optimistic: PendingComment = {
      id: crypto.randomUUID(),
      body: payload.body,
      createdAt: new Date().toISOString(),
      mentionIds: payload.mentionIds,
      mentionNames,
      attachments: payload.attachments,
      status: "sending",
      error: null,
    };

    setPending((current) => [...current, optimistic]);
    void deliver(optimistic);
  }

  const count = (comments?.length ?? 0) + pending.length;
  const showSkeletons = loading && (comments === null || comments.length === 0);

  return (
    <section
      aria-labelledby="diskusi-tugas"
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <h2 id="diskusi-tugas" className="sr-only">
        Diskusi tugas
      </h2>

      <Tabs value={tab} onValueChange={changeTab} className="gap-0">
        <div className="border-b border-border px-4 pt-3">
          <TabsList variant="line" className="h-auto gap-4 p-0">
            <TabsTrigger
              value="comments"
              className="flex-none px-0 pb-2.5 text-[13px]"
            >
              Komentar ({count})
            </TabsTrigger>
            <TabsTrigger
              value="activity"
              className="flex-none px-0 pb-2.5 text-[13px]"
            >
              Aktivitas
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="comments"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          {loadError && comments && comments.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2 text-xs text-muted-foreground">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void refresh(true)}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Coba lagi
              </button>
            </div>
          ) : null}

          <div
            ref={listRef}
            className="max-h-[24rem] space-y-4 overflow-y-auto overscroll-contain px-4 py-4"
            aria-live="polite"
          >
            {showSkeletons ? (
              <>
                <CommentSkeleton />
                <CommentSkeleton />
                <CommentSkeleton />
              </>
            ) : loadError && (comments === null || comments.length === 0) ? (
              <DiscussionError
                message={loadError}
                onRetry={() => void refresh(true)}
              />
            ) : count === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <MessageSquare
                  className="size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm text-muted-foreground">
                  Belum ada diskusi. Mulai dengan menulis komentar.
                </p>
              </div>
            ) : (
              <>
                {(comments ?? []).map((comment) => (
                  <TaskCommentRow
                    key={comment.id}
                    comment={comment}
                    taskId={taskId}
                    currentUserId={currentUser.id}
                    canModerate={canModerate}
                    onChanged={() => void refresh(false)}
                  />
                ))}
                {pending.map((item) => (
                  <PendingTaskComment
                    key={item.id}
                    pending={item}
                    authorName={currentUser.full_name}
                    onRetry={() => void deliver(item)}
                  />
                ))}
              </>
            )}
          </div>

          <TaskCommentComposer
            taskId={taskId}
            candidates={mentionCandidates}
            onSend={handleSend}
          />
        </TabsContent>

        <TabsContent value="activity" forceMount className="data-[state=inactive]:hidden">
          {activityLoading ? (
            <div className="space-y-3 px-4 py-4">
              <ActivitySkeleton />
              <ActivitySkeleton />
              <ActivitySkeleton />
            </div>
          ) : activityError ? (
            <DiscussionError
              message={activityError}
              onRetry={() => void loadActivity()}
            />
          ) : activity !== null ? (
            <TaskActivityList items={activity} />
          ) : null}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function CommentSkeleton() {
  return (
    <div className="flex gap-3">
      <div className="size-8 shrink-0 animate-pulse rounded-md bg-muted" />
      <div className="min-w-0 flex-1 space-y-2 py-0.5">
        <div className="h-3 w-36 animate-pulse rounded bg-muted" />
        <div className="h-3 w-full animate-pulse rounded bg-muted" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 size-4 shrink-0 animate-pulse rounded bg-muted" />
      <div className="min-w-0 flex-1 space-y-2 py-0.5">
        <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

function DiscussionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <TriangleAlert
        className="size-5 text-muted-foreground"
        aria-hidden="true"
      />
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3 h-8"
        onClick={onRetry}
      >
        Coba lagi
      </Button>
    </div>
  );
}
