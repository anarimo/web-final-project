type SocketHandler = (payload: unknown) => void;

const SOCKET_URL =
  normalizeSocketBase(process.env.NEXT_PUBLIC_SOCKET_URL) ??
  normalizeSocketBase(process.env.NEXT_PUBLIC_API_ORIGIN) ??
  "http://localhost:8000";

function normalizeSocketBase(raw: string | undefined) {
  if (!raw?.trim()) return undefined;
  return raw.replace(/\/$/, "");
}

function toWsUrl(httpUrl: string) {
  if (httpUrl.startsWith("https://")) return httpUrl.replace("https://", "wss://");
  if (httpUrl.startsWith("http://")) return httpUrl.replace("http://", "ws://");
  return httpUrl;
}

export function createSocket(token: string) {
  const ws = new WebSocket(`${toWsUrl(SOCKET_URL)}/ws?token=${encodeURIComponent(token)}`);
  const handlers = new Map<string, Set<SocketHandler>>();

  ws.onmessage = (event) => {
    try {
      const parsed = JSON.parse(String(event.data)) as { event?: string; data?: unknown };
      if (!parsed.event) return;
      handlers.get(parsed.event)?.forEach((cb) => cb(parsed.data));
    } catch {
      // Ignore malformed messages from server.
    }
  };

  return {
    on(event: string, cb: SocketHandler) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)?.add(cb);
    },
    emit(event: string, data: unknown) {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ event, data }));
    },
    disconnect() {
      ws.close();
      handlers.clear();
    }
  };
}
