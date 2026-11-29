import { AppShell } from "@/components/AppShell";
import { ProfileView } from "@/components/ProfileView";
import { requireUser } from "@/lib/auth/server";
import { vapidPublicKey } from "@/lib/push";

export const metadata = { title: "Meu perfil" };

export default async function Page() {
  const user = await requireUser("/perfil");
  return (
    <AppShell back="/" title="Meu perfil">
      <ProfileView name={user.name} email={user.email} pushKey={vapidPublicKey()} />
    </AppShell>
  );
}
