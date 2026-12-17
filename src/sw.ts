import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

interface SwNotificationAction {
  action: string;
  title: string;
  icon?: string;
}

interface SwNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  vibrate?: number[];
  actions?: SwNotificationAction[];
  silent?: boolean;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  focus: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
  postMessage: (message: unknown) => void;
}

interface SwClients {
  matchAll: (options?: {
    type?: "window" | "worker" | "sharedworker" | "all";
    includeUncontrolled?: boolean;
  }) => Promise<SwWindowClient[]>;
  openWindow: (url: string) => Promise<SwWindowClient | null>;
  claim: () => Promise<void>;
}

interface SwPushEvent extends Event {
  data?: {
    json: () => any;
    text: () => string;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationEvent extends Event {
  notification: Notification & { data?: any; close: () => void };
  action?: string;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwGlobalScope extends EventTarget {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  location: Location;
  clients: SwClients;
  registration: ServiceWorkerRegistration & {
    showNotification: (
      title: string,
      options?: SwNotificationOptions,
    ) => Promise<void>;
  };
  skipWaiting: () => Promise<void>;
}

declare const self: SwGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

self.addEventListener("install", () => {
  void self.skipWaiting();
});

self.addEventListener("activate", (event: Event) => {
  const extendable = event as SwExtendableEvent;
  extendable.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event: Event) => {
  const pushEvent = event as SwPushEvent;
  if (!pushEvent.data) return;

  let data: Record<string, any> = {};
  try {
    data = pushEvent.data.json() || {};
  } catch {
    data = {
      title: "PugArch Portal",
      body: pushEvent.data.text() || "New notification",
    };
  }

  if (data.type === "INCOMING_CALL") {
    const callId = String(data.callId || "");
    const conversationId = String(data.conversationId || "");
    const projectId = String(data.projectId || "");
    const callerName = String(data.callerName || "Someone");
    const isGroup = data.callType === "group";
    const groupName = data.groupName ? String(data.groupName) : "";
    const title =
      isGroup && groupName
        ? `Incoming call in ${groupName}`
        : `Incoming call from ${callerName}`;
    const body =
      isGroup && groupName
        ? `${callerName} is calling in ${groupName}`
        : "Tap to view or answer voice call";

    const pushParams = new URLSearchParams({
      incomingCallId: callId,
      callType: isGroup ? "group" : "direct",
      callerName,
    });
    if (conversationId) pushParams.set("conversationId", conversationId);
    if (projectId) pushParams.set("projectId", projectId);
    if (groupName) pushParams.set("groupName", groupName);
    const url = String(data.url || `/dashboard?${pushParams.toString()}`);

    const options: SwNotificationOptions = {
      body,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      tag: `call-${callId || Date.now()}`,
      renotify: true,
      silent: false,
      requireInteraction: true,
      vibrate: [300, 150, 300, 150, 300],
      data: {
        type: "INCOMING_CALL",
        callId,
        conversationId,
        projectId,
        callType: isGroup ? "group" : "direct",
        callerName,
        groupName,
        url,
      },
      actions: [
        { action: "answer", title: "Answer" },
        { action: "decline", title: "Decline" },
      ],
    };

    pushEvent.waitUntil(self.registration.showNotification(title, options));
    return;
  }

  const title = String(data.title || "PugArch Portal");
  const options: SwNotificationOptions = {
    body: String(data.body || "You have a new update."),
    icon: data.icon || "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: data.tag || "pugarch-notification",
    data: {
      url: data.url || "/",
      ...(typeof data.data === "object" && data.data ? data.data : {}),
    },
  };

  pushEvent.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event: Event) => {
  const notifEvent = event as SwNotificationEvent;
  const notification = notifEvent.notification;
  const data = (notification.data || {}) as Record<string, any>;
  notification.close();

  if (data.type === "INCOMING_CALL") {
    const action =
      notifEvent.action === "decline"
        ? "decline"
        : notifEvent.action === "answer"
          ? "answer"
          : "open";
    const callId = String(data.callId || "");
    const targetParams = new URLSearchParams({
      incomingCallId: callId,
      callAction: action,
      callType: data.callType === "group" ? "group" : "direct",
      callerName: String(data.callerName || "Caller"),
    });
    if (data.conversationId) targetParams.set("conversationId", String(data.conversationId));
    if (data.projectId) targetParams.set("projectId", String(data.projectId));
    if (data.groupName) targetParams.set("groupName", String(data.groupName));
    const targetUrl = `/dashboard?${targetParams.toString()}`;

    notifEvent.waitUntil(
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then(async (clientList) => {
          if (clientList.length > 0) {
            const focusedClient =
              clientList.find((c) => c.focused) ||
              clientList.find((c) => c.url.startsWith(self.location.origin)) ||
              clientList[0];

            focusedClient.postMessage({
              type: "PUSH_CALL_ACTION",
              action,
              callId,
              conversationId: data.conversationId || "",
              projectId: data.projectId || "",
              callType: data.callType === "group" ? "group" : "direct",
              callerName: data.callerName || "Caller",
              groupName: data.groupName || "",
            });

            if (typeof focusedClient.focus === "function") {
              await focusedClient.focus().catch(() => undefined);
            }
            return;
          }

          if (self.clients.openWindow) {
            await self.clients.openWindow(targetUrl);
          }
        }),
    );
    return;
  }

  const targetUrl = String(data.url || "/");
  notifEvent.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            client.url.startsWith(self.location.origin) &&
            typeof client.focus === "function"
          ) {
            if (typeof client.navigate === "function" && targetUrl !== "/") {
              void client.navigate(targetUrl).catch(() => undefined);
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
