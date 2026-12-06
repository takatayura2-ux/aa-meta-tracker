"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ShieldAlert, Swords, Sparkles } from "lucide-react";

interface NavbarProps {
  unresolvedAlerts: number;
}

export function Navbar({ unresolvedAlerts }: NavbarProps) {
  const pathname = usePathname();

  const navItems = [
    { href: "/", label: "Мета и 6-Акк Калькулятор", icon: Swords },
    { href: "/values", label: "Трейд-радар", icon: BarChart3 },
    {
      href: "/alerts",
      label: "Журнал проверок",
      icon: ShieldAlert,
      badge: unresolvedAlerts,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white group-hover:text-indigo-300 transition-colors">
                AA Meta &amp; Value Tracker
              </span>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                U21.5
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Anime Adventures · Verified Stats &amp; 6-Acc Simulator
            </p>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-all ${
                  active
                    ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40 shadow-sm"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500/20 px-1.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-500/40">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
