import { AppShell } from "@/components/AppShell";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";

export const metadata = { title: "Esqueci a senha" };

export default function Page() {
  return (
    <AppShell hideHeader>
      <ForgotPasswordForm />
    </AppShell>
  );
}
