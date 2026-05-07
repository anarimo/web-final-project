import "dotenv/config";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import http from "http";
import path from "path";
import fs from "fs";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import multer from "multer";
import { z } from "zod";
import { PrismaClient, AttachmentType, ChatType, MemberRole, NotificationType, UserPresence } from "@prisma/client";
import { Server } from "socket.io";

const prisma = new PrismaClient();
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL ?? "http://localhost:3000",
    credentials: true
  }
});

const uploadsDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

app.use(cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}-${file.originalname}`);
  }
});
const upload = multer({ storage });

type JwtPayload = { userId: string };
type AuthRequest = Request & { user?: { id: string } };

const jwtSecret = process.env.JWT_SECRET ?? "dev-secret";

function signToken(userId: string) {
  return jwt.sign({ userId }, jwtSecret, { expiresIn: "7d" });
}

function auth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  try {
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, jwtSecret) as JwtPayload;
    req.user = { id: decoded.userId };
    next();
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
}

function ioUserRoom(userId: string) {
  return `user:${userId}`;
}

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Unauthorized"));
  try {
    const decoded = jwt.verify(token, jwtSecret) as JwtPayload;
    socket.data.userId = decoded.userId;
    return next();
  } catch {
    return next(new Error("Unauthorized"));
  }
});

io.on("connection", async (socket) => {
  const userId = socket.data.userId as string;
  socket.join(ioUserRoom(userId));
  await prisma.user.update({
    where: { id: userId },
    data: { presence: UserPresence.ONLINE, lastSeenAt: new Date() }
  });
  io.emit("user:online", { userId });

  const memberships = await prisma.chatMember.findMany({ where: { userId } });
  memberships.forEach((m) => socket.join(`chat:${m.chatId}`));

  socket.on("user:typing", ({ chatId, isTyping }: { chatId: string; isTyping: boolean }) => {
    socket.to(`chat:${chatId}`).emit("user:typing", { chatId, userId, isTyping });
  });

  socket.on("message:read", async ({ messageId }: { messageId: string }) => {
    const message = await prisma.message.findUnique({ where: { id: messageId } });
    if (!message) return;
    await prisma.messageRead.upsert({
      where: { messageId_userId: { messageId, userId } },
      create: { messageId, userId },
      update: { readAt: new Date() }
    });
    io.to(`chat:${message.chatId}`).emit("message:read", { messageId, userId });
  });

  socket.on("disconnect", async () => {
    await prisma.user.update({
      where: { id: userId },
      data: { presence: UserPresence.OFFLINE, lastSeenAt: new Date() }
    });
    io.emit("user:offline", { userId });
  });
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/auth/register", async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    username: z.string().min(3).max(30),
    password: z.string().min(6),
    displayName: z.string().min(2).max(50)
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());

  const exists = await prisma.user.findFirst({
    where: { OR: [{ email: body.data.email }, { username: body.data.username }] }
  });
  if (exists) return res.status(409).json({ message: "Email or username already in use" });

  const passwordHash = await bcrypt.hash(body.data.password, 10);
  const user = await prisma.user.create({
    data: { ...body.data, passwordHash }
  });
  const token = signToken(user.id);
  return res.json({ token, user });
});

app.post("/auth/login", async (req, res) => {
  const schema = z.object({
    emailOrUsername: z.string(),
    password: z.string()
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: body.data.emailOrUsername }, { username: body.data.emailOrUsername }]
    }
  });
  if (!user) return res.status(401).json({ message: "Invalid credentials" });
  const ok = await bcrypt.compare(body.data.password, user.passwordHash);
  if (!ok) return res.status(401).json({ message: "Invalid credentials" });
  const token = signToken(user.id);
  return res.json({ token, user });
});

app.get("/users/me", auth, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  return res.json(user);
});

app.get("/users", auth, async (req: AuthRequest, res) => {
  const q = String(req.query.q ?? "");
  const users = await prisma.user.findMany({
    where: {
      id: { not: req.user!.id },
      OR: [
        { username: { contains: q, mode: "insensitive" } },
        { displayName: { contains: q, mode: "insensitive" } }
      ]
    },
    take: 20
  });
  res.json(users);
});

app.patch("/users/me", auth, async (req: AuthRequest, res) => {
  const schema = z.object({
    displayName: z.string().min(2).max(50).optional(),
    username: z.string().min(3).max(30).optional(),
    bio: z.string().max(500).optional(),
    statusText: z.string().max(120).optional()
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  try {
    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: body.data
    });
    return res.json(updated);
  } catch {
    return res.status(409).json({ message: "Username already exists" });
  }
});

app.post("/users/me/avatar", auth, upload.single("avatar"), async (req: AuthRequest, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });
  const avatarUrl = `/uploads/${req.file.filename}`;
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { avatarUrl } });
  return res.json(user);
});

async function ensureMember(userId: string, chatId: string) {
  const member = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId } } });
  return Boolean(member);
}

app.get("/chats", auth, async (req: AuthRequest, res) => {
  const chats = await prisma.chat.findMany({
    where: { members: { some: { userId: req.user!.id } } },
    include: {
      members: { include: { user: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, include: { sender: true, attachments: true } },
      topics: true
    },
    orderBy: { updatedAt: "desc" }
  });
  res.json(chats);
});

app.post("/chats/private", auth, async (req: AuthRequest, res) => {
  const schema = z.object({ userId: z.string() });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  if (body.data.userId === req.user!.id) return res.status(400).json({ message: "Cannot chat with self" });

  const existing = await prisma.chat.findFirst({
    where: {
      type: ChatType.PRIVATE,
      AND: [
        { members: { some: { userId: req.user!.id } } },
        { members: { some: { userId: body.data.userId } } }
      ]
    }
  });
  if (existing) return res.json(existing);

  const chat = await prisma.chat.create({
    data: {
      type: ChatType.PRIVATE,
      members: {
        create: [
          { userId: req.user!.id, role: MemberRole.OWNER },
          { userId: body.data.userId, role: MemberRole.MEMBER }
        ]
      }
    }
  });
  res.json(chat);
});

app.post("/chats/group", auth, async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2),
    description: z.string().optional(),
    memberIds: z.array(z.string()).default([])
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());

  const memberIds = Array.from(new Set([req.user!.id, ...body.data.memberIds]));
  const chat = await prisma.chat.create({
    data: {
      type: ChatType.GROUP,
      title: body.data.title,
      description: body.data.description,
      members: {
        create: memberIds.map((id) => ({
          userId: id,
          role: id === req.user!.id ? MemberRole.OWNER : MemberRole.MEMBER
        }))
      }
    },
    include: { members: true }
  });
  res.json(chat);
});

app.post("/chats/supergroup", auth, async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2),
    description: z.string().optional(),
    topics: z.array(z.string()).default([])
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());

  const chat = await prisma.chat.create({
    data: {
      type: ChatType.SUPERGROUP,
      title: body.data.title,
      description: body.data.description,
      members: { create: [{ userId: req.user!.id, role: MemberRole.OWNER }] },
      topics: {
        create: body.data.topics.map((title) => ({ title }))
      }
    },
    include: { topics: true }
  });
  res.json(chat);
});

app.patch("/chats/:id", auth, async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const member = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: req.user!.id } } });
  if (!member || (member.role !== MemberRole.OWNER && member.role !== MemberRole.ADMIN)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  const schema = z.object({ title: z.string().optional(), description: z.string().optional() });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  const chat = await prisma.chat.update({ where: { id: chatId }, data: body.data });
  res.json(chat);
});

app.delete("/chats/:id", auth, async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const owner = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: req.user!.id } } });
  if (!owner || owner.role !== MemberRole.OWNER) return res.status(403).json({ message: "Forbidden" });
  await prisma.chat.delete({ where: { id: chatId } });
  res.json({ ok: true });
});

app.post("/chats/:id/members", auth, async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const schema = z.object({ userId: z.string() });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());

  const actor = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: req.user!.id } } });
  if (!actor || (actor.role !== MemberRole.OWNER && actor.role !== MemberRole.ADMIN)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  const created = await prisma.chatMember.upsert({
    where: { chatId_userId: { chatId, userId: body.data.userId } },
    create: { chatId, userId: body.data.userId, role: MemberRole.MEMBER },
    update: {}
  });

  await prisma.notification.create({
    data: {
      userId: body.data.userId,
      type: NotificationType.GROUP_INVITE,
      title: "Group invite",
      content: "You were added to a group",
      chatId
    }
  });
  io.to(ioUserRoom(body.data.userId)).emit("notification:new");
  res.json(created);
});

app.delete("/chats/:id/members/:userId", auth, async (req: AuthRequest, res) => {
  const { id: chatId, userId } = req.params;
  const actor = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: req.user!.id } } });
  if (!actor || (actor.role !== MemberRole.OWNER && actor.role !== MemberRole.ADMIN)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  await prisma.chatMember.delete({ where: { chatId_userId: { chatId, userId } } });
  res.json({ ok: true });
});

app.get("/chats/:id/messages", auth, async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const isMember = await ensureMember(req.user!.id, chatId);
  if (!isMember) return res.status(403).json({ message: "Forbidden" });
  const messages = await prisma.message.findMany({
    where: { chatId },
    include: { sender: true, attachments: true, reads: true },
    orderBy: { createdAt: "asc" }
  });
  res.json(messages);
});

app.post("/chats/:id/messages", auth, async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const isMember = await ensureMember(req.user!.id, chatId);
  if (!isMember) return res.status(403).json({ message: "Forbidden" });

  const schema = z.object({
    content: z.string().max(4000).optional(),
    replyToMessageId: z.string().optional(),
    topicId: z.string().optional()
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  if (!body.data.content && !body.data.replyToMessageId) {
    return res.status(400).json({ message: "Message content required" });
  }

  const message = await prisma.message.create({
    data: {
      chatId,
      senderId: req.user!.id,
      content: body.data.content,
      replyToMessageId: body.data.replyToMessageId,
      topicId: body.data.topicId
    },
    include: { sender: true, attachments: true, reads: true }
  });

  const members = await prisma.chatMember.findMany({ where: { chatId } });
  for (const member of members) {
    if (member.userId === req.user!.id) continue;
    await prisma.notification.create({
      data: {
        userId: member.userId,
        type: message.content?.includes("@") ? NotificationType.MENTION : NotificationType.NEW_MESSAGE,
        title: "New message",
        content: message.content ?? "Attachment",
        chatId
      }
    });
    io.to(ioUserRoom(member.userId)).emit("notification:new");
  }

  io.to(`chat:${chatId}`).emit("message:new", message);
  res.json(message);
});

app.patch("/messages/:id", auth, async (req: AuthRequest, res) => {
  const schema = z.object({ content: z.string().min(1).max(4000) });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  const message = await prisma.message.findUnique({ where: { id: req.params.id } });
  if (!message || message.senderId !== req.user!.id) return res.status(404).json({ message: "Not found" });
  const updated = await prisma.message.update({
    where: { id: req.params.id },
    data: { content: body.data.content, editedAt: new Date() }
  });
  io.to(`chat:${message.chatId}`).emit("message:updated", updated);
  res.json(updated);
});

app.delete("/messages/:id", auth, async (req: AuthRequest, res) => {
  const message = await prisma.message.findUnique({ where: { id: req.params.id } });
  if (!message || message.senderId !== req.user!.id) return res.status(404).json({ message: "Not found" });
  const updated = await prisma.message.update({ where: { id: req.params.id }, data: { deletedAt: new Date() } });
  io.to(`chat:${message.chatId}`).emit("message:deleted", { id: message.id });
  res.json(updated);
});

app.post("/chats/:id/attachments", auth, upload.single("file"), async (req: AuthRequest, res) => {
  const chatId = req.params.id;
  const isMember = await ensureMember(req.user!.id, chatId);
  if (!isMember) return res.status(403).json({ message: "Forbidden" });
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });

  const mime = req.file.mimetype;
  const attachmentType = mime.startsWith("image/")
    ? AttachmentType.IMAGE
    : mime.startsWith("video/")
      ? AttachmentType.VIDEO
      : mime.startsWith("audio/")
        ? AttachmentType.AUDIO
        : AttachmentType.DOCUMENT;

  const created = await prisma.message.create({
    data: {
      chatId,
      senderId: req.user!.id,
      content: "",
      attachments: {
        create: {
          type: attachmentType,
          fileName: req.file.originalname,
          fileUrl: `/uploads/${req.file.filename}`,
          mimeType: req.file.mimetype,
          size: req.file.size
        }
      }
    },
    include: { sender: true, attachments: true, reads: true }
  });

  io.to(`chat:${chatId}`).emit("message:new", created);
  res.json(created);
});

app.get("/notifications", auth, async (req: AuthRequest, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: "desc" }
  });
  res.json(notifications);
});

app.patch("/notifications/:id/read", auth, async (req: AuthRequest, res) => {
  const notification = await prisma.notification.update({
    where: { id: req.params.id },
    data: { readAt: new Date() }
  });
  res.json(notification);
});

app.post("/calls/start", auth, async (req: AuthRequest, res) => {
  const schema = z.object({ chatId: z.string(), calleeId: z.string().optional(), mode: z.enum(["voice", "video"]).default("voice") });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  const call = await prisma.callSession.create({
    data: { chatId: body.data.chatId, callerId: req.user!.id, calleeId: body.data.calleeId, state: `calling:${body.data.mode}` }
  });
  if (body.data.calleeId) {
    io.to(ioUserRoom(body.data.calleeId)).emit("call:start", call);
  } else {
    io.to(`chat:${body.data.chatId}`).emit("call:start", call);
  }
  res.json(call);
});

app.post("/calls/:id/accept", auth, async (req: AuthRequest, res) => {
  const call = await prisma.callSession.update({
    where: { id: req.params.id },
    data: { state: "accepted" }
  });
  io.to(`chat:${call.chatId}`).emit("call:accept", call);
  res.json(call);
});

app.post("/calls/:id/end", auth, async (req: AuthRequest, res) => {
  const call = await prisma.callSession.update({
    where: { id: req.params.id },
    data: { state: "ended", endedAt: new Date() }
  });
  io.to(`chat:${call.chatId}`).emit("call:end", call);
  res.json(call);
});

const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Server running on http://localhost:${port}`);
});
