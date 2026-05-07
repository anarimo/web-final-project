export type User = {
  id: number;
  email: string;
  username: string;
  display_name: string;
  bio?: string | null;
  avatar_url?: string | null;
  online_status: "ONLINE" | "OFFLINE" | "TYPING";
  status_text?: string | null;
  last_seen?: string | null;
};

export type Attachment = {
  id: number;
  type: "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "FILE";
  file_name: string;
  file_url: string;
  mime_type: string;
  size: number;
  created_at?: string;
};

export type Message = {
  id: number;
  chat_id: number;
  author_id: number;
  content?: string | null;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  reply_to_message_id?: number | null;
  forwarded_from_message_id?: number | null;
  topic_id?: number | null;
  attachments?: Attachment[];
};

export type Topic = { id: number; title: string };

/** Counterparty in a private chat (from API when loaded with members). */
export type ChatPeer = {
  id: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
  status_text?: string | null;
  online_status: "ONLINE" | "OFFLINE" | "TYPING" | string;
  last_seen?: string | null;
};

export type Chat = {
  id: number;
  type: "PRIVATE" | "GROUP" | "SUPERGROUP";
  title?: string | null;
  description?: string | null;
  avatar_url?: string | null;
  created_at?: string;
  member_count?: number;
  my_role?: "OWNER" | "ADMIN" | "MEMBER" | null;
  privacy_type?: "PRIVATE" | "PUBLIC";
  username?: string | null;
  peer_user?: ChatPeer | null;
};

export type ChatMemberInfo = {
  user_id: number;
  role: "OWNER" | "ADMIN" | "MEMBER";
  joined_at?: string;
  user: Pick<User, "id" | "display_name" | "username" | "email" | "avatar_url">;
};

export type NotificationItem = {
  id: number;
  title: string;
  content: string;
  type: "NEW_MESSAGE" | "GROUP_INVITE" | "MENTION" | "CALL";
  is_read: boolean;
  created_at: string;
};
