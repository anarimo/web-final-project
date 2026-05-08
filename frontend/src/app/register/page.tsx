"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/language";

export default function RegisterPage() {
  const { tr } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api<{ access_token: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, username, display_name: displayName, password })
      });
      localStorage.setItem("token", data.access_token);
      router.push("/chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Registration failed", "Ошибка регистрации"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4">
      <form onSubmit={onSubmit} className="w-full rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-semibold">{tr("Create account", "Создать аккаунт")}</h1>
        <div className="mt-4 space-y-3">
          <input className="w-full rounded-lg border p-2" placeholder={tr("Display name", "Отображаемое имя")} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder={tr("Username", "Username")} value={username} onChange={(e) => setUsername(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder={tr("Email", "Почта")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder={tr("Password", "Пароль")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <button disabled={loading} className="mt-4 w-full rounded-lg bg-indigo-600 p-2 text-white">
          {loading ? tr("Creating...", "Создание...") : tr("Register", "Регистрация")}
        </button>
        <p className="mt-3 text-sm text-gray-600">
          {tr("Already have account?", "Уже есть аккаунт?")} <Link href="/login" className="text-indigo-600">{tr("Sign in", "Войти")}</Link>
        </p>
      </form>
    </main>
  );
}
