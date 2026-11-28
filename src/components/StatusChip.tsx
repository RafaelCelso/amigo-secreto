import type { EventStatus } from "@/lib/events";

const MAP: Record<EventStatus, { text: string; cls: string }> = {
  draft: { text: "Aguardando", cls: "bg-slate-200 text-slate-800" },
  picking: { text: "Escolhendo cartas", cls: "bg-accent text-ink" },
  drawn: { text: "Sorteado", cls: "bg-yellow text-ink" },
  revealed: { text: "Revelado", cls: "bg-ok text-white" },
};

export function StatusChip({ status }: { status: EventStatus }) {
  const s = MAP[status];
  return <span className={`chip shrink-0 ${s.cls}`}>{s.text}</span>;
}
