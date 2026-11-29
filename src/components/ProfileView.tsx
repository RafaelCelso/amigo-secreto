"use client";

import { loading } from "@/lib/loading";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { renameMyCards } from "@/app/actions";
import { authClient } from "@/lib/auth/client";
import { disablePush } from "@/lib/pushClient";
import { initials } from "./GameCard";
import { NotificationSettings } from "./Notifications";
import { toast } from "@/lib/toast";

const MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: "A senha atual está incorreta.",
  INVALID_EMAIL_OR_PASSWORD: "A senha atual está incorreta.",
  PASSWORD_TOO_SHORT: "A nova senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A nova senha é longa demais.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "Esta conta não usa senha.",
};

/** Turns a Neon Auth failure (returned or thrown) into a friendly message. */
function authError(e: unknown): string {
  const err = e as { status?: number; code?: string; message?: string; error?: { code?: string; status?: number } };
  const code = err?.error?.code ?? err?.code ?? "";
  const status = err?.error?.status ?? err?.status;
  if (MESSAGES[code]) return MESSAGES[code];
  if (status === 401) return "Sua sessão expirou. Entre de novo.";
  if (status === 429) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (status && status < 500) return err?.message || "Confira os dados e tente novamente.";
  return "Sem conexão. Tente novamente.";
}

async function call<T extends { error?: unknown }>(p: Promise<T>): Promise<string | null> {
  try {
    const res = await p;
    return res?.error ? authError(res.error) : null;
  } catch (e) {
    return authError(e);
  }
}

export function ProfileView({ name, email, pushKey }: { name: string; email: string; pushKey: string | null }) {
  return (
    <div className="flex flex-col gap-5">
      <section className="panel flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-full border-[3px] border-[#1b1530] bg-[linear-gradient(160deg,#ffe066,#f5a417)] game-text text-2xl text-white">
          {initials(name || email)}
        </span>
        <span className="min-w-0">
          <span className="block truncate game-text text-2xl">{name || "Sem nome"}</span>
          <span className="block truncate text-ink-soft">{email}</span>
        </span>
      </section>
      <NameForm name={name} />
      <PasswordForm email={email} />
      <NotificationSettings publicKey={pushKey} />
      <Devices />
      <SignOut />
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-3">
      <h2 className="game-text text-2xl">{title}</h2>
      {hint && <p className="-mt-1 text-sm text-ink-soft">{hint}</p>}
      {children}
    </section>
  );
}

function NameForm({ name }: { name: string }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [cards, setCards] = useState(true);
  const [busy, setBusy] = useState(false);
  const trimmed = value.trim();

  return (
    <Section title="Seu nome" hint="É como você aparece para a família no app.">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!trimmed) return toast.error("Informe o seu nome.");
          setBusy(true);
          const err = await call(authClient.updateUser({ name: trimmed }));
          let cardsError: string | null = null;
          if (!err && cards) {
            const r = await renameMyCards(trimmed);
            if (!r.ok) cardsError = r.error;
          }
          setBusy(false);
          if (err) return toast.error(err);
          if (cardsError) toast.error(cardsError);
          else toast.success("Nome atualizado! ✨");
          router.refresh();
        }}
      >
        <label className="field">
          <span className="label">Nome</span>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={60}
            autoComplete="name"
            required
            className="input"
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input type="checkbox" checked={cards} onChange={(e) => setCards(e.target.checked)} className="size-5 accent-[#2fa8ff]" />
          Usar este nome nas minhas cartas dos sorteios
        </label>
        <button type="submit" className="btn-accent w-full" disabled={busy || !trimmed || (trimmed === name && !cards)} {...loading(busy)}>
          {busy ? "Salvando…" : "Salvar nome"}
        </button>
      </form>
    </Section>
  );
}

function PasswordForm({ email }: { email: string }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [others, setOthers] = useState(true);

  return (
    <Section title="Senha" hint="Para trocar, confirme a senha atual.">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          const currentPassword = String(fd.get("current") ?? "");
          const newPassword = String(fd.get("new") ?? "");
          const confirm = String(fd.get("confirm") ?? "");
          if (!currentPassword) return toast.error("Digite a senha atual.");
          if (newPassword.length < 8) return toast.error(MESSAGES.PASSWORD_TOO_SHORT);
          if (newPassword !== confirm) return toast.error("A confirmação não é igual à nova senha.");
          if (newPassword === currentPassword) return toast.error("A nova senha é igual à atual.");
          setBusy(true);
          const err = await call(authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: others }));
          setBusy(false);
          if (err) return toast.error(err);
          form.reset();
          toast.success(others ? "Senha trocada! Os outros aparelhos foram desconectados." : "Senha trocada! 🔒");
        }}
      >
        {/* lets password managers attach the new password to the right account */}
        <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
        <PasswordInput name="current" label="Senha atual" autoComplete="current-password" show={show} />
        <PasswordInput name="new" label="Nova senha (mínimo 8 caracteres)" autoComplete="new-password" show={show} />
        <PasswordInput name="confirm" label="Confirme a nova senha" autoComplete="new-password" show={show} />
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-[#2fa8ff]" />
          Mostrar senhas
        </label>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input type="checkbox" checked={others} onChange={(e) => setOthers(e.target.checked)} className="size-5 accent-[#2fa8ff]" />
          Desconectar os outros aparelhos
        </label>
        <button type="submit" className="btn-accent w-full" disabled={busy} {...loading(busy)}>
          {busy ? "Trocando…" : "Trocar senha"}
        </button>
      </form>
    </Section>
  );
}

function PasswordInput({ name, label, autoComplete, show }: { name: string; label: string; autoComplete: string; show: boolean }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input name={name} type={show ? "text" : "password"} autoComplete={autoComplete} maxLength={128} className="input" />
    </label>
  );
}

function Devices() {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const [version, setVersion] = useState(0); // bump to reload the count

  useEffect(() => {
    let live = true;
    authClient
      .listSessions()
      .then((res) => live && setCount(Array.isArray(res.data) ? res.data.length : null))
      .catch(() => live && setCount(null));
    return () => {
      live = false;
    };
  }, [version]);

  const others = count === null ? null : Math.max(0, count - 1);
  return (
    <Section title="Aparelhos conectados">
      <p className="rounded-xl bg-surface-2 p-3 font-bold">
        {others === null
          ? "Carregando…"
          : others === 0
            ? "📱 Só este aparelho está conectado."
            : `📱 Este aparelho e mais ${others} ${others === 1 ? "outro" : "outros"}.`}
      </p>
      <button
        type="button"
        className="btn-neutral w-full"
        disabled={busy || !others}
        {...loading(busy)}
        onClick={async () => {
          setBusy(true);
          const err = await call(authClient.revokeOtherSessions());
          setBusy(false);
          if (err) toast.error(err);
          else toast.success("Os outros aparelhos foram desconectados.");
          setVersion((v) => v + 1);
        }}
      >
        Sair dos outros aparelhos
      </button>
    </Section>
  );
}

function SignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost w-full !border-danger/60 !text-pink"
      disabled={busy}
      {...loading(busy)}
      onClick={async () => {
        setBusy(true);
        // this device stops getting the account's notifications
        await disablePush().catch(() => {});
        await authClient.signOut().catch(() => {});
        router.replace("/");
        router.refresh();
      }}
    >
      Sair da conta
    </button>
  );
}
