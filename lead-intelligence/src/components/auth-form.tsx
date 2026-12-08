"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "./fetcher";
import { Button, Field, Input, Spinner } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "setup" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      if (mode === "setup") {
        await api("/api/setup", { method: "POST", json: { fullName: f.get("fullName"), email: f.get("email"), password: f.get("password") } });
        toast.success("Administrator account created");
      } else {
        await api("/api/auth/login", { method: "POST", json: { email: f.get("email"), password: f.get("password") } });
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "setup" && <Field label="Full name"><Input name="fullName" required minLength={2} autoComplete="name" /></Field>}
      <Field label="Work email"><Input name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Password" hint={mode === "setup" ? "At least 10 characters." : undefined}>
        <Input name="password" type="password" required minLength={mode === "setup" ? 10 : 1} autoComplete={mode === "setup" ? "new-password" : "current-password"} />
      </Field>
      {error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Spinner />} {mode === "setup" ? "Create administrator" : "Sign in"}
      </Button>
    </form>
  );
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-4">
      <div className="animate-in w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-brand font-bold text-brand-fg">SS</div>
          <div>
            <div className="font-semibold">SmartSpace Lead Engine</div>
            <div className="text-xs text-muted">One team. One number. The whole building.</div>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
