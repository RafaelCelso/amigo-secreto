import type { Metadata, Viewport } from "next";
import { Lilita_One, Nunito } from "next/font/google";
import { INSTALL_PROMPT_SCRIPT } from "@/lib/installPrompt";
import { RegisterSW } from "@/components/RegisterSW";
import { SoundControls } from "@/components/SoundControls";
import "./globals.css";
import { Toaster } from "@/components/Toaster";

const display = Lilita_One({ variable: "--font-display", subsets: ["latin"], weight: "400" });
const body = Nunito({ variable: "--font-body", subsets: ["latin"], weight: ["600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: { default: "Amigo Secreto", template: "%s · Amigo Secreto" },
  description: "Sorteio de amigo secreto da família, com cartas e lista de desejos.",
  applicationName: "Amigo Secreto",
  appleWebApp: { capable: true, title: "Amigo Secreto", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#1a4fa0",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable} antialiased`}>
      <head>
        {/* grab the install prompt before React loads; the install banner shows it */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster />
        <RegisterSW />
        <SoundControls />
      </body>
    </html>
  );
}
