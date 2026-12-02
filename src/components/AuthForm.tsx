"use client";

import { loading } from "@/lib/loading";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { toast } from "@/lib/toast";

function safeRedirect(to: string | null) {
  if (!to || !to.startsWith("/") || to.startsWith("//") || to.startsWith("/\\")) return "/";
  return to;
}

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
  USER_ALREADY_EXISTS: "Já existe uma conta com este e-mail. Tente entrar.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com este e-mail. Tente entrar.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  INVALID_EMAIL: "E-mail inválido.",
};

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const params = useSearchParams();
  const redirectTo = safeRedirect(params.get("redirectTo"));
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    const name = String(fd.get("name") ?? "").trim();
    setBusy(true);
    try {
      const { error } =
        mode === "sign-up"
          ? await authClient.signUp.email({ email, password, name })
          : await authClient.signIn.email({ email, password });
      if (error) {
        toast.error(MESSAGES[error.code ?? ""] ?? error.message ?? "Não foi possível continuar.");
        setBusy(false);
        return;
      }
      router.replace(redirectTo);
      router.refresh();
    } catch (e) {
      // The Neon Auth client throws an HTTP error (with status + Better Auth body) for 4xx responses.
      const err = e as { status?: number; error?: { code?: string; status?: number }; code?: string };
      const code = err.error?.code ?? err.code ?? "";
      const status = err.error?.status ?? err.status;
      if (MESSAGES[code]) toast.error(MESSAGES[code]);
      else if (status === 401) toast.error(MESSAGES.INVALID_EMAIL_OR_PASSWORD);
      else if (status === 429) toast.error("Muitas tentativas. Aguarde um pouco e tente de novo.");
      else if (status && status < 500) toast.error("Confira os dados e tente novamente.");
      else toast.error("Sem conexão. Tente novamente.");
      setBusy(false);
    }
  }

  const other = mode === "sign-in" ? "/auth/sign-up" : "/auth/sign-in";
  const otherHref = redirectTo !== "/" ? `${other}?redirectTo=${encodeURIComponent(redirectTo)}` : other;

  return (
    <form onSubmit={onSubmit} className="panel my-auto flex flex-col gap-4" noValidate>
      <h1 className="game-text text-3xl">{mode === "sign-in" ? "Entrar" : "Criar conta"}</h1>
      {mode === "sign-up" && (
        <label className="field">
          <span className="label">Seu nome</span>
          <input name="name" required autoComplete="name" className="input" placeholder="Ex.: Maria" />
        </label>
      )}
      <label className="field">
        <span className="label">E-mail</span>
        <input name="email" type="email" required autoComplete="email" inputMode="email" className="input" />
      </label>
      <label className="field">
        <span className="label">Senha</span>
        <div className="flex gap-2">
          <input
            name="password"
            type={showPass ? "text" : "password"}
            required
            minLength={8}
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            className="input"
          />
          <button
            type="button"
            onClick={() => setShowPass((s) => !s)}
            className="min-h-12 shrink-0 rounded-xl border-2 border-slate-300 px-3 font-bold text-ink-soft"
            aria-label={showPass ? "Esconder senha" : "Mostrar senha"}
          >
            {showPass ? "🙈" : "👁️"}
          </button>
        </div>
        {mode === "sign-up" && <span className="text-sm text-ink-soft">Mínimo de 8 caracteres.</span>}
      </label>
      {mode === "sign-in" && (
        <Link href="/auth/esqueci-senha" className="-mt-2 self-end text-sm font-bold text-accent-ink underline">
          Esqueci a senha
        </Link>
      )}
      <button type="submit" disabled={busy} className="btn-primary w-full" {...loading(busy)}>
        {busy ? "Aguarde…" : mode === "sign-in" ? "Entrar" : "Criar minha conta"}
      </button>
      <p className="text-center text-ink-soft">
        {mode === "sign-in" ? "Ainda não tem conta?" : "Já tem conta?"}{" "}
        <Link href={otherHref} className="font-bold text-accent-ink underline">
          {mode === "sign-in" ? "Criar conta" : "Entrar"}
        </Link>
      </p>
    </form>
  );
}
