import Link from "next/link";
import type { ReactNode } from "react";
import { InstallBanner } from "./InstallBanner";
import { ProfileLink } from "./ProfileLink";

export function AppShell({
  children,
  back,
  title,
  userName,
  hideHeader = false,
}: {
  children: ReactNode;
  back?: string;
  title?: string;
  userName?: string;
  hideHeader?: boolean;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+80px)] pt-[calc(env(safe-area-inset-top)+12px)]">
      <InstallBanner />
      {!hideHeader && (
        <header className="mb-4 flex min-h-12 items-center gap-2">
          {back && (
            <Link
              href={back}
              className="btn-ghost !min-h-11 !px-3"
              aria-label="Voltar"
            >
              ←
            </Link>
          )}
          {title && (
            <h1 className="min-w-0 flex-1 truncate game-text text-2xl">
              {title}
            </h1>
          )}
          {!title && <span className="flex-1" />}
          {userName !== undefined && <ProfileLink name={userName} compact={!!title} />}
        </header>
      )}
      <main className="flex flex-1 flex-col gap-5">{children}</main>
    </div>
  );
}
