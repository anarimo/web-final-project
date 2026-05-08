"use client";

import Link from "next/link";
import clsx from "clsx";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Hash,
  Image as ImageIcon,
  Link2,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Search,
  Send,
  Smile,
  Users,
  UserCircle2,
  X
} from "lucide-react";
import type { ReadReceiptMap, TopicFilter } from "./useChatController";
import { useChatController } from "./useChatController";
import { extForVoiceMime, useVoiceRecorder } from "./useVoiceRecorder";
import type { Attachment, Chat, Message } from "@/lib/types";
import { formatChatTime } from "@/lib/datetime";
import { chatPartnerAvatar, chatPartnerName, isPeerOnline, peerStatusLine, userStatusLine } from "@/lib/chatDisplay";
import { getAttachmentVisualKind } from "./attachmentKind";
import { useLanguage } from "@/lib/language";

const EMOJI_PALETTE = [
  "😀", "😁", "😂", "🤣", "😊", "😍", "😘", "😎",
  "🤔", "😐", "😴", "😭", "😡", "🤯", "🥳", "🤝",
  "👍", "👎", "👏", "🙏", "💪", "🔥", "✨", "💯",
  "❤️", "💔", "💖", "💜", "🧡", "💚", "💙", "🤍",
  "🎉", "🎁", "🎂", "🍕", "☕", "🍻", "⚽", "🏆"
];

function MessageAttachmentBlock({
  a,
  toAssetUrl,
  onOpenMedia
}: {
  a: Attachment;
  toAssetUrl: (path?: string | null) => string;
  onOpenMedia?: (url: string, type: "IMAGE" | "VIDEO") => void;
}) {
  const src = toAssetUrl(a.file_url);
  const kind = getAttachmentVisualKind(a);
  if (kind === "image") {
    return (
      <figure className="group/mt relative mt-2 overflow-hidden rounded-xl bg-[#eef1f6] ring-1 ring-black/8">
        {onOpenMedia ? (
          <button
            type="button"
            className="block w-full outline-none focus-visible:ring-2 focus-visible:ring-[#2b8fe6]"
            onClick={() => onOpenMedia(src, "IMAGE")}
          >
            <img
              alt={a.file_name}
              src={src}
              loading="lazy"
              className="max-h-[min(360px,60vh)] w-full cursor-zoom-in bg-white object-cover"
            />
          </button>
        ) : (
          <a href={src} target="_blank" rel="noreferrer" className="block outline-none focus-visible:ring-2 focus-visible:ring-[#2b8fe6]">
            <img
              alt={a.file_name}
              src={src}
              loading="lazy"
              className="max-h-[min(360px,60vh)] w-full cursor-zoom-in bg-white object-cover"
            />
          </a>
        )}
        <figcaption className="pointer-events-none absolute bottom-0 left-0 right-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 pb-1.5 pt-6 text-[11px] text-white/95 opacity-0 transition group-hover/mt:opacity-100">
          {a.file_name}
        </figcaption>
      </figure>
    );
  }
  if (kind === "video") {
    return (
      <figure className="relative mt-2 overflow-hidden rounded-xl bg-zinc-950 ring-1 ring-black/10 shadow-[0_8px_28px_-10px_rgba(0,0,0,0.45)]">
        <video
          controls
          playsInline
          preload="metadata"
          className="max-h-[min(360px,60vh)] w-full bg-black object-contain"
          src={src}
        />
        <figcaption className="border-t border-white/10 bg-black/70 px-2.5 py-1.5 text-[11px] font-medium text-white/90">
          {a.file_name}
        </figcaption>
      </figure>
    );
  }
  if (kind === "audio") {
    const caption = a.file_name.startsWith("voice-") ? "Voice message" : a.file_name;
    return (
      <div className="mt-2 rounded-xl bg-black/[0.04] px-2 py-2 ring-1 ring-black/[0.06]">
        <p className="mb-2 truncate px-1 text-xs text-[#526072]">{caption}</p>
        <audio controls preload="metadata" src={src} className="h-10 w-full" />
      </div>
    );
  }
  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      className="mt-2 block rounded-xl bg-white/95 px-3 py-2.5 text-sm font-medium text-[#2b8fe6] underline-offset-4 ring-1 ring-[#e6eaf0] transition hover:bg-white hover:underline"
    >
      {a.file_name} ({Math.max(1, Math.round(a.size / 1024))} KB)
    </a>
  );
}

