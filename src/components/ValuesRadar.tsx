"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Flame,
  Info,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { calculateGrowthIndex } from "@lib/valueIndex";
import type { UnitValueHistory } from "@lib/types";

interface ValuesRadarProps {
  entries: UnitValueHistory[];
}

export function ValuesRadar({ entries }: ValuesRadarProps) {
  const [selectedId, setSelectedId] = useState<string>(entries[0]?.unitId ?? "");
  const [period, setPeriod] = useState<14 | 30>(30);
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("All");

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((entry) => {
        if (tierFilter !== "All" && entry.tier !== tierFilter) return false;
        if (q) {
          const hay = `${entry.unitName} ${entry.obtainMethod} ${entry.tier}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((entry) => ({
        entry,
        index: calculateGrowthIndex(entry),
      }))
      .sort((a, b) => b.index.currentValue - a.index.currentValue || b.index.totalScore - a.index.totalScore);
  }, [entries, search, tierFilter]);

  const active = useMemo(
    () => enriched.find((item) => item.entry.unitId === selectedId) ?? enriched[0],
    [enriched, selectedId]
  );

  const chartData = useMemo(() => {
    if (!active) return [];
    const sorted = [...active.entry.history].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    if (period === 30) return sorted;
    const latestMs = Date.parse(sorted[sorted.length - 1]?.date ?? "");
    const cutoff = latestMs - 14 * 24 * 60 * 60 * 1000;
    return sorted.filter((s) => Date.parse(s.date) >= cutoff);
  }, [active, period]);

  const scoreColor = (score: number) => {
    if (score >= 78) return "text-emerald-300 border-emerald-500/40 bg-emerald-500/15";
    if (score >= 62) return "text-indigo-200 border-indigo-500/40 bg-indigo-500/15";
    if (score >= 48) return "text-amber-200 border-amber-500/40 bg-amber-500/15";
    return "text-rose-300 border-rose-500/40 bg-rose-500/15";
  };

  return (
    <div className="space-y-6">
      {/* Header + Honest Disclaimer */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/20 p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Трейд-радар и Прогноз потенциала роста
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Ежедневные срезы Value &amp; Demand из{" "}
              <code className="text-emerald-300">data/values_history.json</code> +
              прозрачный индекс роста (0–100) по 4 факторам.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 p-1 self-start">
            {([14, 30] as const).map((days) => (
              <button
                key={days}
                onClick={() => setPeriod(days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  period === days
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {days} дней
              </button>
            ))}
          </div>
        </div>

        {/* Honest Disclaimer Banner */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <strong className="font-semibold">Честный дисклеймер:</strong> Индекс
            потенциала роста (0–100) — это прозрачная скоринговая оценка факторов риска,
            редкости и исторического тренда, а <strong>не гарантия роста цены</strong>.
            Внутриигровой рынок Anime Adventures зависит от внезапных реранов, баффов и
            манипуляций трейдеров.
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Поиск среди ${entries.length} юнитов (Dio, Gohan, Enel, Shiny...)`}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950 pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {["All", "S+", "S", "A+", "A", "B", "C"].map((t) => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    tierFilter === t
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  {t === "All" ? `Все (${entries.length})` : t}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-slate-500">
                Показано: {enriched.length}
              </span>
            </div>
          </div>

          <div className="max-h-[760px] space-y-2.5 overflow-y-auto pr-1">
          {enriched.map(({ entry, index }) => {
            const isSelected = active?.entry.unitId === entry.unitId;
            const positive14 = index.change14dPct >= 0;

            return (
              <button
                key={entry.unitId}
                onClick={() => setSelectedId(entry.unitId)}
                className={`w-full rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                  isSelected
                    ? "border-indigo-500/70 bg-indigo-500/10 shadow-lg shadow-indigo-500/10"
                    : "border-slate-800 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                        {entry.tier}
                      </span>
                      <span className="font-bold text-white text-sm">
                        {entry.unitName}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {entry.obtainMethod}
                    </p>
                  </div>

                  <div
                    className={`rounded-xl border px-2.5 py-1 text-center ${scoreColor(
                      index.totalScore
                    )}`}
                  >
                    <div className="text-base font-extrabold leading-none">
                      {index.totalScore}
                    </div>
                    <div className="text-[9px] uppercase tracking-wider opacity-80">
                      индекс
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div>
                      <span className="text-slate-500">Value: </span>
                      <strong className="text-white">
                        {index.currentValue.toLocaleString("ru-RU")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Demand: </span>
                      <strong className="text-indigo-300">
                        {index.currentDemand}/10
                      </strong>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold ${
                      positive14 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {positive14 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {positive14 ? "+" : ""}
                    {index.change14dPct}% (14д)
                  </span>
                </div>
              </button>
            );
          })}
          </div>
        </div>

        {/* Right Detail & Chart */}
        {active && (
          <div className="lg:col-span-7 space-y-5">
            {/* Summary Metrics */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">
                    {active.entry.unitName}
                  </h2>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-slate-300">
                      {active.entry.isLimited ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <X className="h-3 w-3 text-rose-400" />
                      )}
                      Лимитка
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-slate-300">
                      {active.entry.hasPity ? (
                        <Check className="h-3 w-3 text-amber-400" />
                      ) : (
                        <X className="h-3 w-3 text-emerald-400" />
                      )}
                      {active.entry.hasPity ? "Есть пити" : "Без пити"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-slate-300">
                      {active.entry.isMacroable ? (
                        <AlertCircle className="h-3 w-3 text-rose-400" />
                      ) : (
                        <Check className="h-3 w-3 text-emerald-400" />
                      )}
                      {active.entry.isMacroable
                        ? "Легко макросится (риск размытия)"
                        : "Не макросится"}
                    </span>
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-3.5 py-2 text-right ${scoreColor(
                    active.index.totalScore
                  )}`}
                >
                  <div className="text-2xl font-extrabold leading-none">
                    {active.index.totalScore} / 100
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold">
                    {active.index.label}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase text-slate-400">
                    Текущее Value
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">
                    {active.index.currentValue.toLocaleString("ru-RU")}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase text-slate-400">
                    Demand (1–10)
                  </div>
                  <div className="mt-1 text-lg font-bold text-indigo-300">
                    {active.index.currentDemand} / 10
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase text-slate-400">
                    За 14 дней
                  </div>
                  <div
                    className={`mt-1 text-lg font-bold ${
                      active.index.change14dPct >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {active.index.change14dPct >= 0 ? "+" : ""}
                    {active.index.change14dPct}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase text-slate-400">
                    За 30 дней
                  </div>
                  <div
                    className={`mt-1 text-lg font-bold ${
                      active.index.change30dPct >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {active.index.change30dPct >= 0 ? "+" : ""}
                    {active.index.change30dPct}%
                  </div>
                </div>
              </div>

              {/* Recharts Graph */}
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                    <BarChart3 className="h-4 w-4 text-emerald-400" />
                    Динамика Value и Demand ({period} дней)
                  </span>
                  <span>Зелёный — Value · Фиолетовый — Demand</span>
                </div>
                <div className="h-64 w-full rounded-xl border border-slate-800/80 bg-slate-950/70 p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={chartData}
                      margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="valueFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="date"
                        stroke="#64748b"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(d: string) => d.slice(5)}
                      />
                      <YAxis
                        yAxisId="left"
                        stroke="#10b981"
                        tick={{ fontSize: 11 }}
                        domain={["auto", "auto"]}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        stroke="#818cf8"
                        domain={[0, 10]}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          borderColor: "#334155",
                          borderRadius: "10px",
                          fontSize: "12px",
                        }}
                      />
                      <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="value"
                        name="Value"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        fill="url(#valueFill)"
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="demand"
                        name="Demand (1-10)"
                        stroke="#818cf8"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* 4-Factor Transparent Breakdown */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <TrendingUp className="h-4 w-4 text-indigo-400" />
                Прозрачная разбивка Индекса потенциала роста ({active.index.totalScore}/100)
              </h3>

              {[
                {
                  title: "1. Редкость и способ добычи",
                  score: active.index.rarityScore,
                  note: active.entry.factors.rarityNote,
                  icon: Sparkles,
                  barColor: "bg-violet-500",
                },
                {
                  title: "2. Срок жизни ивента",
                  score: active.index.eventLifecycleScore,
                  note: active.entry.factors.eventLifecycleNote,
                  icon: Info,
                  barColor: "bg-sky-500",
                },
                {
                  title: "3. Синергии с новыми патчами / трейлерами",
                  score: active.index.synergyScore,
                  note: active.entry.factors.synergyNote,
                  icon: Flame,
                  barColor: "bg-amber-500",
                },
                {
                  title: "4. Тренд Value и Demand (история)",
                  score: active.index.trendScore,
                  note: active.index.trendNote,
                  icon: TrendingUp,
                  barColor: "bg-emerald-500",
                },
              ].map((pillar) => {
                const Icon = pillar.icon;
                const pct = Math.round((pillar.score / 25) * 100);
                return (
                  <div
                    key={pillar.title}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                        <Icon className="h-3.5 w-3.5 text-slate-400" />
                        {pillar.title}
                      </span>
                      <span className="font-bold text-white">{pillar.score} / 25</span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full ${pillar.barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-slate-400">{pillar.note}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
