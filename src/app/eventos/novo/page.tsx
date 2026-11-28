import { createEvent } from "@/app/actions";
import { AppShell } from "@/components/AppShell";
import { DateField } from "@/components/DateField";
import { DrawModeFields } from "@/components/DrawModeFields";
import { RevealFields } from "@/components/RevealFields";
import { SubmitButton } from "@/components/SubmitButton";
import { requireUser } from "@/lib/auth/server";

export const metadata = { title: "Novo sorteio" };

export default async function NewEventPage() {
  const user = await requireUser("/eventos/novo");
  const year = new Date().getFullYear();
  return (
    <AppShell back="/" title="Novo sorteio" userName={user.name}>
      <form action={createEvent} className="panel flex flex-col gap-5">
        <label className="field">
          <span className="label">Nome do evento</span>
          <input name="name" required maxLength={80} className="input" defaultValue={`Natal da Família ${year}`} />
        </label>
        <label className="field">
          <span className="label">Valor sugerido (opcional)</span>
          <input name="suggestedValue" maxLength={40} className="input" placeholder="Ex.: até R$ 100" />
        </label>
        <DateField name="exchangeDate" label="Data da troca (opcional)" />
        <DrawModeFields />
        <RevealFields />
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4">
          <label className="flex items-center gap-3 font-bold">
            <input type="checkbox" name="joinMyself" defaultChecked className="size-6 accent-[#1286a0]" />
            Eu também vou participar
          </label>
          <label className="field">
            <span className="label">Meu nome no sorteio</span>
            <input name="myName" maxLength={60} className="input" defaultValue={user.name} />
          </label>
        </div>
        <SubmitButton className="btn-primary w-full !min-h-14 !text-xl">Criar sorteio →</SubmitButton>
      </form>
    </AppShell>
  );
}
