"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSocket } from "@/lib/socket";
import { api, getToken, toAssetUrl } from "@/lib/api";
import { formatChatListPreviewTime } from "@/lib/datetime";
import { Chat, ChatMemberInfo, Message, NotificationItem, Topic, User } from "@/lib/types";

export type TopicFilter = number | "general";

export type MessageReactions = Record<number, Record<string, number>>;

export type ReadReceiptMap = Record<number, Set<number>>;

function topicKey(t: TopicFilter): string {
  return t === "general" ? "general" : String(t);
}

export function useChatController() {
  const [me, setMe] = useState<User | null>(null);
  const [initialLoad, setInitialLoad] = useState(true);
  const [chats, setChats] = useState<Chat[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeChatId, setActiveChatId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [typingUsers, setTypingUsers] = useState<Record<number, boolean>>({});
  const [searchUsers, setSearchUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupAvatarUrl, setGroupAvatarUrl] = useState("");
  const [groupPrivacyType, setGroupPrivacyType] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [groupUsername, setGroupUsername] = useState("");
  const [groupMemberSearch, setGroupMemberSearch] = useState("");
  const [groupMemberCandidates, setGroupMemberCandidates] = useState<User[]>([]);
  const [groupMembers, setGroupMembers] = useState<User[]>([]);
  const [groupInfoMembers, setGroupInfoMembers] = useState<ChatMemberInfo[]>([]);
  const [topicsByChat, setTopicsByChat] = useState<Record<number, Topic[]>>({});
  const [topicFilter, setTopicFilter] = useState<TopicFilter>("general");
  const [unreadByChat, setUnreadByChat] = useState<Record<number, number>>({});
  const [lastPreviewByChat, setLastPreviewByChat] = useState<
    Record<number, { text: string; time: string }>
  >({});
  const [topicUnread, setTopicUnread] = useState<Record<number, Record<string, number>>>({});
  const [pinnedByChat, setPinnedByChat] = useState<Record<number, Message | null>>({});
  const [reactions, setReactions] = useState<MessageReactions>({});
  const [readReceipts, setReadReceipts] = useState<ReadReceiptMap>({});
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const socketRef = useRef<ReturnType<typeof createSocket> | null>(null);

  const activeChat = useMemo(
    () => chats.find((c) => String(c.id) === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const mergePreview = useCallback((chatId: number, m: Message) => {
    const firstAtt = m.attachments?.[0];
    const voicePreview =
      firstAtt &&
      m.attachments!.length === 1 &&
      (firstAtt.mime_type || "").toLowerCase().startsWith("audio/") &&
      (firstAtt.file_name || "").startsWith("voice-");
    const text =
      m.content?.trim() ||
      (m.attachments?.length
        ? voicePreview
          ? "Голосовое сообщение"
          : `Attachment (${m.attachments.length})`
        : "Message");
    const time = formatChatListPreviewTime(m.created_at);
    setLastPreviewByChat((prev) => ({ ...prev, [chatId]: { text, time } }));
  }, []);

  const bumpTopicUnread = useCallback((chatId: number, tid: TopicFilter) => {
    const key = topicKey(tid);
    setTopicUnread((prev) => ({
      ...prev,
      [chatId]: { ...(prev[chatId] ?? {}), [key]: (prev[chatId]?.[key] ?? 0) + 1 }
    }));
  }, []);

  async function loadMessages(chatId: string) {
    const list = await api<Message[]>(`/chats/${chatId}/messages`);
    setMessages(list);
    const cid = Number(chatId);
    const last = list.filter((x) => !x.is_deleted).at(-1);
    if (last) mergePreview(cid, last);
  }

  useEffect(() => {
    if (!getToken()) {
      window.location.href = "/login";
      return;
    }
    let cancelled = false;
    const init = async () => {
      try {
        const user = await api<User>("/users/me");
        const [chatList, notifList] = await Promise.all([
          api<Chat[]>("/chats"),
          api<NotificationItem[]>("/notifications")
        ]);
        if (cancelled) return;
        setMe(user);
        setChats(chatList);
        setNotifications(notifList);
        if (chatList[0]) setActiveChatId(String(chatList[0].id));
      } catch {
        if (!cancelled) window.location.href = "/login";
      } finally {
        if (!cancelled) setInitialLoad(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeChatId) return;
    setTopicFilter("general");
    setReplyTo(null);
    setEditingId(null);
    setUnreadByChat((prev) => ({ ...prev, [Number(activeChatId)]: 0 }));
    let cancelled = false;
    const fetchMessages = async () => {
      setMessagesLoading(true);
      try {
        const list = await api<Message[]>(`/chats/${activeChatId}/messages`);
        if (cancelled) return;
        setMessages(list);
        const cid = Number(activeChatId);
        const last = list.filter((x) => !x.is_deleted).at(-1);
        if (last) mergePreview(cid, last);
      } finally {
        if (!cancelled) setMessagesLoading(false);
      }
    };
    void fetchMessages();
    return () => {
      cancelled = true;
    };
  }, [activeChatId, mergePreview]);

  useEffect(() => {
    const tid = Number(activeChatId);
    if (!activeChat || activeChat.type !== "SUPERGROUP" || Number.isNaN(tid)) return;
    let cancelled = false;
    api<Topic[]>(`/chats/${tid}/topics`)
      .then((list) => {
        if (!cancelled) setTopicsByChat((prev) => ({ ...prev, [tid]: list }));
      })
      .catch(() => {
        if (!cancelled) setTopicsByChat((prev) => ({ ...prev, [tid]: [] }));
      });
    return () => {
      cancelled = true;
    };
  }, [activeChatId, activeChat]);

  useEffect(() => {
    if (!activeChatId) return;
    if (activeChat?.type === "GROUP" || activeChat?.type === "SUPERGROUP") {
      api<ChatMemberInfo[]>(`/chats/${activeChatId}/members`).then(setGroupInfoMembers).catch(() => setGroupInfoMembers([]));
    } else {
      setGroupInfoMembers([]);
    }
    api<Message | null>(`/chats/${activeChatId}/pinned`)
      .then((msg) => setPinnedByChat((prev) => ({ ...prev, [Number(activeChatId)]: msg })))
      .catch(() => null);
  }, [activeChatId, activeChat?.type]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const socket = createSocket(token);
    socketRef.current = socket;
    socket.on("message:new", (payload: unknown) => {
      const data = payload as { chat_id?: number; topic_id?: number | null };
      if (!data.chat_id) return;
      const idStr = String(data.chat_id);
      const incomingTopic = data.topic_id ?? null;
      const tid: TopicFilter = incomingTopic === null ? "general" : incomingTopic;
      if (idStr === activeChatId) {
        void loadMessages(activeChatId);
        const sameTopic = tid === topicFilter;
        if (!sameTopic) bumpTopicUnread(data.chat_id, tid);
      } else {
        setUnreadByChat((prev) => ({
          ...prev,
          [data.chat_id!]: (prev[data.chat_id!] ?? 0) + 1
        }));
        bumpTopicUnread(data.chat_id, tid);
      }
    });
    socket.on("message:edited", (payload: unknown) => {
      const data = payload as { chat_id?: number };
      if (data.chat_id && String(data.chat_id) === activeChatId) void loadMessages(activeChatId);
    });
    socket.on("message:deleted", (payload: unknown) => {
      const data = payload as { chat_id?: number };
      if (data.chat_id && String(data.chat_id) === activeChatId) void loadMessages(activeChatId);
    });
    socket.on("message:read", (payload: unknown) => {
      const data = payload as { message_id?: number; user_id?: number };
      if (!data.message_id || data.user_id === undefined) return;
      setReadReceipts((prev) => {
        const next = { ...prev };
        const set = new Set(prev[data.message_id!] ?? []);
        set.add(data.user_id!);
        next[data.message_id!] = set;
        return next;
      });
    });
    socket.on("user:typing", (payload: unknown) => {
      const data = payload as { user_id?: number; chat_id?: number; is_typing?: boolean };
      if (!data.user_id || !data.chat_id) return;
      if (String(data.chat_id) !== activeChatId) return;
      if (data.user_id === me?.id) return;
      const typingNow = Boolean(data.is_typing);
      setTypingUsers((prev) => ({ ...prev, [data.user_id!]: typingNow }));
      if (typingNow) {
        window.setTimeout(() => {
          setTypingUsers((prev) => ({ ...prev, [data.user_id!]: false }));
        }, 1200);
      }
    });
    socket.on("notification:new", () => {
      api<NotificationItem[]>("/notifications").then(setNotifications).catch(() => null);
    });
    socket.on("message:pinned", (payload: unknown) => {
      const data = payload as { chat_id?: number };
      if (!data.chat_id) return;
      api<Message | null>(`/chats/${data.chat_id}/pinned`)
        .then((msg) => setPinnedByChat((prev) => ({ ...prev, [data.chat_id!]: msg })))
        .catch(() => null);
    });
    socket.on("message:unpinned", (payload: unknown) => {
      const data = payload as { chat_id?: number };
      if (!data.chat_id) return;
      setPinnedByChat((prev) => ({ ...prev, [data.chat_id!]: null }));
    });
    return () => {
      socket.disconnect();
    };
  }, [activeChatId, bumpTopicUnread, topicFilter, me?.id]);

  useEffect(() => {
    if (!activeChatId || !messages.length || !me) return;
    const lastFromOther = [...messages]
      .reverse()
      .find((m) => m.author_id !== me.id && !m.is_deleted);
    if (lastFromOther)
      void api(`/messages/${lastFromOther.id}/read`, { method: "POST" }).catch(() => null);
  }, [activeChatId, messages, me]);

  async function sendMessage(e?: { preventDefault: () => void }) {
    e?.preventDefault();
    if (!activeChatId) return;
    if (editingId !== null) {
      const text = editDraft.trim();
      if (!text) return;
      await api(`/messages/${editingId}`, { method: "PATCH", body: JSON.stringify({ content: text }) });
      setEditingId(null);
      setEditDraft("");
      void loadMessages(activeChatId);
      return;
    }
    if (!newMessage.trim()) return;
    const body: Record<string, unknown> = { content: newMessage.trim() };
    if (replyTo) body.reply_to_message_id = replyTo.id;
    if (activeChat?.type === "SUPERGROUP" && topicFilter !== "general") body.topic_id = topicFilter;
    await api(`/chats/${activeChatId}/messages`, { method: "POST", body: JSON.stringify(body) });
    setNewMessage("");
    setReplyTo(null);
    socketRef.current?.emit("user:typing", { chat_id: Number(activeChatId), is_typing: false });
    void loadMessages(activeChatId);
  }

  async function onTyping(value: string) {
    setNewMessage(value);
    if (!activeChatId) return;
    socketRef.current?.emit("user:typing", {
      chat_id: Number(activeChatId),
      is_typing: value.length > 0
    });
  }

  async function uploadAttachment(file: File) {
    if (!activeChatId) return;
    const fd = new FormData();
    fd.append("file", file);
    if (activeChat?.type === "SUPERGROUP" && topicFilter !== "general") {
      fd.append("topic_id", String(topicFilter));
    }
    await api(`/chats/${activeChatId}/attachments`, { method: "POST", body: fd });
    void loadMessages(activeChatId);
  }

  async function searchPeople(value: string) {
    setSearch(value);
    if (!value.trim()) return setSearchUsers([]);
    const users = await api<User[]>(`/users?q=${encodeURIComponent(value)}`);
    setSearchUsers(users);
  }

  async function openPrivate(userId: number) {
    const chat = await api<Chat>("/chats/private", { method: "POST", body: JSON.stringify({ user_id: userId }) });
    setChats((prev) => [chat, ...prev.filter((c) => c.id !== chat.id)]);
    setActiveChatId(String(chat.id));
    setSearchUsers([]);
    setSearch("");
  }

  async function createGroup() {
    if (!groupTitle.trim() || groupMembers.length === 0) return;
    const chat = await api<Chat>("/chats/group", {
      method: "POST",
      body: JSON.stringify({
        title: groupTitle.trim(),
        description: groupDescription.trim() || null,
        avatar_url: groupAvatarUrl || null,
        member_ids: groupMembers.map((u) => u.id),
        privacy_type: groupPrivacyType,
        username: groupPrivacyType === "PUBLIC" ? groupUsername.trim() : null
      })
    });
    setChats((prev) => [chat, ...prev]);
    setGroupTitle("");
    setGroupMemberSearch("");
    setGroupMemberCandidates([]);
    setGroupMembers([]);
    setGroupDescription("");
    setGroupAvatarUrl("");
    setGroupPrivacyType("PRIVATE");
    setGroupUsername("");
    setActiveChatId(String(chat.id));
    return chat;
  }

  async function uploadGroupAvatar(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const out = await api<{ avatar_url: string }>("/chats/group/avatar", { method: "POST", body: fd });
    setGroupAvatarUrl(out.avatar_url);
    return out.avatar_url;
  }

  async function searchGroupMembers(value: string) {
    setGroupMemberSearch(value);
    if (!value.trim()) {
      setGroupMemberCandidates([]);
      return;
    }
    const users = await api<User[]>(`/users?q=${encodeURIComponent(value)}`);
    setGroupMemberCandidates(users.filter((u) => u.id !== me?.id));
  }

  function toggleGroupMember(user: User) {
    setGroupMembers((prev) =>
      prev.some((x) => x.id === user.id) ? prev.filter((x) => x.id !== user.id) : [...prev, user]
    );
  }

  function resetGroupDraft() {
    setGroupTitle("");
    setGroupDescription("");
    setGroupAvatarUrl("");
    setGroupPrivacyType("PRIVATE");
    setGroupUsername("");
    setGroupMemberSearch("");
    setGroupMemberCandidates([]);
    setGroupMembers([]);
  }

  async function markNotificationRead(id: number) {
    await api(`/notifications/${id}/read`, { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  async function markAllNotificationsRead() {
    await api("/notifications/read-all", { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  function markChatUnread(chatId: number) {
    setUnreadByChat((prev) => ({ ...prev, [chatId]: Math.max(prev[chatId] ?? 0, 1) }));
  }

  async function deleteMessage(id: number) {
    await api(`/messages/${id}`, { method: "DELETE" });
    void loadMessages(activeChatId);
  }

  async function forwardMessage(messageId: number, targetChatId: number) {
    await api(`/messages/${messageId}/forward`, {
      method: "POST",
      body: JSON.stringify({ chat_id: targetChatId })
    });
  }

  function toggleReaction(messageId: string, emoji: string) {
    const mid = Number(messageId);
    setReactions((prev) => {
      const cur = { ...(prev[mid] ?? {}) };
      cur[emoji] = (cur[emoji] ?? 0) + 1;
      return { ...prev, [mid]: cur };
    });
  }

  function pinLocal(chatId: number, message: Message | null) {
    setPinnedByChat((prev) => ({ ...prev, [chatId]: message }));
  }

  async function pinMessage(messageId: number) {
    await api(`/messages/${messageId}/pin`, { method: "POST" });
    if (activeChatId) {
      const msg = await api<Message | null>(`/chats/${activeChatId}/pinned`);
      setPinnedByChat((prev) => ({ ...prev, [Number(activeChatId)]: msg }));
    }
  }

  async function unpinMessage(chatId: number) {
    await api(`/chats/${chatId}/pinned`, { method: "DELETE" });
    setPinnedByChat((prev) => ({ ...prev, [chatId]: null }));
  }

  async function refreshGroupMembers(chatId: number) {
    const members = await api<ChatMemberInfo[]>(`/chats/${chatId}/members`);
    setGroupInfoMembers(members);
    const chat = chats.find((x) => x.id === chatId);
    if (chat) {
      setChats((prev) => prev.map((x) => (x.id === chatId ? { ...x, member_count: members.length } : x)));
    }
    return members;
  }

  async function setMemberRole(chatId: number, userId: number, role: "ADMIN" | "MEMBER") {
    await api(`/chats/${chatId}/members/${userId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
    await refreshGroupMembers(chatId);
  }

  async function addGroupMember(chatId: number, userId: number) {
    await api(`/chats/${chatId}/members`, { method: "POST", body: JSON.stringify({ user_id: userId }) });
    await refreshGroupMembers(chatId);
  }

  async function removeGroupMember(chatId: number, userId: number) {
    await api(`/chats/${chatId}/members/${userId}`, { method: "DELETE" });
    await refreshGroupMembers(chatId);
  }

  const filteredMessages = useMemo(() => {
    if (!activeChat) return messages;
    if (activeChat.type !== "SUPERGROUP") return messages;
    if (topicFilter === "general") return messages.filter((m) => m.topic_id == null);
    return messages.filter((m) => m.topic_id === topicFilter);
  }, [messages, activeChat, topicFilter]);

  const supergroupTopics = activeChat?.type === "SUPERGROUP" ? topicsByChat[activeChat.id] ?? [] : [];

  const displayTopicRows = useMemo(() => {
    if (!activeChat) return [];
    if (activeChat.type === "SUPERGROUP") {
      const seed = [
        { id: "general" as const, title: "General", topicId: "general" as TopicFilter }
      ];
      const rest = supergroupTopics.map((t) => ({
        id: String(t.id),
        title: t.title,
        topicId: t.id as TopicFilter
      }));
      return [...seed, ...rest];
    }
    if (activeChat.type === "GROUP") {
      return [{ id: "general", title: "General", topicId: "general" as TopicFilter }];
    }
    return [];
  }, [activeChat, supergroupTopics]);

  useEffect(() => {
    const cid = Number(activeChatId);
    if (!activeChatId || Number.isNaN(cid)) return;
    setTopicUnread((prev) => {
      const cur = { ...(prev[cid] ?? {}) };
      const key = topicKey(topicFilter);
      cur[key] = 0;
      return { ...prev, [cid]: cur };
    });
  }, [activeChatId, topicFilter]);

  return {
    me,
    initialLoad,
    chats,
    notifications,
    activeChatId,
    setActiveChatId,
    messages,
    messagesLoading,
    newMessage,
    setNewMessage,
    typingUsers,
    searchUsers,
    search,
    groupTitle,
    setGroupTitle,
    groupDescription,
    setGroupDescription,
    groupAvatarUrl,
    groupPrivacyType,
    setGroupPrivacyType,
    groupUsername,
    setGroupUsername,
    groupMemberSearch,
    groupMemberCandidates,
    groupMembers,
    groupInfoMembers,
    activeChat,
    topicsByChat,
    topicFilter,
    setTopicFilter,
    unreadByChat,
    lastPreviewByChat,
    topicUnread,
    pinnedByChat,
    reactions,
    readReceipts,
    replyTo,
    setReplyTo,
    editingId,
    setEditingId,
    editDraft,
    setEditDraft,
    filteredMessages,
    displayTopicRows,
    supergroupTopics,
    sendMessage,
    onTyping,
    uploadAttachment,
    searchPeople,
    openPrivate,
    createGroup,
    uploadGroupAvatar,
    searchGroupMembers,
    toggleGroupMember,
    resetGroupDraft,
    markNotificationRead,
    markAllNotificationsRead,
    markChatUnread,
    deleteMessage,
    forwardMessage,
    toggleReaction,
    pinLocal,
    pinMessage,
    unpinMessage,
    setMemberRole,
    addGroupMember,
    removeGroupMember,
    refreshGroupMembers,
    loadMessages,
    toAssetUrl
  };
}
