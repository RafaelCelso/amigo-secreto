"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { CheckIcon } from "./CheckIcon";
import { loading } from "@/lib/loading";
import { toast } from "@/lib/toast";

const MESSAGES: Record<string, string> = {
  INVALID_OTP: "Código incorreto. Confira o e-mail e tente de novo.",
  OTP_EXPIRED: "O código expirou. Peça um novo.",
  TOO_MANY_ATTEMPTS: "Muitas tentativas com esse código. Peça um novo.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  INVALID_EMAIL: "E-mail inválido.",
};

/** The Neon Auth client either returns `{ error }` or throws an HTTP error; both become a Portuguese message. */
function messageOf(e: unknown) {
  const err = e as { status?: number; code?: string; message?: string; error?: { code?: string; status?: number } };
  const code = err?.error?.code ?? err?.code ?? "";
  const status = err?.error?.status ?? err?.status;
  if (MESSAGES[code]) return MESSAGES[code];
  if (status === 429) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (status && status < 500) return "Confira os dados e tente novamente.";
  return "Sem conexão. Tente novamente.";
}

/**
 * "Esqueci a senha": the user gets a code by e-mail (Neon Auth Email OTP — works with the default sender,
 * unlike reset links) and sets a new password with it. Afterwards they are signed in right away.
 */
export function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code" | "password">("email");
  const [otp, setOtp] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);

  async function sendCode(to: string) {
    setBusy(true);
    try {
      const { error } = await authClient.forgetPassword.emailOtp({ email: to });
      if (error) throw error;
      setEmail(to);
      setStep("code");
      // same answer whether or not the account exists, so the form never reveals who is registered
      toast.success("Se esse e-mail tiver conta, enviamos um código para ele. 📧");
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy(false);
  }

  async function confirmCode(code: string) {
    setBusy(true);
    try {
      // only checks the code (it stays valid); the reset below uses it for real
      const { data, error } = await authClient.emailOtp.checkVerificationOtp({ email, otp: code, type: "forget-password" });
      if (error) throw error;
      if (!data?.success) throw { code: "INVALID_OTP" };
      setOtp(code);
      setStep("password");
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy(false);
  }

  async function reset(password: string) {
    setBusy(true);
    try {
      const { error } = await authClient.emailOtp.resetPassword({ email, otp, password });
      if (error) throw error;
      const signedIn = await authClient.signIn.email({ email, password }).catch(() => null);
      toast.success("Senha alterada! 🎉");
      if (signedIn && !signedIn.error) {
        router.replace("/");
        router.refresh();
      } else router.replace("/auth/sign-in");
    } catch (e) {
      toast.error(messageOf(e));
      setBusy(false);
    }
  }

  if (step === "email") {
    return (
      <form
        key="email"
        noValidate
        className="panel my-auto flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const to = String(new FormData(e.currentTarget).get("email") ?? "").trim();
          if (!/^\S+@\S+\.\S+$/.test(to)) return toast.error("Digite o e-mail da sua conta.");
          void sendCode(to);
        }}
      >
        <h1 className="game-text text-3xl">Esqueci a senha</h1>
        <p className="-mt-2 text-ink-soft">Digite o e-mail da sua conta. Vamos enviar um código para criar uma senha nova.</p>
        <label className="field">
          <span className="label">E-mail</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            defaultValue={email}
            className="input"
          />
        </label>
        <button type="submit" disabled={busy} className="btn-primary w-full" {...loading(busy)}>
          {busy ? "Enviando…" : "Enviar código"}
        </button>
        <p className="text-center text-ink-soft">
          Lembrou?{" "}
          <Link href="/auth/sign-in" className="font-bold text-accent-ink underline">
            Voltar para entrar
          </Link>
        </p>
      </form>
    );
  }

  if (step === "code") {
    return (
      <form
        key="code"
        noValidate
        className="panel my-auto flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get("otp") ?? "").replace(/\D/g, "");
          if (!code) return toast.error("Digite o código que chegou no e-mail.");
          void confirmCode(code);
        }}
      >
        <h1 className="game-text text-3xl">Confira seu e-mail</h1>
        <p className="-mt-2 text-ink-soft">
          Enviamos um código para <b className="text-ink">{email}</b>. Ele pode levar alguns minutos para chegar; confira
          também a caixa de spam.
        </p>
        <label className="field">
          <span className="label">Código do e-mail</span>
          <input
            name="otp"
            required
            autoFocus
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={10}
            className="input text-center font-display !text-2xl tracking-[0.3em]"
          />
        </label>
        <button type="submit" disabled={busy} className="btn-primary w-full" {...loading(busy)}>
          {busy ? "Conferindo…" : "Confirmar código"}
        </button>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-center text-ink-soft">
          <button type="button" disabled={busy} onClick={() => void sendCode(email)} className="font-bold text-accent-ink underline">
            Reenviar código
          </button>
          <button type="button" disabled={busy} onClick={() => setStep("email")} className="font-bold text-accent-ink underline">
            Trocar e-mail
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      key="password"
      noValidate
      className="panel my-auto flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get("password") ?? "");
        if (password.length < 8) return toast.error(MESSAGES.PASSWORD_TOO_SHORT);
        void reset(password);
      }}
    >
      <h1 className="game-text text-3xl">Nova senha</h1>
      <p className="-mt-2 text-ink-soft">
        Código confirmado! <CheckIcon /> Agora escolha a nova senha da conta <b className="text-ink">{email}</b>.
      </p>
      <label className="field">
        <span className="label">Nova senha</span>
        <div className="flex gap-2">
          <input
            name="password"
            type={showPass ? "text" : "password"}
            required
            autoFocus
            minLength={8}
            autoComplete="new-password"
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
        <span className="text-sm text-ink-soft">Mínimo de 8 caracteres.</span>
      </label>
      <button type="submit" disabled={busy} className="btn-primary w-full" {...loading(busy)}>
        {busy ? "Aguarde…" : "Salvar nova senha"}
      </button>
    </form>
  );
}
