"use client";

import { loading } from "@/lib/loading";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} {...loading(pending)}>
      {pending ? "Aguarde…" : children}
    </button>
  );
}
