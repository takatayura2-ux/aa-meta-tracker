"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Filter,
  Flame,
  Info,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wind,
} from "lucide-react";
import {
  calculatePartySlot,
  DEFAULT_PARTY_BUFFS,
  FULL_PARTY_PRESET_BUFFS,
  getDefaultPartySlotConfig,
  TRAIT_MODIFIERS,
} from "@lib/calculator";
import type {
  DamageType,
  PartyBuffs,
  PartyMode,
  PartySlotConfig,
  PlacementType,
  TraitName,
  UnitRecord,
  UnitRole,
  UpdateVersion,
} from "@lib/types";
import { formatNumber, UnitDetailModal } from "./UnitDetailModal";

interface MetaDashboardProps {
  units: UnitRecord[];
}

const ALL_TRAITS: TraitName[] = [
  "None",
  "Unique",
  "Divine",
  "Golden",
  "Reaper",
  "Celestial",
];

const UPDATE_OPTIONS: Array<"All" | UpdateVersion> = [
  "All",
  "Update 20",
  "Update 20.4",
  "Update 21",
  "Update 21.5",
  "Update 22+",
];

const DAMAGE_TYPE_OPTIONS: Array<"All" | DamageType> = [
  "All",
  "Physical",
  "Magic",
  "True",
];

const PLACEMENT_OPTIONS: Array<"All" | PlacementType> = [
  "All",
  "Ground",
  "Hill",
  "Hybrid",
];

const ROLE_OPTIONS: Array<"All" | UnitRole> = [
  "All",
  "DPS",
  "Support",
  "Boss Killer",
  "Wave Skipper",
];

type SortKey = "realDps15s" | "peakDps60s" | "efficiency";

