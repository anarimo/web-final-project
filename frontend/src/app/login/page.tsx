"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/language";

export default function LoginPage() {
  const { tr } = useLanguage();
  const router = useRouter();
  const [emailOrUsername, setEmailOrUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api<{ access_token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email_or_username: emailOrUsername, password })
      });
      localStorage.setItem("token", data.access_token);
      router.push("/chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Login failed", "Ошибка входа"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4">
      <form onSubmit={onSubmit} className="w-full rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-semibold">{tr("Sign in", "Войти")}</h1>
        <p className="mt-1 text-sm text-gray-500">{tr("Welcome back to your messenger", "С возвращением в мессенджер")}</p>
        <div className="mt-4 space-y-3">
          <input className="w-full rounded-lg border p-2" placeholder={tr("Email or username", "Почта или username")} value={emailOrUsername} onChange={(e) => setEmailOrUsername(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder={tr("Password", "Пароль")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <button disabled={loading} className="mt-4 w-full rounded-lg bg-indigo-600 p-2 text-white">
          {loading ? tr("Signing in...", "Вход...") : tr("Sign in", "Войти")}
        </button>
        <p className="mt-3 text-sm text-gray-600">
          {tr("No account?", "Нет аккаунта?")} <Link href="/register" className="text-indigo-600">{tr("Register", "Регистрация")}</Link>
        </p>
      </form>
    </main>
  );
}
