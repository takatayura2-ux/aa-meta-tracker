"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  ShieldAlert,
  ShieldBan,
  Youtube,
} from "lucide-react";
import type { AlertRecord, ProcessedVideo } from "@lib/types";

interface AlertsFeedProps {
  alerts: AlertRecord[];
  videos: ProcessedVideo[];
}

export function AlertsFeed({ alerts, videos }: AlertsFeedProps) {
  const [severityFilter, setSeverityFilter] = useState<string>("all");

  const filteredAlerts =
    severityFilter === "all"
      ? alerts
      : alerts.filter((a) => a.severity === severityFilter);

  const severityMeta = (sev: AlertRecord["severity"]) => {
    switch (sev) {
      case "blocked":
        return {
          label: "Заблокировано Guardrail",
          cls: "border-rose-500/40 bg-rose-500/15 text-rose-200",
          Icon: ShieldBan,
        };
      case "conflict":
        return {
          label: "Расхождение данных",
          cls: "border-orange-500/40 bg-orange-500/15 text-orange-200",
          Icon: ShieldAlert,
        };
      case "warning":
        return {
          label: "Предупреждение",
          cls: "border-amber-500/40 bg-amber-500/15 text-amber-200",
          Icon: AlertTriangle,
        };
      default:
        return {
          label: "Обновление",
          cls: "border-sky-500/40 bg-sky-500/15 text-sky-200",
          Icon: Info,
        };
    }
  };

  const videoStatusMeta = (status: ProcessedVideo["status"]) => {
    switch (status) {
      case "applied":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
      case "blocked":
        return "bg-rose-500/15 text-rose-300 border-rose-500/30";
      case "conflict":
        return "bg-orange-500/15 text-orange-300 border-orange-500/30";
      default:
        return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-rose-950/20 p-5 sm:p-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          Журнал проверок, конфликтов и Guardrails
        </h1>
        <p className="mt-1.5 text-sm text-slate-300">
          Полная прозрачность автообновлений: какие YouTube-видео разобрал «Агент-скептик»,
          что обновилось в <code className="text-indigo-300">units.json</code> и какие
          сомнительные данные заблокировал{" "}
          <code className="text-rose-300">guardrails.py</code>.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { id: "all", label: `Все алерты (${alerts.length})` },
            { id: "blocked", label: "Блокировки Guardrail" },
            { id: "conflict", label: "Расхождения Wiki/Видео" },
            { id: "warning", label: "Предупреждения рынка" },
            { id: "info", label: "Инфо" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setSeverityFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                severityFilter === f.id
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {/* Alerts List */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Алерты и срабатывания защиты (alerts.json)
        </h2>
        <div className="space-y-3">
          {filteredAlerts.map((alert) => {
            const meta = severityMeta(alert.severity);
            const Icon = meta.Icon;

            return (
              <div
                key={alert.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${meta.cls}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {meta.label}
                    </span>
                    {alert.unitName && (
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-200">
                        {alert.unitName}
                      </span>
                    )}
                    {alert.resolved && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Обработано
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(alert.createdAt).toLocaleString("ru-RU")}
                  </span>
                </div>

                <h3 className="text-base font-bold text-white">{alert.title}</h3>
                <p className="text-xs sm:text-sm text-slate-300">{alert.details}</p>

                {alert.reasoning && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                    <strong className="text-indigo-300">Обоснование скептика: </strong>
                    {alert.reasoning}
                  </div>
                )}

                {alert.sourceUrl && (
                  <div>
                    <a
                      href={alert.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:underline"
                    >
                      <Youtube className="h-3.5 w-3.5 text-rose-400" />
                      Открыть источник на YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Processed Videos Table */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Последние разобранные YouTube-видео (processed_videos.json)
        </h2>

        <div className="space-y-3">
          {videos.map((video) => (
            <div
              key={video.videoId}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-white hover:text-indigo-300 transition-colors"
                  >
                    <Youtube className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{video.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                  <div className="mt-1 text-xs text-slate-400">
                    Канал: <strong className="text-slate-300">{video.channel}</strong> ·
                    Разобрано: {new Date(video.processedAt).toLocaleString("ru-RU")}
                  </div>
                </div>

                <span
                  className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold uppercase ${videoStatusMeta(
                    video.status
                  )}`}
                >
                  {video.status}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-300">{video.summary}</p>

              {video.changes.length > 0 && (
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-3 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Изменения в базе:
                  </div>
                  <ul className="space-y-1 font-mono text-xs text-emerald-300">
                    {video.changes.map((ch, idx) => (
                      <li key={idx}>• {ch}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
