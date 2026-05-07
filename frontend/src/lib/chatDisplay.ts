import { formatLastSeen } from "./datetime";
import type { Chat, ChatPeer, User } from "./types";

export function chatPartnerName(chat: Chat): string {
  if (chat.type === "PRIVATE" && chat.peer_user) {
    return chat.peer_user.display_name;
  }
  return chat.title ?? `Chat #${chat.id}`;
}

export function chatPartnerAvatar(chat: Chat): string | null | undefined {
  if (chat.type === "PRIVATE" && chat.peer_user?.avatar_url) {
    return chat.peer_user.avatar_url;
  }
  return chat.avatar_url ?? null;
}

export function isPeerOnline(chat: Chat): boolean | undefined {
  if (chat.type !== "PRIVATE" || !chat.peer_user) return undefined;
  return chat.peer_user.online_status === "ONLINE";
}

export function peerStatusLine(peer: ChatPeer | null | undefined): string {
  if (!peer) return "";
  if (peer.online_status === "ONLINE") return "online";
  if (peer.status_text?.trim()) return peer.status_text.trim();
  if (peer.last_seen) {
    try {
      const s = formatLastSeen(peer.last_seen);
      return s ? `last seen ${s}` : "offline";
    } catch {
      return "offline";
    }
  }
  return "offline";
}

export function userStatusLine(user: User | null): string {
  if (!user) return "";
  if (user.online_status === "ONLINE") return "online";
  if (user.status_text?.trim()) return user.status_text.trim();
  if (user.last_seen) {
    try {
      const s = formatLastSeen(user.last_seen);
      return s ? `last seen ${s}` : "offline";
    } catch {
      return "offline";
    }
  }
  return "offline";
}
