"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { api, toAssetUrl } from "@/lib/api";
import { User } from "@/lib/types";
import { useLanguage } from "@/lib/language";

export default function ProfilePage() {
  const { language, setLanguage, tr } = useLanguage();
  const [me, setMe] = useState<User | null>(null);
  const [draft, setDraft] = useState<User | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarRemoving, setAvatarRemoving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<User>("/users/me")
      .then((user) => {
        if (!cancelled) {
          setMe(user);
          setDraft(user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          window.location.href = "/login";
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api<User>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: draft.display_name,
          username: draft.username,
          bio: draft.bio,
          status_text: draft.status_text
        })
      });
      setMe(updated);
      setDraft(updated);
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Update failed", "Ошибка обновления"));
    } finally {
      setSaving(false);
    }
  }

  async function onAvatarChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const input = e.target;
    if (!file) return;
    setError("");
    setAvatarUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const user = await api<User>("/users/me/avatar", { method: "POST", body: fd });
      setMe(user);
      setDraft(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Avatar upload failed", "Ошибка загрузки фото"));
    } finally {
      setAvatarUploading(false);
      input.value = "";
    }
  }

  async function onAvatarRemove() {
    if (!me?.avatar_url) return;
    setError("");
    setAvatarRemoving(true);
    try {
      const user = await api<User>("/users/me/avatar", { method: "DELETE" });
      setMe(user);
      setDraft(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Avatar removal failed", "Ошибка удаления фото"));
    } finally {
      setAvatarRemoving(false);
    }
  }

  if (!me) return <main className="p-6">Loading...</main>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#1c2434]/40 p-4 backdrop-blur-sm">
      <div className="max-h-[85vh] w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-[#e6eaf0]">
        <div className="flex items-center justify-between border-b border-[#e6eaf0] px-4 py-3">
          <p className="font-semibold text-[#1c2434]">{isEditing ? tr("Edit profile", "Изменить профиль") : tr("My profile", "Мой профиль")}</p>
          <Link href="/chat" className="rounded-lg px-2 py-1 text-sm text-[#7a8499] transition hover:bg-[#f0f3f8]">
            {tr("Close", "Закрыть")}
          </Link>
        </div>
        <div className="max-h-[calc(85vh-58px)] overflow-y-auto p-4">
          {!isEditing ? (
            <div className="flex flex-col items-center text-center">
              {me.avatar_url ? (
                <img src={toAssetUrl(me.avatar_url)} alt="avatar" className="h-20 w-20 rounded-full object-cover" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gray-200 text-sm text-gray-500">
                  No photo
                </div>
              )}
              <p className="mt-3 text-lg font-semibold text-[#1c2434]">{me.display_name}</p>
              <p className="text-sm text-[#7a8499]">@{me.username}</p>
              <p className="mt-2 text-sm text-[#526072]">{me.bio?.trim() || tr("Bio is empty", "Био не заполнено")}</p>
              <p className="mt-1 text-xs text-[#7a8499]">{me.status_text?.trim() || tr("Status is not set", "Статус не указан")}</p>

              <div className="mt-4 w-full rounded-xl border border-[#e6eaf0] bg-[#f8fafc] px-3 py-2 text-left">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#7a8499]">{tr("Language", "Язык")}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-sm text-[#1c2434]">{language === "en" ? "English" : "Русский"}</p>
                  <button
                    type="button"
                    onClick={() => setLanguage(language === "en" ? "ru" : "en")}
                    className="rounded-lg border border-[#dbe3ef] px-3 py-1.5 text-sm text-[#526072] transition hover:bg-white"
                  >
                    {language === "en" ? "Switch to Russian" : "Switch to English"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="mt-5 rounded-xl bg-[#2b8fe6] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2180d9]"
                onClick={() => {
                  setDraft(me);
                  setError("");
                  setIsEditing(true);
                }}
              >
                {tr("Edit details", "Изменить данные")}
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit}>
              <div className="mb-4 flex items-center gap-4">
                {draft?.avatar_url ? (
                  <img src={toAssetUrl(draft.avatar_url)} alt="avatar" className="h-16 w-16 rounded-full object-cover" />
                ) : (
                  <div className="h-16 w-16 rounded-full bg-gray-200" />
                )}
                <div className="flex flex-col gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    disabled={avatarUploading || avatarRemoving}
                    onChange={onAvatarChange}
                  />
                  {draft?.avatar_url ? (
                    <button
                      type="button"
                      onClick={() => void onAvatarRemove()}
                      disabled={avatarUploading || avatarRemoving}
                      className="w-fit rounded-md border border-red-200 px-2.5 py-1.5 text-sm text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {avatarRemoving ? tr("Removing...", "Удаление...") : tr("Remove photo", "Удалить фото")}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-3">
                <input
                  className="rounded border p-2"
                  value={draft?.display_name ?? ""}
                  onChange={(e) => draft && setDraft({ ...draft, display_name: e.target.value })}
                />
                <input
                  className="rounded border p-2"
                  value={draft?.username ?? ""}
                  onChange={(e) => draft && setDraft({ ...draft, username: e.target.value })}
                />
                <textarea
                  className="rounded border p-2"
                  rows={3}
                  value={draft?.bio ?? ""}
                  onChange={(e) => draft && setDraft({ ...draft, bio: e.target.value })}
                  placeholder="Bio"
                />
                <input
                  className="rounded border p-2"
                  value={draft?.status_text ?? ""}
                  onChange={(e) => draft && setDraft({ ...draft, status_text: e.target.value })}
                  placeholder="Custom status text"
                />
              </div>
              {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
              <div className="mt-4 flex items-center gap-2">
                <button disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-white">
                  {saving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-[#dbe3ef] px-4 py-2 text-[#526072]"
                  onClick={() => {
                    setDraft(me);
                    setError("");
                    setIsEditing(false);
                  }}
                >
                  {tr("Cancel", "Отмена")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