export function MetaDashboard({ units }: MetaDashboardProps) {
  const [slotConfig, setSlotConfig] = useState<PartySlotConfig>(() =>
    getDefaultPartySlotConfig("party6")
  );
  const [buffs, setBuffs] = useState<PartyBuffs>(FULL_PARTY_PRESET_BUFFS);
  const [buffPanelOpen, setBuffPanelOpen] = useState<boolean>(true);

  // Filters
  const [search, setSearch] = useState("");
  const [updateFilter, setUpdateFilter] = useState<"All" | UpdateVersion>("All");
  const [damageFilter, setDamageFilter] = useState<"All" | DamageType>("All");
  const [placementFilter, setPlacementFilter] = useState<"All" | PlacementType>("All");
  const [roleFilter, setRoleFilter] = useState<"All" | UnitRole>("All");
  const [soaringOnly, setSoaringOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("realDps15s");

  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  const handleModeChange = (mode: PartyMode) => {
    setSlotConfig(getDefaultPartySlotConfig(mode));
    if (mode === "solo") {
      setBuffs(DEFAULT_PARTY_BUFFS);
    } else if (mode === "duo") {
      setBuffs({
        ...DEFAULT_PARTY_BUFFS,
        commander: true,
        elfy: true,
        idol: true,
        chuuniCount: 6,
      });
    } else {
      setBuffs(FULL_PARTY_PRESET_BUFFS);
    }
  };

  const toggleBuff = (key: keyof PartyBuffs) => {
    setBuffs((prev) => ({
      ...prev,
      [key]: typeof prev[key] === "boolean" ? !prev[key] : prev[key],
    }));
  };

  const calculatedRows = useMemo(() => {
    const query = search.trim().toLowerCase();

    return units
      .filter((u) => {
        if (updateFilter !== "All" && u.update !== updateFilter) return false;
        if (damageFilter !== "All" && u.damageType !== damageFilter) return false;
        if (placementFilter !== "All" && u.placementType !== placementFilter)
          return false;
        if (roleFilter !== "All" && !u.roles.includes(roleFilter)) return false;
        if (soaringOnly && !u.hitsSoaring) return false;
        if (query) {
          const hay = `${u.name} ${u.alias} ${u.element} ${u.tags.join(" ")}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .map((unit) => ({
        unit,
        calc: calculatePartySlot(unit, slotConfig, buffs),
      }))
      .sort((a, b) => {
        if (sortBy === "realDps15s") {
          return b.calc.totalRealDps15s - a.calc.totalRealDps15s;
        }
        if (sortBy === "peakDps60s") {
          return b.calc.totalPeakDps60s - a.calc.totalPeakDps60s;
        }
        return b.calc.dpsPer10kYen - a.calc.dpsPer10kYen;
      });
  }, [
    units,
    search,
    updateFilter,
    damageFilter,
    placementFilter,
    roleFilter,
    soaringOnly,
    slotConfig,
    buffs,
    sortBy,
  ]);

  const activeBuffCount = useMemo(() => {
    let count = 0;
    if (buffs.commander) count++;
    if (buffs.elfy) count++;
    if (buffs.griffith) count++;
    if (buffs.idol) count++;
    if (buffs.switchblade) count++;
    if (buffs.chuuniCount > 0) count++;
    if (buffs.zombieCount > 0) count++;
    if (buffs.waterGoddess) count++;
    if (buffs.bloodcry) count++;
    if (buffs.nezuko) count++;
    if (buffs.marco) count++;
    if (buffs.hakari) count++;
    if (buffs.pucci) count++;
    return count;
  }, [buffs]);

  const selectedRow = useMemo(
    () => calculatedRows.find((r) => r.unit.id === selectedUnitId) ?? null,
    [calculatedRows, selectedUnitId]
  );

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-slate-900/90 via-slate-950 to-indigo-950/30 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Мета-таблица и Пати-симулятор (6 аккаунтов)
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
              Строгий детерминированный расчёт DPS с учётом игровых капов, разделением{" "}
              <span className="text-emerald-300 font-medium">Реального DPS (15с / волны)</span>{" "}
              и{" "}
              <span className="text-indigo-300 font-medium">
                Пикового DPS (босс 60с+)
              </span>
              , чтобы долгие DoT не вводили в заблуждение.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/90 p-1 self-start lg:self-auto">
            {(
              [
                { id: "solo", label: "Соло (1 акк)" },
                { id: "duo", label: "Дуо (Башня)" },
                { id: "party6", label: "Фулл-пати (6 акков)" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => handleModeChange(m.id)}
                className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  slotConfig.mode === m.id
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* 1-Slot Account Trait Configurator */}
        <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Основной трейт ({slotConfig.primaryAccounts} акк)
            </label>
            <select
              value={slotConfig.primaryTrait}
              onChange={(e) =>
                setSlotConfig((prev) => ({
                  ...prev,
                  primaryTrait: e.target.value as TraitName,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            >
              {ALL_TRAITS.map((t) => (
                <option key={t} value={t}>
                  {TRAIT_MODIFIERS[t].label} — {TRAIT_MODIFIERS[t].summary.split(",")[0]}
                </option>
              ))}
            </select>
          </div>

          {slotConfig.totalAccounts > 1 && (
            <>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Аккаунтов с {slotConfig.primaryTrait}:{" "}
                  <span className="text-indigo-300">{slotConfig.primaryAccounts}</span> /{" "}
                  {slotConfig.totalAccounts}
                </label>
                <input
                  type="range"
                  min={0}
                  max={slotConfig.totalAccounts}
                  value={slotConfig.primaryAccounts}
                  onChange={(e) =>
                    setSlotConfig((prev) => ({
                      ...prev,
                      primaryAccounts: Number(e.target.value),
                    }))
                  }
                  className="mt-3 w-full accent-indigo-500"
                />
                <div className="mt-0.5 flex justify-between text-[10px] text-slate-500">
                  <span>0</span>
                  <span>
                    {slotConfig.primaryAccounts} {slotConfig.primaryTrait} +{" "}
                    {slotConfig.totalAccounts - slotConfig.primaryAccounts}{" "}
                    {slotConfig.secondaryTrait}
                  </span>
                  <span>{slotConfig.totalAccounts}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Трейт остальных (
                  {slotConfig.totalAccounts - slotConfig.primaryAccounts} акк)
                </label>
                <select
                  value={slotConfig.secondaryTrait}
                  onChange={(e) =>
                    setSlotConfig((prev) => ({
                      ...prev,
                      secondaryTrait: e.target.value as TraitName,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {ALL_TRAITS.map((t) => (
                    <option key={t} value={t}>
                      {TRAIT_MODIFIERS[t].label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="flex flex-col justify-center rounded-lg border border-indigo-500/20 bg-indigo-500/5 px-3 py-2 text-xs text-slate-300">
            <div className="flex items-center gap-1.5 font-semibold text-indigo-300">
              <Users className="h-3.5 w-3.5" />
              <span>Расчёт 1 слота команды</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {slotConfig.mode === "solo"
                ? `1 аккаунт с трейтом ${slotConfig.primaryTrait}.`
                : `Суммарный вклад 1 слота на всех ${slotConfig.totalAccounts} аккаунтах (${slotConfig.primaryAccounts}× ${slotConfig.primaryTrait} + ${slotConfig.totalAccounts - slotConfig.primaryAccounts}× ${slotConfig.secondaryTrait}).`}
            </p>
          </div>
        </div>
      </section>

      {/* Party Buffs & Debuffs Panel */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <button
          onClick={() => setBuffPanelOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3.5 sm:px-5 text-left hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-bold text-white">
              Баффы и дебаффы команды (с учётом игровых капов)
            </span>
            <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-xs font-semibold text-indigo-300">
              Активно: {activeBuffCount}
            </span>
          </div>
          {buffPanelOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {buffPanelOpen && (
          <div className="border-t border-slate-800/80 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setBuffs(DEFAULT_PARTY_BUFFS)}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
              >
                Сбросить все (чистые статы)
              </button>
              <button
                onClick={() => setBuffs(FULL_PARTY_PRESET_BUFFS)}
                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
              >
                Фулл-пати мета (6x Chuuni + 8x Zombie + все баффы)
              </button>
            </div>

            {/* Boolean Buff Toggles */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {(
                [
                  { key: "commander", label: "Commander", sub: "+100% Phys" },
                  { key: "elfy", label: "Elfy", sub: "+100% Magic" },
                  { key: "griffith", label: "Griffith", sub: "+100% All" },
                  { key: "idol", label: "Idol", sub: "+15% DMG / -20% Cost" },
                  { key: "switchblade", label: "Switchblade", sub: "+25% Phys Debuff" },
                  { key: "waterGoddess", label: "Water Goddess", sub: "+50% Aqua" },
                  { key: "bloodcry", label: "Bloodcry", sub: "x5 Bleed" },
                  { key: "nezuko", label: "Nezuko", sub: "100% Bleed -> Burn" },
                  { key: "marco", label: "Marco", sub: "+300% Burn" },
                  { key: "hakari", label: "Hakari", sub: "+50% Crit" },
                  { key: "pucci", label: "Pucci", sub: "-50% SPA окно" },
                ] as const
              ).map((item) => {
                const active = Boolean(buffs[item.key]);
                return (
                  <button
                    key={item.key}
                    onClick={() => toggleBuff(item.key)}
                    className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500/60 bg-indigo-500/15 text-white shadow-sm"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span className="text-xs font-bold">{item.label}</span>
                    <span
                      className={`text-[10px] mt-0.5 ${
                        active ? "text-indigo-200" : "text-slate-500"
                      }`}
                    >
                      {item.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Stacking Cap Sliders */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    Chuuni (Delusion) — +50% Magic / копия
                  </span>
                  <span className="font-bold text-indigo-300">
                    {buffs.chuuniCount} / 6 (+{buffs.chuuniCount * 50}% Magic, кап +300%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  value={buffs.chuuniCount}
                  onChange={(e) =>
                    setBuffs((prev) => ({
                      ...prev,
                      chuuniCount: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-indigo-500"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    Zombie (Risen) — +25% Summons / копия
                  </span>
                  <span className="font-bold text-emerald-300">
                    {buffs.zombieCount} / 8 (+{buffs.zombieCount * 25}% Summons, кап +200%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  value={buffs.zombieCount}
                  onChange={(e) =>
                    setBuffs((prev) => ({
                      ...prev,
                      zombieCount: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-500"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Filter Bar */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск юнита (Elyssia, Enel, Flutter, Megumin, Aqua...)"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={updateFilter}
              onChange={(e) => setUpdateFilter(e.target.value as "All" | UpdateVersion)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {UPDATE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "All" ? "Обнова: Все" : opt}
                </option>
              ))}
            </select>

            <select
              value={damageFilter}
              onChange={(e) => setDamageFilter(e.target.value as "All" | DamageType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {DAMAGE_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "All" ? "Тип: Все" : opt}
                </option>
              ))}
            </select>

            <select
              value={placementFilter}
              onChange={(e) =>
                setPlacementFilter(e.target.value as "All" | PlacementType)
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "All" ? "Постановка: Все" : opt}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "All" | UnitRole)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "All" ? "Роль: Все" : opt}
                </option>
              ))}
            </select>

            <button
              onClick={() => setSoaringOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                soaringOnly
                  ? "border-sky-500/60 bg-sky-500/20 text-sky-200"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
              }`}
            >
              <Wind className="h-3.5 w-3.5" />
              <span>Бьёт Soaring</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Filter className="h-3.5 w-3.5" />
            <span>
              Показано юнитов: <strong className="text-white">{calculatedRows.length}</strong>{" "}
              из {units.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Сортировка:</span>
            {(
              [
                { id: "realDps15s", label: "Реальный DPS (15с)" },
                { id: "peakDps60s", label: "Пик Босс (60с+)" },
                { id: "efficiency", label: "DPS / $10k" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                onClick={() => setSortBy(s.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  sortBy === s.id
                    ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Unit Cards / Meta Table */}
      <section className="space-y-3">
        {calculatedRows.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
            Ни один юнит не подходит под выбранные фильтры. Попробуйте сбросить часть
            условий.
          </div>
        ) : (
          calculatedRows.map(({ unit, calc }, index) => {
            const verificationBadge =
              unit.verification.status === "verified_video" ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Проверено по видео ({unit.verification.videoCount})
                </span>
              ) : unit.verification.status === "conflict" ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                  <ShieldAlert className="h-3 w-3" />
                  Есть расхождение
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <Info className="h-3 w-3" />
                  Только Wiki
                </span>
              );

            const uniqueBadge =
              unit.uniqueVerdict.recommendation === "must_unique" ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/20 px-2 py-0.5 text-[11px] font-bold text-violet-200 ring-1 ring-violet-500/40">
                  <Sparkles className="h-3 w-3" />
                  Must Unique
                </span>
              ) : unit.uniqueVerdict.recommendation === "situational" ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-500/30">
                  Ситуативно
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-500/30">
                  НЕ крутить Unique
                </span>
              );

            const isDotTrap = calc.primaryAccountResult.dotTrapRatio >= 1.8;

            return (
              <div
                key={unit.id}
                onClick={() => setSelectedUnitId(unit.id)}
                className="group cursor-pointer rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 transition-all hover:border-indigo-500/50 hover:bg-slate-900/90 shadow-sm"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  {/* Left: Identity & Badges */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-xs font-bold text-slate-300">
                        #{index + 1}
                      </span>
                      <h3 className="text-base font-bold text-white group-hover:text-indigo-300 transition-colors">
                        {unit.name}
                      </h3>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                        {unit.update}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          unit.damageType === "True"
                            ? "bg-fuchsia-500/20 text-fuchsia-200"
                            : unit.damageType === "Magic"
                              ? "bg-indigo-500/20 text-indigo-200"
                              : "bg-orange-500/20 text-orange-200"
                        }`}
                      >
                        {unit.damageType} · {unit.element}
                      </span>
                      <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-300">
                        {unit.placementType}
                      </span>
                      {unit.hitsSoaring && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[11px] text-sky-300">
                          <Wind className="h-3 w-3" />
                          Soaring
                        </span>
                      )}
                      {unit.fixedSpa && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                          fixedSpa
                        </span>
                      )}
                    </div>

                    {/* Verification + Unique Verdict + Roles */}
                    <div className="flex flex-wrap items-center gap-2">
                      {verificationBadge}
                      {uniqueBadge}
                      {unit.roles.map((r) => (
                        <span
                          key={r}
                          className="rounded-md border border-slate-700/70 bg-slate-950/60 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          {r}
                        </span>
                      ))}
                      {isDotTrap && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Ловушка долгого DoT (x{calc.primaryAccountResult.dotTrapRatio})
                        </span>
                      )}
                    </div>

                    {/* Short caveat & Unique reason */}
                    <p className="text-xs text-slate-400 line-clamp-2">
                      <span className="text-slate-200 font-medium">Unique:</span>{" "}
                      {unit.uniqueVerdict.reason}
                    </p>

                    {/* Clickable proof timestamp preview */}
                    {unit.proofs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {unit.proofs.slice(0, 2).map((p, idx) => (
                          <a
                            key={`${p.videoId}-${idx}`}
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-1 text-[11px] text-indigo-300 ring-1 ring-slate-800 hover:ring-indigo-500/50 hover:text-indigo-200"
                          >
                            <Clock className="h-3 w-3 text-rose-400" />
                            <span>
                              {p.channel} ({p.timestamp})
                            </span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right: Real 15s DPS vs Peak 60s+ Boss DPS */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:w-[410px] shrink-0">
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/80">
                        Реальный (15с)
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold text-emerald-300">
                        {formatNumber(calc.totalRealDps15s)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        волны · {calc.totalPlacements} шт
                      </div>
                    </div>

                    <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-300/80">
                        <Flame className="h-3 w-3" />
                        <span>Босс (60с+)</span>
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold text-indigo-200">
                        {formatNumber(calc.totalPeakDps60s)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        стоячий пик
                      </div>
                    </div>

                    <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        SPA / Бюджет
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-white">
                        {calc.primaryAccountResult.effectiveSpa}s
                      </div>
                      <div className="text-[10px] text-amber-300/90">
                        ${formatNumber(calc.totalUpgradeCost)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      <UnitDetailModal
        unit={selectedRow?.unit ?? null}
        calc={selectedRow?.calc ?? null}
        onClose={() => setSelectedUnitId(null)}
      />
    </div>
  );
}
