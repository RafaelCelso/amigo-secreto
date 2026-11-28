import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AppShell } from "@/components/AppShell";

export const metadata = { title: "Entrar" };

export default function Page() {
  return (
    <AppShell hideHeader>
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
    </AppShell>
  );
}
