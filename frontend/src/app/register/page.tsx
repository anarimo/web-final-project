"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export default function RegisterPage() {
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
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4">
      <form onSubmit={onSubmit} className="w-full rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-semibold">Create account</h1>
        <div className="mt-4 space-y-3">
          <input className="w-full rounded-lg border p-2" placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-lg border p-2" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <button disabled={loading} className="mt-4 w-full rounded-lg bg-indigo-600 p-2 text-white">
          {loading ? "Creating..." : "Register"}
        </button>
        <p className="mt-3 text-sm text-gray-600">
          Already have account? <Link href="/login" className="text-indigo-600">Sign in</Link>
        </p>
      </form>
    </main>
  );
}
