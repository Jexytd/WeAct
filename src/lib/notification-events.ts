export const NOTIFICATION_EVENT = "weact:notifications";

export type NotificationEventSource = "bell" | "page";

export type NotificationEventDetail =
  | {
      kind: "read";
      id: string;
      read_at: string | null;
      was_unread: boolean;
      source: NotificationEventSource;
    }
  | { kind: "all-read"; read_at: string; source: NotificationEventSource }
  | {
      kind: "deleted";
      id: string;
      was_unread: boolean;
      source: "page";
    };

export function emitNotificationEvent(detail: NotificationEventDetail) {
  window.dispatchEvent(
    new CustomEvent<NotificationEventDetail>(NOTIFICATION_EVENT, { detail }),
  );
}

export function onNotificationEvent(
  listener: (detail: NotificationEventDetail) => void,
) {
  const handler = (event: Event) => {
    listener((event as CustomEvent<NotificationEventDetail>).detail);
  };

  window.addEventListener(NOTIFICATION_EVENT, handler);
  return () => window.removeEventListener(NOTIFICATION_EVENT, handler);
}
