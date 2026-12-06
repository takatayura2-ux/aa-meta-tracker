"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  ShieldAlert,
  Sparkles,
  X,
  Youtube,
} from "lucide-react";
import type { PartySlotCalculation, UnitRecord } from "@lib/types";

interface UnitDetailModalProps {
  unit: UnitRecord | null;
  calc: PartySlotCalculation | null;
  onClose: () => void;
}

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString("ru-RU");
}

export function UnitDetailModal({ unit, calc, onClose }: UnitDetailModalProps) {
  if (!unit || !calc) return null;

  const verdictStyle =
    unit.uniqueVerdict.recommendation === "must_unique"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
      : unit.uniqueVerdict.recommendation === "situational"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : "border-rose-500/40 bg-rose-500/10 text-rose-200";

  const verdictTitle =
    unit.uniqueVerdict.recommendation === "must_unique"
      ? "Must Unique"
      : unit.uniqueVerdict.recommendation === "situational"
        ? "Unique ситуативно"
        : "НЕ крутить Unique";

  const primary = calc.primaryAccountResult;
  const secondary = calc.secondaryAccountResult;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950 p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          aria-label="Закрыть"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="pr-10">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-white">{unit.name}</h2>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
              {unit.update}
            </span>
            <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/30">
              {unit.damageType} · {unit.element}
            </span>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
              {unit.placementType}
            </span>
            {unit.hitsSoaring && (
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300 ring-1 ring-sky-500/30">
                Бьёт Soaring
              </span>
            )}
            {unit.fixedSpa && (
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/30">
                fixedSpa
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-slate-300">{unit.passiveSummary}</p>
        </div>

        {/* Conflict Warning */}
        {unit.verification.status === "conflict" && unit.verification.conflictNote && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
            <div>
              <span className="font-semibold">Обнаружено расхождение Wiki vs Видео: </span>
              {unit.verification.conflictNote}
            </div>
          </div>
        )}

        {/* Unique Recommendation */}
        <div className={`mt-4 rounded-xl border p-3.5 ${verdictStyle}`}>
          <div className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4" />
            <span>Рекомендация по Unique: {verdictTitle}</span>
          </div>
          <p className="mt-1 text-xs opacity-90">{unit.uniqueVerdict.reason}</p>
        </div>

        {/* DPS Breakdown Grid */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Реальный DPS (15с / волны)
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-400">
              {formatNumber(calc.totalRealDps15s)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Слот на {calc.totalAccounts} акк · {calc.totalPlacements} копий
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Пиковый DPS (Босс 60с+)
            </div>
            <div className="mt-1 text-2xl font-bold text-indigo-300">
              {formatNumber(calc.totalPeakDps60s)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {primary.dotTrapRatio >= 1.5
                ? `Внимание: x${primary.dotTrapRatio} от 15с из-за долгого DoT/разгона`
                : "Стабильный урон без затяжного DoT"}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Суммарный апгрейд слота
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-300">
              ${formatNumber(calc.totalUpgradeCost)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {formatNumber(calc.dpsPer10kYen)} DPS / $10k
            </div>
          </div>
        </div>

        {/* Raw vs Effective Stats */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Детали расчёта (математика lib/calculator.ts)
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-slate-400">Сырой DMG:</span>
              <div className="font-semibold text-white">
                {unit.baseDamage.toLocaleString("ru-RU")}
              </div>
            </div>
            <div>
              <span className="text-slate-400">Сырой SPA:</span>
              <div className="font-semibold text-white">
                {unit.baseSpa}s {unit.fixedSpa ? "(fixed)" : ""}
              </div>
            </div>
            <div>
              <span className="text-slate-400">Сырой Range / Cap:</span>
              <div className="font-semibold text-white">
                {unit.baseRange} / {unit.placementLimit}
              </div>
            </div>
            <div>
              <span className="text-slate-400">DoT механика:</span>
              <div className="font-semibold text-white">
                {unit.dot.type === "None"
                  ? "Нет"
                  : `${unit.dot.type} ${Math.round(unit.dot.multiplier * 100)}% / ${unit.dot.durationSec}s`}
              </div>
            </div>
          </div>

          <div className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-300 space-y-1">
            <div>
              <span className="text-indigo-300 font-semibold">
                {calc.primaryAccounts} акк ({primary.trait}):
              </span>{" "}
              {formatNumber(primary.effectiveDamagePerHit)} DMG · {primary.effectiveSpa}s SPA ·
              Cap {primary.effectivePlacement} · Real 15s:{" "}
              <strong className="text-emerald-300">{formatNumber(primary.realDps15s)}</strong> ·
              Peak 60s:{" "}
              <strong className="text-indigo-200">{formatNumber(primary.peakDps60s)}</strong>
            </div>
            {secondary && calc.secondaryAccounts > 0 && (
              <div>
                <span className="text-slate-300 font-semibold">
                  {calc.secondaryAccounts} акк ({secondary.trait}):
                </span>{" "}
                {formatNumber(secondary.effectiveDamagePerHit)} DMG · {secondary.effectiveSpa}s
                SPA · Cap {secondary.effectivePlacement} · Real 15s (каждый):{" "}
                <strong className="text-emerald-300">{formatNumber(secondary.realDps15s)}</strong>
              </div>
            )}
            {primary.appliedBuffSummary.length > 0 && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {primary.appliedBuffSummary.map((b) => (
                  <span
                    key={b}
                    className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] text-indigo-200 ring-1 ring-indigo-500/20"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Hidden Mechanics & Weaknesses */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <Info className="h-3.5 w-3.5" />
              Скрытые механики и плюсы
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
              {unit.hiddenMechanics.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Оговорки и слабости
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
              {unit.weaknesses.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* YouTube Proofs */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Youtube className="h-4 w-4 text-rose-400" />
            Видео-пруфы с таймкодами ({unit.proofs.length})
          </h3>
          {unit.proofs.length === 0 ? (
            <p className="mt-2 text-xs text-amber-300/90">
              Пока только данные из Wiki — ждём подтверждения через YouTube-пайплайн.
            </p>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              {unit.proofs.map((proof, idx) => (
                <div
                  key={`${proof.videoId}-${idx}`}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={proof.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 hover:underline"
                    >
                      <Clock className="h-3.5 w-3.5 text-rose-400" />
                      <span>[{proof.timestamp}]</span>
                      <span>{proof.title}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      conf {Math.round(proof.confidence * 100)}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">{proof.claim}</p>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Канал: {proof.channel} · Условия: {proof.conditions}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
