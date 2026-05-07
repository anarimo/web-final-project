import type { Attachment } from "@/lib/types";

export type VisualAttachmentKind = "image" | "video" | "audio" | "file";

/** Учитывает сохранённые в БД типы FILE/DOCUMENT и mime (старые записи могли сохраниться неверно). */
export function getAttachmentVisualKind(a: Attachment): VisualAttachmentKind {
  const mime = (a.mime_type || "").toLowerCase();
  if (a.type === "IMAGE" || mime.startsWith("image/")) return "image";
  if (a.type === "VIDEO" || mime.startsWith("video/")) return "video";
  if (a.type === "AUDIO" || mime.startsWith("audio/")) return "audio";
  return "file";
}
