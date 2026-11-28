import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AppShell } from "@/components/AppShell";

export const metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <AppShell hideHeader>
      <Suspense>
        <AuthForm mode="sign-up" />
      </Suspense>
    </AppShell>
  );
}
