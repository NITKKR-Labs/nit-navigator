import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { ClientFrame, Dashboard, MessageView, RealtimeEvent } from "@nav/contracts";
import { api, qk } from "./api";
import { WS_URL } from "./config";
import { invalidate, queryClient } from "./query";
import { removeMessage, touchChannelList, upsertMessage } from "./chatCache";

type Handler = (event: RealtimeEvent) => void;

type Realtime = {
  connected: boolean;
  subscribe: (topic: string, handler: Handler) => () => void;
  send: (frame: ClientFrame) => void;
  /** Channel currently on screen; messages there don't bump unread counts. */
  setActiveChannel: (id: string | null) => void;
};

const RealtimeContext = createContext<Realtime | null>(null);

const MIN_BACKOFF = 1000;
const MAX_BACKOFF = 30_000;

/** One WebSocket per session with reconnect + backoff and ref-counted topic subscriptions. */
export function RealtimeProvider({ token, userId, children }: { token: string | null; userId?: string; children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const handlers = useRef(new Map<string, Set<Handler>>());
  const activeChannel = useRef<string | null>(null);

  const me = useRef(userId);
  me.current = userId;

  const sendRaw = useCallback((frame: ClientFrame) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(frame));
  }, []);

  useEffect(() => {
    if (!token) return;
    let closed = false;
    let backoff = MIN_BACKOFF;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const onEvent = (ev: RealtimeEvent) => {
      switch (ev.type) {
        case "message.created": {
          const m = ev.data as MessageView;
          upsertMessage(m);
          touchChannelList(m, { unread: activeChannel.current !== m.channelId && m.author.id !== me.current });
          break;
        }
        case "message.updated":
          upsertMessage(ev.data as MessageView);
          break;
        case "message.deleted": {
          const d = ev.data as { id: number; channelId: string };
          removeMessage(d.channelId, d.id);
          break;
        }
        case "notification":
          queryClient.setQueryData<Dashboard>(qk(api.dashboard.get), (d) => (d ? { ...d, unreadNotifications: d.unreadNotifications + 1 } : d));
          void invalidate(api.dashboard.get, api.notifications.list);
          break;
        case "notice.published":
          void invalidate(api.notices.list, api.dashboard.get);
          break;
      }
      handlers.current.get(ev.topic)?.forEach((h) => h(ev));
      handlers.current.get("*")?.forEach((h) => h(ev));
    };

    const connect = () => {
      if (closed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
      } catch {
        schedule();
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        backoff = MIN_BACKOFF;
        setConnected(true);
        const topics = [...handlers.current.keys()].filter((t) => t !== "*");
        if (topics.length) sendRaw({ op: "sub", topics });
        ping = setInterval(() => sendRaw({ op: "ping" }), 25_000);
      };
      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(String(msg.data)) as RealtimeEvent | { op: string };
          if ("topic" in data && "type" in data) onEvent(data);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (ping) clearInterval(ping);
        if (wsRef.current === ws) wsRef.current = null;
        schedule();
      };
      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // already closing
        }
      };
    };

    const schedule = () => {
      if (closed) return;
      const jitter = Math.random() * 0.3 * backoff;
      retry = setTimeout(connect, backoff + jitter);
      backoff = Math.min(backoff * 2, MAX_BACKOFF);
    };

    connect();

    // Reconnect promptly when the app returns to the foreground.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !wsRef.current) {
        if (retry) clearTimeout(retry);
        backoff = MIN_BACKOFF;
        connect();
      }
    });

    return () => {
      closed = true;
      sub.remove();
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [token]);

  // Stable across reconnects so useTopic doesn't churn sub/unsub frames.
  const subscribe = useCallback(
    (topic: string, handler: Handler) => {
      let set = handlers.current.get(topic);
      if (!set) {
        set = new Set();
        handlers.current.set(topic, set);
        if (topic !== "*") sendRaw({ op: "sub", topics: [topic] });
      }
      set.add(handler);
      return () => {
        const s = handlers.current.get(topic);
        if (!s) return;
        s.delete(handler);
        if (s.size === 0) {
          handlers.current.delete(topic);
          if (topic !== "*") sendRaw({ op: "unsub", topics: [topic] });
        }
      };
    },
    [sendRaw],
  );
  const setActiveChannel = useCallback((id: string | null) => {
    activeChannel.current = id;
  }, []);

  const value = useMemo<Realtime>(() => ({ connected, send: sendRaw, setActiveChannel, subscribe }), [connected, sendRaw, setActiveChannel, subscribe]);

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): Realtime {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtime outside RealtimeProvider");
  return ctx;
}

/** Subscribe to a realtime topic while mounted. The handler may change between renders. */
export function useTopic(topic: string | null | undefined, handler?: Handler) {
  const { subscribe } = useRealtime();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!topic) return;
    return subscribe(topic, (e) => ref.current?.(e));
  }, [topic, subscribe]);
}