function Avatar({
  url,
  name,
  online,
  size = "md"
}: {
  url?: string | null;
  name: string;
  online?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const dims = size === "sm" ? "h-9 w-9 text-xs" : size === "lg" ? "h-16 w-16 text-xl" : "h-11 w-11 text-sm";
  const initial = name.slice(0, 2).toUpperCase();
  return (
    <div className={clsx("relative shrink-0 rounded-full bg-[#dceefa] font-semibold text-[#257fc9]", dims, "flex items-center justify-center overflow-visible shadow-sm ring-1 ring-black/[0.04]")}>
      {url ? <img src={url} alt="" className="h-full w-full rounded-full object-cover" /> : initial}
      {online != null ? (
        <span
          className={clsx(
            "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white",
            online ? "bg-emerald-500" : "bg-zinc-300"
          )}
        />
      ) : null}
    </div>
  );
}

function formatRecordTime(totalSec: number) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function dayKey(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Recent";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function ChatAppInner() {
  const { locale, tr } = useLanguage();
  const c = useChatController();
  const voice = useVoiceRecorder();
  const bottomRef = useRef<HTMLDivElement>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [highlightMessageId, setHighlightMessageId] = useState<number | null>(null);
  const [mobilePane, setMobilePane] = useState<"list" | "thread">("list");
  const [groupModal, setGroupModal] = useState(false);
  const [groupStep, setGroupStep] = useState<1 | 2>(1);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; message: Message } | null>(null);
  const [emojiPickerFor, setEmojiPickerFor] = useState<number | null>(null);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [hiddenMessageIds, setHiddenMessageIds] = useState<Record<number, true>>({});
  const [mediaViewer, setMediaViewer] = useState<{ url: string; type: "IMAGE" | "VIDEO" } | null>(null);
  const pendingUnreadRef = useRef(0);

  const insertEmojiIntoComposer = useCallback(
    (emoji: string) => {
      if (c.editingId !== null) {
        c.setEditDraft(c.editDraft + emoji);
      } else {
        c.setNewMessage(c.newMessage + emoji);
      }
    },
    [c]
  );
  const [dividerAfterIndex, setDividerAfterIndex] = useState<number | null>(null);
  const [chatFilter, setChatFilter] = useState<"all" | "unread" | "groups">("all");

  const selectChat = useCallback(
    (id: string) => {
      pendingUnreadRef.current = c.unreadByChat[Number(id)] ?? 0;
      c.setActiveChatId(id);
      setMobilePane("thread");
    },
    [c]
  );

  useEffect(() => {
    const n = pendingUnreadRef.current;
    if (n <= 0 || c.filteredMessages.length === 0) {
      setDividerAfterIndex(null);
      return;
    }
    const nonDeleted = c.filteredMessages.filter((m) => !m.is_deleted);
    const idx = Math.max(0, nonDeleted.length - n);
    setDividerAfterIndex(idx > 0 ? idx - 1 : -1);
    pendingUnreadRef.current = 0;
  }, [c.filteredMessages, c.activeChatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [c.filteredMessages, c.activeChatId, c.messagesLoading]);

  useEffect(() => {
    function onDocClick(ev: MouseEvent) {
      const target = ev.target as HTMLElement | null;
      if (target?.closest("[data-keep-open='true']")) return;
      setCtx(null);
      setEmojiPickerFor(null);
      setComposerEmojiOpen(false);
    }
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  const typingLabel = useMemo(() => {
    const ids = Object.entries(c.typingUsers)
      .filter(([, v]) => v)
      .map(([k]) => Number(k));
    if (!ids.length) return null;
    return "Someone is typing…";
  }, [c.typingUsers]);

  const chatSearchMatches = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return c.filteredMessages
      .filter((m) => !hiddenMessageIds[m.id])
      .filter((m) => !m.is_deleted && (m.content ?? "").toLowerCase().includes(q))
      .slice()
      .reverse()
      .slice(0, 30);
  }, [chatSearchQuery, c.filteredMessages, hiddenMessageIds]);

  const mediaInChat = useMemo(() => {
    const list: { url: string; type: string }[] = [];
    for (const m of c.messages) {
      for (const a of m.attachments ?? []) {
        const k = getAttachmentVisualKind(a);
        if (k === "image") list.push({ url: c.toAssetUrl(a.file_url), type: "IMAGE" });
        else if (k === "video") list.push({ url: c.toAssetUrl(a.file_url), type: "VIDEO" });
      }
    }
    return list.slice(-12).reverse();
  }, [c.messages, c.toAssetUrl]);

  const filesInChat = useMemo(() => {
    const list: { name: string; url: string }[] = [];
    for (const m of c.messages) {
      for (const a of m.attachments ?? []) {
        if (getAttachmentVisualKind(a) === "file")
          list.push({ name: a.file_name, url: c.toAssetUrl(a.file_url) });
      }
    }
    return list.slice(-8).reverse();
  }, [c.messages, c.toAssetUrl]);

  const linksInChat = useMemo(() => {
    const re = /(https?:\/\/[^\s]+)/g;
    const found: string[] = [];
    for (const m of c.messages) {
      const t = m.content ?? "";
      for (const x of t.match(re) ?? []) found.push(x);
    }
    return [...new Set(found)].slice(-8).reverse();
  }, [c.messages]);

  const visibleChats = useMemo(() => {
    if (chatFilter === "all") return c.chats;
    if (chatFilter === "unread") return c.chats.filter((chat) => (c.unreadByChat[chat.id] ?? 0) > 0);
    if (chatFilter === "groups") return c.chats.filter((chat) => chat.type === "GROUP" || chat.type === "SUPERGROUP");
    return c.chats;
  }, [c.chats, c.unreadByChat, chatFilter]);

  if (c.initialLoad || !c.me) {
    return (
      <div className="flex h-screen flex-col gap-3 bg-[#f5f7fa] p-4 md:flex-row md:p-5">
        <div className="hidden w-56 shrink-0 space-y-3 lg:block">
          <div className="h-12 animate-pulse rounded-2xl bg-white shadow-sm ring-1 ring-[#e6eaf0]" />
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-white shadow-sm ring-1 ring-[#e6eaf0]" />
            ))}
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="h-14 animate-pulse rounded-2xl bg-white shadow-sm ring-1 ring-[#e6eaf0]" />
          <div className="min-h-0 flex-1 animate-pulse rounded-2xl bg-white shadow-sm ring-1 ring-[#e6eaf0]" />
        </div>
      </div>
    );
  }

  const me = c.me;
  const active = c.activeChat;
  const detailsAvatarUrl = active ? c.toAssetUrl(chatPartnerAvatar(active)) : c.toAssetUrl(me.avatar_url);
  const detailsName = active ? chatPartnerName(active) : me.display_name;
  const detailsUsername = active?.type === "PRIVATE" && active.peer_user ? `@${active.peer_user.username}` : null;
  const detailsDescription =
    active?.type === "PRIVATE" && active.peer_user
      ? peerStatusLine(active.peer_user)
      : [active?.type, active?.description].filter(Boolean).join(" · ") || null;

  const groupOrSuperSubtitle =
    active && active.type !== "PRIVATE"
      ? `${active.member_count ?? c.groupInfoMembers.length} participants`
      : "";

  const headerStatusLine =
    active?.type === "PRIVATE"
      ? active.peer_user
        ? `@${active.peer_user.username} · ${peerStatusLine(active.peer_user)}`
        : tr("Private chat · refresh if contact failed to load", "Личный чат · обновите страницу, если контакт не подгрузился")
      : groupOrSuperSubtitle;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#eaf0f6] text-[#1c2434]">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1820px] flex-1 gap-0 px-0 md:gap-2 md:px-2 md:py-2 lg:gap-3 lg:px-3 lg:py-3">
        {/* Main rail */}
        {/* Mobile overlay for left nav */}
        {navOpen ? (
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-40 bg-[#1c2434]/25 backdrop-blur-[1px] md:hidden"
            onClick={() => setNavOpen(false)}
          />
        ) : null}

        <aside
          className={clsx(
            "flex shrink-0 flex-col border-[#deE7f2] bg-[#f8fbff] shadow-[0_8px_28px_-20px_rgba(24,55,88,0.5)] transition-[width,transform] duration-200 ease-out md:rounded-l-2xl md:border-r lg:rounded-2xl",
            "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:border-r",
            navOpen ? "max-md:translate-x-0" : "max-md:pointer-events-none max-md:-translate-x-full",
            navOpen ? "w-[88px] md:w-[88px]" : "w-0 max-md:w-[88px] md:w-0 md:overflow-hidden md:border-transparent md:shadow-none"
          )}
        >
          <div className="flex flex-col items-center gap-2 border-b border-[#e6eaf0]/80 px-2 py-3">
            <button
              type="button"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#7a8499] transition hover:bg-[#f0f3f8] md:hidden"
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = "/profile";
              }}
              className="mx-auto rounded-2xl p-1.5 transition hover:bg-[#edf4fc]"
            >
              <Avatar url={c.toAssetUrl(me.avatar_url)} name={me.display_name} online size="sm" />
            </button>
            <p className="max-w-full truncate px-1 text-center text-[11px] font-semibold text-[#314157]">{me.display_name}</p>
          </div>
          <nav className="flex flex-1 flex-col gap-1 p-2">
            <NavItem icon={UserCircle2} label="Profile" href="/profile" />
            <NavItemButton
              icon={Users}
              label="New group"
              onClick={() => {
                setGroupModal(true);
              }}
            />
            <NavItemButton icon={MessageSquare} label="Contacts" onClick={() => setContactsOpen(true)} />
            <NavItemButton icon={Phone} label="Calls" onClick={() => {}} className="text-[#aab3c5] hover:bg-transparent hover:text-[#aab3c5]" />
            <div className="flex-1" />
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem("token");
                window.location.href = "/login";
              }}
              className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-medium text-[#e14f5f] transition hover:bg-[#fdecef]"
            >
              <LogOut className="h-5 w-5 shrink-0 opacity-90" />
              <span className="hidden">Logout</span>
            </button>
          </nav>
        </aside>

        {/* Chat list column */}
        <section
          className={clsx(
            "flex min-h-0 w-full flex-col overflow-hidden bg-white shadow-[0_12px_34px_-24px_rgba(20,45,78,0.45)] ring-1 ring-[#dde7f2] transition-[border-radius] duration-200 md:max-w-[390px] md:rounded-2xl lg:max-w-[420px]",
            mobilePane === "thread" ? "hidden md:flex" : "flex rounded-none md:rounded-2xl"
          )}
        >
          <header className="sticky top-0 z-20 border-b border-[#e6eaf0] bg-white/95 px-3 py-3 backdrop-blur md:px-4">
            <div className="mb-2 flex items-center gap-2">
            <button
              type="button"
              className={clsx(
                "-ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-[#7a8499] hover:bg-[#f0f3f8]"
              )}
              onClick={() => setNavOpen((v) => !v)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#aab3c5]" />
              <input
                value={c.search}
                onChange={(e) => void c.searchPeople(e.target.value)}
                placeholder="Search people"
                className="w-full rounded-full border border-[#dce6f2] bg-[#f2f6fb] py-2.5 pl-9 pr-3 text-sm outline-none ring-[#dceefa]/0 transition placeholder:text-[#9aa8bd] focus:border-[#a8d4f8] focus:bg-white focus:ring-2 focus:ring-[#dceefa]"
              />
            </div>
            </div>
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {[
                { id: "all", label: "All" },
                { id: "unread", label: "Unread" },
                { id: "groups", label: "Groups" }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChatFilter(tab.id as "all" | "unread" | "groups")}
                  className={clsx(
                    "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                    chatFilter === tab.id
                      ? "bg-[#e6f3ff] text-[#1c79bf] shadow-sm ring-1 ring-[#cfe6f9]"
                      : "text-[#6f7f95] hover:bg-[#f2f7fd]"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </header>
          {c.search.trim() && c.searchUsers.length > 0 ? (
            <div className="max-h-40 space-y-1 overflow-auto border-b border-[#e6eaf0] px-3 py-2 md:px-4">
              {c.searchUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => void c.openPrivate(u.id)}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm transition hover:bg-[#f0f7fd]"
                >
                  <Avatar url={c.toAssetUrl(u.avatar_url)} name={u.display_name} online={u.online_status === "ONLINE"} size="sm" />
                  <span className="min-w-0 font-medium text-[#1c2434]">
                    {u.display_name}{" "}
                    <span className="font-normal text-[#7a8499]">@{u.username}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visibleChats.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <div className="rounded-2xl bg-[#f0f7fd] p-4 text-[#2b8fe6]">
                  <MessageSquare className="h-8 w-8" />
                </div>
                <p className="text-sm font-medium text-[#1c2434]">No conversations yet</p>
                <p className="text-xs text-[#7a8499]">Find people above or create a group from the sidebar.</p>
              </div>
            ) : (
              visibleChats.map((chat) => (
                <ChatListRow
                  key={chat.id}
                  chat={chat}
                  active={c.activeChatId === String(chat.id)}
                  unread={c.unreadByChat[chat.id] ?? 0}
                  preview={c.lastPreviewByChat[chat.id]}
                  online={isPeerOnline(chat)}
                  onClick={() => selectChat(String(chat.id))}
                  onMarkUnread={() => c.markChatUnread(chat.id)}
                  toAssetUrl={c.toAssetUrl}
                />
              ))
            )}
          </div>
        </section>

        {/* Conversation */}
        <section
          className={clsx(
            "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white shadow-[0_14px_38px_-26px_rgba(20,45,78,0.45)] ring-1 ring-[#dde7f2] md:rounded-2xl",
            mobilePane === "list" ? "hidden md:flex" : "flex rounded-none md:rounded-2xl"
          )}
        >
          {!c.activeChatId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="rounded-3xl bg-[#f0f7fd] p-6 text-[#2b8fe6] shadow-inner">
                <MessageSquare className="h-10 w-10" />
              </div>
              <p className="text-lg font-semibold text-[#1c2434]">Select a chat</p>
              <p className="max-w-sm text-sm text-[#7a8499]">Pick a conversation from the list to read and send messages.</p>
            </div>
          ) : (
            <>
              <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#e3ebf5] bg-white/95 px-3 py-2.5 backdrop-blur md:px-4">
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#7a8499] hover:bg-[#f0f3f8] md:hidden"
                  onClick={() => setMobilePane("list")}
                  aria-label="Back to chats"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setChatInfoOpen(true)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1 text-left transition hover:bg-[#f8f9fc]"
                >
                  <Avatar
                    url={c.toAssetUrl(active ? chatPartnerAvatar(active) : null)}
                    name={active ? chatPartnerName(active) : "Chat"}
                    online={active ? isPeerOnline(active) : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[#1c2434]">
                      {active ? chatPartnerName(active) : tr("Chat", "Чат")}
                    </p>
                    <p className="truncate text-xs text-[#7a8499]">
                      {headerStatusLine}
                      {typingLabel ? <span className="font-medium text-[#2b8fe6]"> · {typingLabel}</span> : null}
                    </p>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-0.5">
                  <IconGhost
                    label="Search"
                    onClick={() => {
                      setChatSearchOpen(true);
                    }}
                  >
                    <Search className="h-5 w-5" />
                  </IconGhost>
                  <button
                    type="button"
                    className={clsx(
                      "flex h-10 w-10 items-center justify-center rounded-xl transition",
                      chatInfoOpen ? "bg-[#dceefa] text-[#1c7699]" : "text-[#7a8499] hover:bg-[#f0f3f8]"
                    )}
                    onClick={() => setChatInfoOpen((v) => !v)}
                    aria-label="Toggle chat info"
                    title={tr("Chat info", "Информация о чате")}
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </div>
              </header>

              {active && c.pinnedByChat[active.id] ? (
              <div className="border-b border-[#e6eaf0] bg-[#f8fafc] px-3 py-2 md:px-4">
                <div className="flex items-start gap-2 rounded-xl bg-white px-3 py-2 shadow-sm ring-1 ring-[#e6eaf0]/80">
                  <Pin className="mt-0.5 h-4 w-4 shrink-0 text-[#2b8fe6]" />
                  <button
                    type="button"
                    className="min-w-0 flex-1 cursor-pointer text-left text-sm"
                    onClick={() => {
                      const pinned = active ? c.pinnedByChat[active.id] : null;
                      if (!pinned) return;
                      if (active?.type === "SUPERGROUP") {
                        c.setTopicFilter(pinned.topic_id == null ? "general" : pinned.topic_id);
                      }
                      setHighlightMessageId(pinned.id);
                      window.setTimeout(() => {
                        document.getElementById(`message-${pinned.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        window.setTimeout(
                          () => setHighlightMessageId((current) => (current === pinned.id ? null : current)),
                          1400
                        );
                      }, 0);
                    }}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#7a8499]">Pinned</p>
                    <p className="truncate text-[#1c2434]">
                      {c.pinnedByChat[active.id]?.is_deleted
                        ? "Deleted message"
                        : c.pinnedByChat[active.id]?.content || "Attachment"}
                    </p>
                  </button>
                  <button
                    type="button"
                    className="ml-auto text-[#7a8499] hover:text-[#1c2434]"
                    onClick={() => void c.unpinMessage(active.id)}
                    aria-label="Unpin"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              ) : null}

              {active && (active.type === "GROUP" || active.type === "SUPERGROUP") ? (
                <div className="flex gap-1.5 overflow-x-auto border-b border-[#e6eaf0] bg-[#fafbfc] px-2 py-2 lg:hidden">
                  {c.displayTopicRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => c.setTopicFilter(row.topicId)}
                      className={clsx(
                        "whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition",
                        c.topicFilter === row.topicId
                          ? "bg-[#dceefa] text-[#135c8a] shadow-sm"
                          : "bg-white text-[#526072] ring-1 ring-[#e6eaf0]"
                      )}
                    >
                      #{row.title}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="flex min-h-0 flex-1">
                {active && (active.type === "GROUP" || active.type === "SUPERGROUP") ? (
                  <div className="hidden w-[200px] shrink-0 flex-col border-r border-[#e6eaf0] bg-[#fafbfc] lg:flex">
                    <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">Topics</p>
                    <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
                      {c.displayTopicRows.map((row) => {
                        const selected = c.topicFilter === row.topicId;
                        const unread =
                          c.topicUnread[active.id]?.[row.topicId === "general" ? "general" : String(row.topicId)] ?? 0;
                        return (
                          <button
                            key={row.id}
                            type="button"
                            onClick={() => c.setTopicFilter(row.topicId)}
                            className={clsx(
                              "flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-left text-sm transition",
                              selected ? "bg-[#dceefa] text-[#135c8a] shadow-sm" : "text-[#1c2434] hover:bg-white"
                            )}
                          >
                            <span className="flex items-center gap-1.5 font-medium">
                              <Hash className="h-3.5 w-3.5 opacity-60" />
                              {row.title}
                            </span>
                            <span className="line-clamp-1 pl-5 text-[11px] text-[#7a8499]">
                              Last: {snippetForTopic(c, active.id, row.topicId)}
                            </span>
                            {unread > 0 ? (
                              <span className="ml-5 mt-1 inline-flex min-w-[1.25rem] justify-center rounded-md bg-[#2b8fe6] px-1.5 text-[10px] font-bold text-white">
                                {unread > 99 ? "99+" : unread}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {active.type === "SUPERGROUP" && c.supergroupTopics.length === 0 ? (
                        <p className="px-2 pt-2 text-[11px] leading-relaxed text-[#aab3c5]">
                          {"Create topics using the supergroup API or use \"General\" for the main thread."}
                        </p>
                      ) : null}
                    </div>
                    <div className="border-t border-[#e6eaf0] p-3 text-[11px] text-[#7a8499]">
                      Roles: Admin / moderator / member - more member info appears after API expansion.
                    </div>
                  </div>
                ) : null}

                <div className="relative min-h-0 flex-1 overflow-hidden bg-[#f2f5fa]">
                  {c.messagesLoading ? (
                    <div className="space-y-3 p-4">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className={clsx("flex", i % 2 ? "justify-end" : "justify-start")}>
                          <div className={clsx("h-12 max-w-[70%] animate-pulse rounded-2xl", i % 2 ? "w-48 bg-[#dceefa]" : "w-56 bg-white shadow-sm ring-1 ring-[#e6eaf0]")} />
                        </div>
                      ))}
                    </div>
                  ) : c.filteredMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                      <div className="mb-3 rounded-full bg-white p-5 shadow-[0_8px_30px_-12px_rgba(43,143,230,0.35)] ring-1 ring-[#e6eaf0]">
                        <MessageSquare className="h-8 w-8 text-[#bcdff5]" />
                      </div>
                      <p className="text-sm font-medium text-[#1c2434]">{tr("Messages will appear here", "Здесь появятся сообщения")}</p>
                      <p className="mt-1 text-xs text-[#7a8499]">{tr("Write the first message or choose another topic.", "Напишите первое сообщение или выберите другую тему.")}</p>
                    </div>
                  ) : (
                    <div className="h-full space-y-2 overflow-y-auto px-3 py-4 md:px-5">
                      {c.filteredMessages.filter((m) => !hiddenMessageIds[m.id]).map((m, idx) => {
                        const mine = m.author_id === me.id;
                        const showDivider =
                          dividerAfterIndex !== null &&
                          idx === (dividerAfterIndex === -1 ? 0 : dividerAfterIndex + 1);

                        const replyTarget = m.reply_to_message_id
                          ? c.messages.find((x) => x.id === m.reply_to_message_id)
                          : undefined;

                        const prev = idx > 0 ? c.filteredMessages[idx - 1] : null;
                        const showDate = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
                        return (
                          <div key={m.id}>
                            {showDate ? (
                              <div className="my-3 flex justify-center">
                                <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#6e8097] shadow-sm ring-1 ring-[#dde6f1]">
                                  {dayLabel(m.created_at)}
                                </span>
                              </div>
                            ) : null}
                            {showDivider ? (
                              <div className="my-4 flex items-center gap-3">
                                <div className="h-px flex-1 bg-[#dce4ee]" />
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#2b8fe6]">Unread</span>
                                <div className="h-px flex-1 bg-[#dce4ee]" />
                              </div>
                            ) : null}
                            <div className={clsx("flex", mine ? "justify-end" : "justify-start")}>
                              <div
                                id={`message-${m.id}`}
                                role="article"
                                className={clsx(
                                  "group relative max-w-[min(520px,80%)] rounded-2xl px-3.5 py-2.5 text-left shadow-[0_10px_28px_-22px_rgba(0,0,0,0.45)] ring-1 transition duration-150 outline-none select-text",
                                  mine ? "rounded-br-md bg-[#e2f3ff] text-[#17344d] ring-[#cde6fb]" : "rounded-bl-md bg-white text-[#1c2434] ring-[#e4ebf4] hover:bg-[#fcfdff]",
                                  highlightMessageId === m.id && "ring-2 ring-[#2b8fe6] shadow-[0_0_0_3px_rgba(43,143,230,0.2)]",
                                  m.forwarded_from_message_id ? "ring-[#fcd67a]/60" : null
                                )}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  const t = ev.target as HTMLElement;
                                  if (t.closest("button,a,[role='button']")) return;
                                  setEmojiPickerFor((id) => (id === m.id ? null : m.id));
                                }}
                                onContextMenu={(ev) => {
                                  ev.preventDefault();
                                  setCtx({ x: ev.clientX, y: ev.clientY, message: m });
                                }}
                                data-keep-open="true"
                              >
                                {m.forwarded_from_message_id ? (
                                  <p className="mb-1 border-l-2 border-[#2b8fe6] pl-2 text-[11px] font-medium uppercase tracking-wide text-[#257fc9]">
                                    Forwarded
                                  </p>
                                ) : null}
                                {replyTarget ? (
                                  <div className="mb-2 rounded-lg border border-black/[0.06] bg-black/[0.02] px-2 py-1 text-[12px] text-[#526072]">
                                    <p className="font-medium text-[#2b8fe6]">Reply</p>
                                    <p className="line-clamp-2">{replyTarget.is_deleted ? "[deleted]" : replyTarget.content}</p>
                                  </div>
                                ) : null}
                                {m.is_deleted ? (
                                  <p className="text-sm italic text-[#7a8499]">Message deleted</p>
                                ) : m.content?.trim() ? (
                                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.content}</p>
                                ) : null}
                                {(m.attachments ?? []).map((a) => (
                                  <MessageAttachmentBlock
                                    key={a.id}
                                    a={a}
                                    toAssetUrl={c.toAssetUrl}
                                    onOpenMedia={(url, type) => setMediaViewer({ url, type })}
                                  />
                                ))}
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <span className="text-[10px] tabular-nums text-[#7a8499]">
                                    {formatChatTime(m.created_at, locale)}
                                  </span>
                                  {mine ? (
                                    <ReadTicks messageId={m.id} receipts={c.readReceipts} />
                                  ) : null}
                                  <button
                                    type="button"
                                    className="ml-auto rounded-lg p-1 text-[#7a8499] opacity-0 transition hover:bg-black/[0.04] hover:text-[#1c2434] group-hover:opacity-100"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setCtx({ x: e.clientX, y: e.clientY, message: m });
                                    }}
                                    data-keep-open="true"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </button>
                                </div>
                                <ReactionStrip reactions={c.reactions[m.id]} onAdd={(emoji) => c.toggleReaction(String(m.id), emoji)} />
                                {emojiPickerFor === m.id ? (
                                  <div
                                    className="absolute right-0 top-full z-20 mt-1 flex gap-1 rounded-xl border border-[#e6eaf0] bg-white p-1.5 shadow-lg"
                                    onClick={(ev) => ev.stopPropagation()}
                                  >
                                    {["👍", "❤️", "😂", "🔥", "👀"].map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        className="rounded-lg px-1.5 py-0.5 text-lg hover:bg-[#f0f7fd]"
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          c.toggleReaction(String(m.id), em);
                                          setEmojiPickerFor(null);
                                        }}
                                      >
                                        {em}
                                      </button>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {typingLabel ? (
                        <div className="flex justify-start pb-2">
                          <div className="rounded-2xl rounded-bl-md bg-white px-4 py-2.5 shadow-sm ring-1 ring-[#e6eaf0]">
                            <TypingDots />
                          </div>
                        </div>
                      ) : null}
                      <div ref={bottomRef} />
                    </div>
                  )}
                </div>
              </div>

              {(c.replyTo || c.editingId !== null) && (
                <div className="flex items-center gap-2 border-t border-[#e6eaf0] bg-[#f8fafc] px-3 py-2 text-sm md:px-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-[#2b8fe6]">{c.editingId !== null ? "Editing message" : "Replying"}</p>
                    <p className="truncate text-[#526072]">
                      {c.editingId !== null
                        ? c.editDraft.slice(0, 120)
                        : c.replyTo?.is_deleted
                          ? "[deleted]"
                          : c.replyTo?.content?.slice(0, 140)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg p-1 text-[#7a8499] hover:bg-black/[0.05]"
                    onClick={() => {
                      c.setReplyTo(null);
                      c.setEditingId(null);
                      c.setEditDraft("");
                    }}
                    aria-label="Cancel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <form onSubmit={(e) => void c.sendMessage(e)} className="sticky bottom-0 border-t border-[#e6eaf0] bg-white/95 p-2 backdrop-blur md:p-3">
                <div className="flex items-end gap-1.5 rounded-2xl bg-white px-1 md:gap-2">
                  <label
                    className={clsx(
                        "flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7a8499] transition hover:bg-[#edf4fc] hover:text-[#2b8fe6]",
                      voice.isRecording && "pointer-events-none opacity-40"
                    )}
                  >
                    <Paperclip className="h-5 w-5" />
                    <input
                      type="file"
                      className="hidden"
                      disabled={voice.isRecording}
                      onChange={(e) => e.target.files?.[0] && void c.uploadAttachment(e.target.files[0])}
                    />
                  </label>
                  <div className="relative" onClick={(e) => e.stopPropagation()} data-keep-open="true">
                    <button
                      type="button"
                      disabled={voice.isRecording}
                      className={clsx(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40",
                        composerEmojiOpen
                          ? "bg-[#dceefa] text-[#1c7699]"
                          : "text-[#7a8499] hover:bg-[#f0f3f8] hover:text-[#2b8fe6]"
                      )}
                      aria-label="Emoji"
                      onClick={() => setComposerEmojiOpen((v) => !v)}
                    >
                      <Smile className="h-5 w-5" />
                    </button>
                    {composerEmojiOpen ? (
                      <div className="absolute bottom-full left-0 z-30 mb-2 w-[260px] rounded-2xl border border-[#e6eaf0] bg-white p-2 shadow-[0_12px_40px_-12px_rgba(28,36,52,0.35)]" data-keep-open="true">
                        <div className="grid grid-cols-8 gap-1">
                          {EMOJI_PALETTE.map((em) => (
                            <button
                              key={em}
                              type="button"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:bg-[#f0f7fd]"
                              onClick={() => {
                                insertEmojiIntoComposer(em);
                              }}
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {voice.isRecording ? (
                    <>
                      <div className="flex min-h-[44px] flex-1 items-center gap-2 rounded-2xl border border-red-200/80 bg-red-50/90 px-4 py-2.5 ring-1 ring-red-100">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.25)]" aria-hidden />
                        <span className="text-[15px] font-medium text-[#991b1b]">{tr("Recording", "Запись")} {formatRecordTime(voice.elapsedSec)}</span>
                      </div>
                      <button
                        type="button"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#7a8499] transition hover:bg-[#f0f3f8] hover:text-[#b91c1c]"
                        aria-label={tr("Cancel recording", "Отменить запись")}
                        onClick={() => voice.cancel()}
                      >
                        <X className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2b8fe6] text-white shadow-[0_4px_14px_-4px_rgba(43,143,230,0.65)] transition hover:bg-[#2180d9] active:scale-[0.98]"
                        aria-label={tr("Send voice message", "Отправить голосовое")}
                        onClick={() => {
                          void (async () => {
                            voice.setError(null);
                            const blob = await voice.stop();
                            if (!blob || blob.size < 400) {
                              voice.setError(tr("Recording is too short.", "Слишком короткая запись."));
                              return;
                            }
                            const ext = extForVoiceMime(blob.type);
                            const type = blob.type || `audio/${ext === "m4a" ? "mp4" : ext}`;
                            const file = new File([blob], `voice-${Date.now()}.${ext}`, { type });
                            try {
                              await c.uploadAttachment(file);
                            } catch (err) {
                              voice.setError(err instanceof Error ? err.message : tr("Failed to send.", "Не удалось отправить"));
                            }
                          })();
                        }}
                      >
                        <Check className="h-5 w-5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <textarea
                        value={c.editingId !== null ? c.editDraft : c.newMessage}
                        onChange={(e) =>
                          c.editingId !== null ? c.setEditDraft(e.target.value) : void c.onTyping(e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void c.sendMessage();
                          }
                        }}
                        placeholder="Write a message…"
                        rows={1}
                        className="max-h-32 min-h-[44px] flex-1 resize-none overflow-y-auto rounded-3xl border border-[#dde7f3] bg-[#f5f8fc] px-4 py-2.5 text-[15px] leading-6 outline-none ring-0 transition focus:border-[#abd8fb] focus:bg-white focus:ring-2 focus:ring-[#dceefa]"
                      />
                      <button
                        type="button"
                        disabled={!c.activeChatId || c.editingId !== null}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#7a8499] transition hover:bg-[#edf4fc] hover:text-[#2b8fe6] disabled:cursor-not-allowed disabled:opacity-35"
                        aria-label={tr("Voice message", "Голосовое сообщение")}
                        onClick={() => {
                          void voice.start();
                        }}
                      >
                        <Mic className="h-5 w-5" />
                      </button>
                      <button
                        type="submit"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2b8fe6] text-white shadow-[0_8px_20px_-8px_rgba(43,143,230,0.8)] transition hover:bg-[#2180d9] active:scale-[0.98]"
                        aria-label="Send"
                      >
                        <Send className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>
                {voice.error ? <p className="mt-2 px-1 text-xs text-red-600">{voice.error}</p> : null}
              </form>
            </>
          )}
        </section>

      {chatInfoOpen ? (
        <Modal onClose={() => setChatInfoOpen(false)} title={tr("Chat details", "Детали чата")}>
          <div className="max-h-[70vh] overflow-y-auto">
            <div className="flex flex-col items-center text-center">
              <Avatar url={detailsAvatarUrl} name={detailsName} size="lg" />
              <p className="mt-3 text-lg font-semibold text-[#1c2434]">{detailsName}</p>
              {detailsUsername ? <p className="text-sm text-[#7a8499]">{detailsUsername}</p> : null}
              {detailsDescription ? <p className="mt-2 text-xs text-[#7a8499]">{detailsDescription}</p> : null}
              {!active ? <p className="mt-2 text-xs text-[#7a8499]">{userStatusLine(me)}</p> : null}
            </div>
            <div className="mt-8 space-y-5">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">{tr("Active chat", "Активный чат")}</p>
                  <div className="rounded-xl bg-[#f8fafc] p-3 text-left ring-1 ring-[#e6eaf0]">
                    <p className="font-medium text-[#1c2434]">{active ? chatPartnerName(active) : "—"}</p>
                    <p className="mt-1 text-xs text-[#7a8499]">
                      {active?.type === "PRIVATE" && active.peer_user ? (
                        <>
                          @{active.peer_user.username}
                          <span className="mx-1">·</span>
                          {peerStatusLine(active.peer_user)}
                        </>
                      ) : (
                        <>
                          {[active?.type, active?.description].filter(Boolean).join(" · ") || "—"}
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div>
                  <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">
                    <ImageIcon className="h-3.5 w-3.5" /> {tr("Media", "Медиа")}
                  </p>
                  {mediaInChat.length ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      {mediaInChat.map((item, i) => (
                        <button
                          key={i}
                          type="button"
                          className="aspect-square overflow-hidden rounded-lg bg-[#eef1f6]"
                          onClick={() => setMediaViewer({ url: item.url, type: item.type as "IMAGE" | "VIDEO" })}
                        >
                          {item.type === "IMAGE" ? (
                            <img src={item.url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <video src={item.url} className="h-full w-full object-contain" muted />
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-[#aab3c5]">{tr("No image/video attachments in this chat.", "Нет вложений-изображений в этой беседе.")}</p>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">{tr("Files", "Файлы")}</p>
                  {filesInChat.length ? (
                    <ul className="space-y-1 text-sm">
                      {filesInChat.map((f, i) => (
                        <li key={i}>
                          <a href={f.url} className="text-[#2b8fe6] hover:underline" target="_blank" rel="noreferrer">
                            {f.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[#aab3c5]">{tr("No files.", "Нет файлов.")}</p>
                  )}
                </div>
                <div>
                  <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">
                    <Link2 className="h-3.5 w-3.5" /> {tr("Links", "Ссылки")}
                  </p>
                  {linksInChat.length ? (
                    <ul className="space-y-1 text-sm">
                      {linksInChat.map((l) => (
                        <li key={l}>
                          <a href={l} className="break-all text-[#2b8fe6] hover:underline" target="_blank" rel="noreferrer">
                            {l}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[#aab3c5]">{tr("No links in messages.", "Ссылок в сообщениях нет.")}</p>
                  )}
                </div>
                {active && (active.type === "GROUP" || active.type === "SUPERGROUP") ? (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#7a8499]">Members</p>
                    <div className="space-y-2">
                      {c.groupInfoMembers.map((m) => (
                        <div key={m.user_id} className="rounded-xl border border-[#e6eaf0] px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Avatar url={c.toAssetUrl(m.user.avatar_url)} name={m.user.display_name} size="sm" online />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{m.user.display_name}</p>
                              <p className="truncate text-xs text-[#7a8499]">@{m.user.username}</p>
                            </div>
                            <span className="rounded-md bg-[#f0f7fd] px-2 py-0.5 text-[10px] font-semibold text-[#1c7699]">
                              {m.role.toLowerCase()}
                            </span>
                          </div>
                          {active.my_role === "OWNER" && m.user_id !== me.id && m.role !== "OWNER" ? (
                            <div className="mt-2 flex gap-1">
                              <button
                                type="button"
                                onClick={() => void c.setMemberRole(active.id, m.user_id, m.role === "ADMIN" ? "MEMBER" : "ADMIN")}
                                className="rounded-lg border border-[#dbe3ef] px-2 py-1 text-[11px]"
                              >
                                {m.role === "ADMIN" ? "Remove admin" : "Make admin"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void c.removeGroupMember(active.id, m.user_id)}
                                className="rounded-lg border border-red-200 px-2 py-1 text-[11px] text-red-600"
                              >
                                Remove
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                      {(active.my_role === "OWNER" || active.my_role === "ADMIN") ? (
                        <button
                          type="button"
                          className="w-full rounded-xl border border-dashed border-[#bcdff5] px-3 py-2 text-sm text-[#1c7699]"
                          onClick={() => void c.searchGroupMembers(c.groupMemberSearch)}
                        >
                          Add participant from search above
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
            </div>
          </div>
        </Modal>
      ) : null}
      </div>

      {ctx ? (
        <ContextMenu
          x={ctx.x}
          y={ctx.y}
          mine={ctx.message.author_id === me.id}
          onClose={() => setCtx(null)}
          onReply={() => {
            c.setReplyTo(ctx.message);
            c.setEditingId(null);
            setCtx(null);
          }}
          onEdit={() => {
            if (ctx.message.author_id !== me.id) return;
            c.setEditingId(ctx.message.id);
            c.setEditDraft(ctx.message.content ?? "");
            c.setReplyTo(null);
            setCtx(null);
          }}
          onDeleteForMe={() => {
            setHiddenMessageIds((prev) => ({ ...prev, [ctx.message.id]: true }));
            setCtx(null);
          }}
          onDeleteForEveryone={() => {
            const confirmed = window.confirm(tr("Delete message for everyone in this chat?", "Удалить сообщение у всех участников чата?"));
            if (!confirmed) return;
            void c.deleteMessage(ctx.message.id);
            setCtx(null);
          }}
          onForward={() => {
            setForwardMsg(ctx.message);
            setCtx(null);
          }}
          onPin={() => {
            void c.pinMessage(ctx.message.id);
            setCtx(null);
          }}
        />
      ) : null}

      {mediaViewer ? (
        <MediaViewerModal
          media={mediaViewer}
          onClose={() => setMediaViewer(null)}
        />
      ) : null}

      {forwardMsg ? (
        <ForwardModal
          chats={c.chats}
          currentId={c.activeChatId}
          onClose={() => setForwardMsg(null)}
          onPick={(chatId) => {
            void c.forwardMessage(forwardMsg.id, chatId).then(() => setForwardMsg(null));
          }}
        />
      ) : null}

      {groupModal ? (
        <Modal
          onClose={() => {
            c.resetGroupDraft();
            setGroupStep(1);
            setGroupModal(false);
          }}
          title={tr("New group", "Новая группа")}
        >
          {groupStep === 1 ? (
            <>
              <input
                value={c.groupMemberSearch}
                onChange={(e) => {
                  void c.searchGroupMembers(e.target.value);
                }}
                placeholder={tr("Search by name, username, or email", "Поиск по имени, username или email")}
                className="w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {c.groupMembers.map((u) => (
                  <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-[#eaf5ff] px-2.5 py-1 text-xs">
                    <Avatar url={c.toAssetUrl(u.avatar_url)} name={u.display_name} size="sm" />
                    <span>{u.display_name}</span>
                    <button type="button" onClick={() => c.toggleGroupMember(u)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 max-h-44 space-y-1 overflow-auto rounded-xl border border-[#e6eaf0] p-1.5">
                {c.groupMemberCandidates.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-[#7a8499]">{tr("Enter at least 1 character to search members.", "Введите минимум 1 символ для поиска участников.")}</p>
                ) : (
                  c.groupMemberCandidates.map((u) => {
                    const checked = c.groupMembers.some((m) => m.id === u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => c.toggleGroupMember(u)}
                        className={clsx(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition",
                          checked ? "bg-[#eaf5ff] text-[#1c2434]" : "hover:bg-[#f0f7fd]"
                        )}
                      >
                        <input type="checkbox" checked={checked} readOnly className="h-4 w-4 rounded border-[#cfd9e6]" />
                        <Avatar url={c.toAssetUrl(u.avatar_url)} name={u.display_name} size="sm" />
                        <span className="min-w-0">
                          {u.display_name} <span className="text-[#7a8499]">@{u.username}</span>
                          <span className="ml-1 text-[#aab3c5]">{u.email}</span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
              <button
                type="button"
                disabled={c.groupMembers.length === 0}
                className="mt-3 w-full rounded-xl bg-[#2b8fe6] py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => setGroupStep(2)}
              >
                Next
              </button>
            </>
          ) : (
            <>
              <input
                value={c.groupTitle}
                onChange={(e) => c.setGroupTitle(e.target.value)}
                placeholder={tr("Group name", "Название группы")}
                className="w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
              />
              <textarea
                value={c.groupDescription}
                onChange={(e) => c.setGroupDescription(e.target.value)}
                placeholder={tr("Group description", "Описание группы")}
                className="mt-2 w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
              />
              <input
                type="file"
                accept="image/*"
                className="mt-2 w-full text-sm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void c.uploadGroupAvatar(file);
                }}
              />
              <select
                value={c.groupPrivacyType}
                onChange={(e) => c.setGroupPrivacyType(e.target.value as "PRIVATE" | "PUBLIC")}
                className="mt-2 w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none"
              >
                <option value="PRIVATE">Private</option>
                <option value="PUBLIC">Public</option>
              </select>
              {c.groupPrivacyType === "PUBLIC" ? (
                <input
                  value={c.groupUsername}
                  onChange={(e) => c.setGroupUsername(e.target.value)}
                  placeholder="Username/link (example: my_group)"
                  className="mt-2 w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
                />
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGroupStep(1)}
                  className="rounded-xl border border-[#dbe3ef] py-2.5 text-sm font-semibold text-[#526072]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => void c.createGroup().then(() => setGroupModal(false))}
                  disabled={!c.groupTitle.trim() || c.groupMembers.length === 0 || (c.groupPrivacyType === "PUBLIC" && !c.groupUsername.trim())}
                  className="rounded-xl bg-[#2b8fe6] py-2.5 text-sm font-semibold text-white hover:bg-[#2180d9] disabled:opacity-50"
                >
                  Create Group
                </button>
              </div>
            </>
          )}
        </Modal>
      ) : null}

      {contactsOpen ? (
        <Modal onClose={() => setContactsOpen(false)} title={tr("Contacts", "Контакты")}>
          <input
            value={c.search}
            onChange={(e) => void c.searchPeople(e.target.value)}
            placeholder={tr("Name or @username", "Имя или @username")}
            className="w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
          />
          <div className="mt-2 max-h-60 space-y-1 overflow-auto">
            {c.searchUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  void c.openPrivate(u.id);
                  setContactsOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-[#f0f7fd]"
              >
                <Avatar url={c.toAssetUrl(u.avatar_url)} name={u.display_name} size="sm" />
                <span className="text-sm">
                  {u.display_name}{" "}
                  <span className="text-[#7a8499]">@{u.username}</span>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      ) : null}

      {chatSearchOpen ? (
        <Modal
          onClose={() => {
            setChatSearchOpen(false);
            setChatSearchQuery("");
          }}
          title={tr("Search messages", "Поиск по сообщениям")}
        >
          <input
            value={chatSearchQuery}
            onChange={(e) => setChatSearchQuery(e.target.value)}
            placeholder={tr("Enter a word or phrase", "Введите слово или фразу")}
            className="w-full rounded-xl border border-[#e6eaf0] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#dceefa]"
          />
          <div className="mt-2 max-h-72 space-y-1 overflow-auto">
            {chatSearchQuery.trim() && chatSearchMatches.length === 0 ? (
              <p className="px-2 py-1 text-sm text-[#7a8499]">{tr("No matches found.", "Совпадения не найдены.")}</p>
            ) : null}
            {chatSearchMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-[#f0f7fd]"
                onClick={() => {
                  setHighlightMessageId(m.id);
                  setChatSearchOpen(false);
                  window.setTimeout(() => {
                    document.getElementById(`message-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                    window.setTimeout(() => setHighlightMessageId((current) => (current === m.id ? null : current)), 1400);
                  }, 0);
                }}
              >
                <p className="line-clamp-2 text-[#1c2434]">{m.content}</p>
                <p className="mt-1 text-[11px] text-[#7a8499]">{formatChatTime(m.created_at, locale)}</p>
              </button>
            ))}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function snippetForTopic(c: ReturnType<typeof useChatController>, chatId: number, topicId: TopicFilter) {
  const list = c.messages.filter((m) => m.chat_id === chatId && !m.is_deleted);
  const slice =
    topicId === "general" ? list.filter((m) => m.topic_id == null) : list.filter((m) => m.topic_id === topicId);
  const last = slice.at(-1);
  if (!last) return "No messages";
  return last.content?.slice(0, 42) || "Attachment";
}

function NavItem({
  icon: Icon,
  label,
  href,
  muted,
  onClick
}: {
  icon: typeof UserCircle2;
  label: string;
  href: string;
  muted?: boolean;
  onClick?: (e: ReactMouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={clsx(
        "group flex items-center justify-center rounded-xl px-2 py-2.5 text-sm font-medium transition",
        muted ? "text-[#aab3c5]" : "text-[#55657a] hover:bg-[#eaf3fc] hover:text-[#1c7699]"
      )}
      title={label}
    >
      <Icon className="h-5 w-5 shrink-0 opacity-90 transition group-hover:scale-105" />
      <span className="hidden">{label}</span>
    </Link>
  );
}

function NavItemButton({
  icon: Icon,
  label,
  onClick,
  className
}: {
  icon: typeof UserCircle2;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "group flex w-full items-center justify-center rounded-xl px-2 py-2.5 text-left text-sm font-medium text-[#55657a] transition hover:bg-[#eaf3fc] hover:text-[#1c7699]",
        className
      )}
      title={label}
    >
      <Icon className="h-5 w-5 shrink-0 opacity-90 transition group-hover:scale-105" />
      <span className="hidden">{label}</span>
    </button>
  );
}

function ChatListRow({
  chat,
  active,
  unread,
  preview,
  online,
  onClick,
  onMarkUnread,
  toAssetUrl
}: {
  chat: Chat;
  active: boolean;
  unread: number;
  preview?: { text: string; time: string };
  online?: boolean;
  onClick: () => void;
  onMarkUnread: () => void;
  toAssetUrl: (p?: string | null) => string;
}) {
  const title = chatPartnerName(chat);
  const subtitle =
    chat.type === "PRIVATE" && chat.peer_user ? `@${chat.peer_user.username}` : (chat.title ? "" : `#${chat.id}`);
  return (
    <div className="group mx-2 my-1 md:mx-3">
      <div
        className={clsx(
          "flex w-auto items-center gap-3 rounded-2xl px-1.5 py-1.5 text-left transition duration-150",
          active
            ? "bg-[#e7f3ff] shadow-[inset_2px_0_0_0_#2b8fe6,0_8px_20px_-16px_rgba(43,143,230,0.8)]"
            : "hover:bg-[#f4f8fd]"
        )}
      >
        <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 text-left">
          <Avatar url={toAssetUrl(chatPartnerAvatar(chat))} name={title} online={online} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className={clsx("truncate text-[15px] font-semibold", active ? "text-[#135c8a]" : "text-[#1c2434]")}>{title}</p>
              {preview?.time ? <span className="shrink-0 pt-0.5 text-[10px] tabular-nums text-[#aab3c5]">{preview.time}</span> : null}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <p className="truncate text-[12px] text-[#7a8499]">
                {subtitle ? <span className="text-[#aab3c5]">{subtitle} · </span> : null}
                {preview?.text ?? "No messages"}
              </p>
              {unread > 0 ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#2b8fe6]" title="New messages" /> : null}
            </div>
          </div>
        </button>
        {unread === 0 ? (
          <button
            type="button"
            onClick={onMarkUnread}
            className="mr-1 shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold text-[#5d6f87] opacity-0 ring-1 ring-[#d8e3f0] transition hover:bg-white group-hover:opacity-100"
          >
            Unread
          </button>
        ) : null}
      </div>
    </div>
  );
}

function IconGhost({
  children,
  label,
  onClick
}: {
  children: React.ReactNode;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="hidden h-9 w-9 items-center justify-center rounded-lg text-[#7a8499] transition hover:bg-[#edf4fc] sm:flex"
    >
      {children}
    </button>
  );
}

function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-0.5">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-[#9db7ce]"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}

function ReadTicks({ messageId, receipts }: { messageId: number; receipts: ReadReceiptMap }) {
  const count = receipts[messageId]?.size ?? 0;
  return (
    <span className="text-[11px] text-[#5a8eb5]" title="Read status">
      {count > 0 ? "✓✓" : "✓"}
    </span>
  );
}

function ReactionStrip({
  reactions,
  onAdd
}: {
  reactions?: Record<string, number>;
  onAdd: (e: string) => void;
}) {
  if (!reactions || !Object.keys(reactions).length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {Object.entries(reactions).map(([emoji, n]) => (
        <button
          key={emoji}
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            onAdd(emoji);
          }}
          className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] ring-1 ring-black/[0.06] transition hover:bg-white"
        >
          {emoji} {n}
        </button>
      ))}
    </div>
  );
}

function MediaViewerModal({
  media,
  onClose
}: {
  media: { url: string; type: "IMAGE" | "VIDEO" };
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4" data-keep-open="true">
      <button
        type="button"
        className="absolute right-4 top-4 rounded-full bg-white/20 p-2 text-white transition hover:bg-white/30"
        aria-label="Close media"
        onClick={onClose}
      >
        <X className="h-5 w-5" />
      </button>
      {media.type === "IMAGE" ? (
        <img src={media.url} alt="" className="max-h-[92vh] max-w-[96vw] object-contain" />
      ) : (
        <video
          src={media.url}
          controls
          autoPlay
          playsInline
          className="max-h-[92vh] max-w-[96vw] bg-black object-contain"
        />
      )}
    </div>
  );
}

function ContextMenu({
  x,
  y,
  mine,
  onClose,
  onReply,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
  onForward,
  onPin
}: {
  x: number;
  y: number;
  mine: boolean;
  onClose: () => void;
  onReply: () => void;
  onEdit: () => void;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
  onForward: () => void;
  onPin: () => void;
}) {
  const { tr } = useLanguage();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed z-50 min-w-[180px] overflow-hidden rounded-xl border border-[#e6eaf0] bg-white py-1 text-sm shadow-[0_12px_40px_-12px_rgba(28,36,52,0.35)]"
      style={{ left: Math.min(x, typeof window !== "undefined" ? window.innerWidth - 200 : x), top: Math.min(y, typeof window !== "undefined" ? window.innerHeight - 220 : y) }}
      onClick={(e) => e.stopPropagation()}
      data-keep-open="true"
    >
      <MenuBtn onClick={onReply}>{tr("Reply", "Ответить")}</MenuBtn>
      <MenuBtn onClick={onForward}>{tr("Forward", "Переслать")}</MenuBtn>
      <MenuBtn onClick={onPin}>{tr("Pin in chat", "Закрепить в чате")}</MenuBtn>
      {mine ? (
        <>
          <MenuBtn onClick={onEdit}>{tr("Edit", "Изменить")}</MenuBtn>
          <MenuBtn onClick={onDeleteForMe} danger>
            {tr("Delete for me", "Удалить у меня")}
          </MenuBtn>
          <MenuBtn onClick={onDeleteForEveryone} danger>
            {tr("Delete for everyone", "Удалить у всех")}
          </MenuBtn>
        </>
      ) : null}
    </div>
  );
}

function MenuBtn({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("block w-full px-4 py-2 text-left transition hover:bg-[#f0f7fd]", danger && "text-red-600 hover:bg-red-50")}
    >
      {children}
    </button>
  );
}

function ForwardModal({
  chats,
  currentId,
  onClose,
  onPick
}: {
  chats: Chat[];
  currentId: string;
  onClose: () => void;
  onPick: (id: number) => void;
}) {
  const { tr } = useLanguage();
  return (
    <Modal onClose={onClose} title={tr("Forward to...", "Переслать в…")}>
      <div className="max-h-64 space-y-1 overflow-auto">
        {chats
          .filter((chat) => String(chat.id) !== currentId)
          .map((chat) => (
            <button
              key={chat.id}
              type="button"
              onClick={() => onPick(chat.id)}
              className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-[#f0f7fd]"
            >
              {chat.title ?? `Chat #${chat.id}`}
            </button>
          ))}
      </div>
    </Modal>
  );
}

function Modal({
  title,
  children,
  onClose
}: {
  title: string;
  children: import("react").ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1c2434]/40 p-4 backdrop-blur-sm sm:items-center">
      <div className="max-h-[85vh] w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-[#e6eaf0]">
        <div className="flex items-center justify-between border-b border-[#e6eaf0] px-4 py-3">
          <p className="font-semibold text-[#1c2434]">{title}</p>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#7a8499] hover:bg-[#f0f3f8]">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function ChatApp() {
  return <ChatAppInner />;
}
