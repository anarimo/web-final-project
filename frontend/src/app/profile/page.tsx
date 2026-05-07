"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { api, toAssetUrl } from "@/lib/api";
import { User } from "@/lib/types";

export default function ProfilePage() {
  const [me, setMe] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<User>("/users/me")
      .then((user) => {
        if (!cancelled) {
          setMe(user);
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
    if (!me) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api<User>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: me.display_name,
          username: me.username,
          bio: me.bio,
          status_text: me.status_text
        })
      });
      setMe(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Avatar upload failed");
    } finally {
      setAvatarUploading(false);
      input.value = "";
    }
  }

  if (!me) return <main className="p-6">Loading...</main>;

  return (
    <main className="mx-auto max-w-2xl p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Profile settings</h1>
        <Link href="/chat" className="text-indigo-600">Back to chat</Link>
      </div>
      <form onSubmit={onSubmit} className="rounded-2xl bg-white p-6 shadow">
        <div className="mb-4 flex items-center gap-4">
          {me.avatar_url ? <img src={toAssetUrl(me.avatar_url)} alt="avatar" className="h-16 w-16 rounded-full object-cover" /> : <div className="h-16 w-16 rounded-full bg-gray-200" />}
          <input
            type="file"
            accept="image/*"
            disabled={avatarUploading}
            onChange={onAvatarChange}
          />
        </div>
        <div className="grid gap-3">
          <input className="rounded border p-2" value={me.display_name} onChange={(e) => setMe({ ...me, display_name: e.target.value })} />
          <input className="rounded border p-2" value={me.username} onChange={(e) => setMe({ ...me, username: e.target.value })} />
          <textarea className="rounded border p-2" rows={3} value={me.bio ?? ""} onChange={(e) => setMe({ ...me, bio: e.target.value })} placeholder="Bio" />
          <input className="rounded border p-2" value={me.status_text ?? ""} onChange={(e) => setMe({ ...me, status_text: e.target.value })} placeholder="Custom status text" />
        </div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <button disabled={saving} className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-white">
          {saving ? "Saving..." : "Save profile"}
        </button>
      </form>
    </main>
  );
}
