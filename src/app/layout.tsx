import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { getAlerts } from "@lib/data";

export const metadata: Metadata = {
  title: "AA Meta & Value Tracker — Anime Adventures",
  description:
    "Трекер меты, детерминированный DPS-калькулятор на 6 аккаунтов, проверка фактов по YouTube и трейд-радар для Anime Adventures (Roblox).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const alerts = getAlerts();
  const unresolvedCount = alerts.filter((a) => !a.resolved).length;

  return (
    <html lang="ru" className="dark">
      <body className="antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        <Navbar unresolvedAlerts={unresolvedCount} />
        <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-slate-800/80 bg-slate-950/70 py-6 text-center text-xs text-slate-400">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>
              AA Meta &amp; Value Tracker · Математика DPS считается строго в{" "}
              <code className="text-indigo-300">lib/calculator.ts</code> (0% ИИ в формулах)
            </span>
            <span>Хранилище: Git JSON (/data) · Автообновление каждые 12ч</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
