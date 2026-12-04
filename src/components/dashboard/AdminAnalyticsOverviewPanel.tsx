"use client";

import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  formatIdr,
  parseIdrFromLabel,
} from "@/context/RuangSosmedStore";
import { isProSubscriptionActive } from "@/lib/subscription-utils";
import type { ExplorerContentItem } from "@/lib/phase2-data";

export type AnalyticsRangeKey = "24h" | "7d" | "30d" | "90d";

export interface AdminAnalyticsOverviewPanelProps {
  profiles: {
    id: string;
    role: string | null;
    subscription_tier: string | null;
    pro_started_at?: string | null;
    pro_expires_at?: string | null;
    created_at?: string | null;
  }[];
  proRequests: {
    id: string;
    price_label: string | null;
    status: string | null;
    created_at: string | null;
  }[];
  activeCatalogItems: ExplorerContentItem[];
  totalMembersCount: number;
  proMembersCount: number;
  estimatedRevenueIdr: number;
  onShowToast?: (message: string) => void;
}

interface RangeDefinition {
  key: AnalyticsRangeKey;
  label: string;
  durationMs: number;
  activeLabel: string;
  comparedLabel: string;
}

const RANGE_OPTIONS: RangeDefinition[] = [
  {
    key: "24h",
    label: "24h",
    durationMs: 24 * 60 * 60 * 1000,
    activeLabel: "24 jam terakhir",
    comparedLabel: "Dibandingkan 24 jam sebelumnya",
  },
  {
    key: "7d",
    label: "7d",
    durationMs: 7 * 24 * 60 * 60 * 1000,
    activeLabel: "7 hari terakhir",
    comparedLabel: "Dibandingkan 7 hari sebelumnya",
  },
  {
    key: "30d",
    label: "30d",
    durationMs: 30 * 24 * 60 * 60 * 1000,
    activeLabel: "30 hari terakhir",
    comparedLabel: "Dibandingkan 30 hari sebelumnya",
  },
  {
    key: "90d",
    label: "90d",
    durationMs: 90 * 24 * 60 * 60 * 1000,
    activeLabel: "90 hari terakhir",
    comparedLabel: "Dibandingkan 90 hari sebelumnya",
  },
];

const BUCKET_COUNT = 12;

function parseTimestampMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) return parsed;
  return null;
}

function formatRupiahValue(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  if (safe === 0) return "Rp 0";
  return formatIdr(safe);
}

function formatBucketLabel(ms: number, rangeKey: AnalyticsRangeKey): string {
  const d = new Date(ms);
  if (rangeKey === "24h") {
    return d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

function computeSignedChange(
  current: number,
  previous: number
): { text: string; isPositive: boolean } {
  if (previous <= 0 && current <= 0) {
    return { text: "+0.0%", isPositive: true };
  }
  if (previous <= 0 && current > 0) {
    return { text: `+100.0%`, isPositive: true };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  const sign = rounded >= 0 ? "+" : "";
  return {
    text: `${sign}${rounded.toFixed(1)}%`,
    isPositive: rounded >= 0,
  };
}

function normalizeBarHeights(values: number[]): number[] {
  const maxVal = Math.max(...values, 0);
  if (maxVal <= 0) {
    return values.map(() => 14);
  }
  return values.map((v) =>
    v <= 0 ? 12 : Math.max(18, Math.round((v / maxVal) * 100))
  );
}

export function AdminAnalyticsOverviewPanel({
  profiles,
  proRequests,
  activeCatalogItems,
  totalMembersCount,
  proMembersCount,
  estimatedRevenueIdr,
  onShowToast,
}: AdminAnalyticsOverviewPanelProps) {
  const [activeRange, setActiveRange] = useState<AnalyticsRangeKey>("7d");
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);

  const rangeDef =
    RANGE_OPTIONS.find((opt) => opt.key === activeRange) || RANGE_OPTIONS[1];

  const analytics = useMemo(() => {
    const nowMs = Date.now();
    const startMs = nowMs - rangeDef.durationMs;
    const prevStartMs = startMs - rangeDef.durationMs;
    const stepMs = rangeDef.durationMs / BUCKET_COUNT;

    const bucketLabels: string[] = [];
    for (let i = 0; i < BUCKET_COUNT; i++) {
      bucketLabels.push(
        formatBucketLabel(startMs + stepMs * (i + 0.5), rangeDef.key)
      );
    }

    const resolveBucketIndex = (ts: number): number | null => {
      if (ts < startMs || ts > nowMs) return null;
      const idx = Math.floor((ts - startMs) / stepMs);
      return Math.min(BUCKET_COUNT - 1, Math.max(0, idx));
    };

    const nonAdminProfiles = (profiles || []).filter((p) => {
      const role = String(p.role || "").toLowerCase();
      return role !== "admin" && role !== "mentor";
    });

    const newMembersBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    let prevNewMembers = 0;

    nonAdminProfiles.forEach((p) => {
      const ts = parseTimestampMs(p.created_at);
      if (ts === null) return;
      const idx = resolveBucketIndex(ts);
      if (idx !== null) {
        newMembersBuckets[idx] += 1;
      } else if (ts >= prevStartMs && ts < startMs) {
        prevNewMembers += 1;
      }
    });

    const approvedReqs = (proRequests || []).filter(
      (r) => String(r.status || "").toLowerCase() === "approved"
    );

    const proBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    const revenueBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    let prevProConversions = 0;
    let prevRevenue = 0;

    // Track PRO activations from approved upgrade requests first
    approvedReqs.forEach((req) => {
      const ts = parseTimestampMs(req.created_at);
      const amount = parseIdrFromLabel(req.price_label || "");
      if (ts === null) return;
      const idx = resolveBucketIndex(ts);
      if (idx !== null) {
        proBuckets[idx] += 1;
        revenueBuckets[idx] += amount;
      } else if (ts >= prevStartMs && ts < startMs) {
        prevProConversions += 1;
        prevRevenue += amount;
      }
    });

    // Also include PRO profiles activated directly (without approved request rows)
    const proProfiles = nonAdminProfiles.filter((p) =>
      isProSubscriptionActive(p.subscription_tier, p.pro_expires_at)
    );
    if (approvedReqs.length === 0) {
      proProfiles.forEach((p) => {
        const ts = parseTimestampMs(p.pro_started_at || p.created_at);
        if (ts === null) return;
        const idx = resolveBucketIndex(ts);
        if (idx !== null) {
          proBuckets[idx] += 1;
        } else if (ts >= prevStartMs && ts < startMs) {
          prevProConversions += 1;
        }
      });
    }

    // Course activity buckets from activeCatalogItems editedDate
    const courseActivityBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    let prevCourseActivity = 0;
    activeCatalogItems.forEach((item) => {
      const ts = parseTimestampMs(item.editedDate);
      if (ts === null) return;
      const idx = resolveBucketIndex(ts);
      if (idx !== null) {
        courseActivityBuckets[idx] += 1;
      } else if (ts >= prevStartMs && ts < startMs) {
        prevCourseActivity += 1;
      }
    });

    const hasCourseBucketData = courseActivityBuckets.some((v) => v > 0);
    const courseMiniBarsInput = hasCourseBucketData
      ? courseActivityBuckets
      : Array.from({ length: BUCKET_COUNT }, (_, idx) =>
          activeCatalogItems.length > 0
            ? Math.max(1, Math.round(((idx + 3) / (BUCKET_COUNT + 2)) * activeCatalogItems.length))
            : 0
        );

    const newMembersInRange = newMembersBuckets.reduce((a, b) => a + b, 0);
    const proInRange = proBuckets.reduce((a, b) => a + b, 0);
    const revenueInRange = revenueBuckets.reduce((a, b) => a + b, 0);
    const coursesInRange = courseActivityBuckets.reduce((a, b) => a + b, 0);

    const cards = [
      {
        id: "new-members",
        label: "Member Baru",
        figure: newMembersInRange.toLocaleString("id-ID"),
        subContext: `Total member: ${totalMembersCount.toLocaleString("id-ID")}`,
        change: computeSignedChange(newMembersInRange, prevNewMembers),
        bars: normalizeBarHeights(newMembersBuckets),
        rawBuckets: newMembersBuckets,
        barColor: "#4F39F6",
      },
      {
        id: "pro-members",
        label: "Member PRO",
        figure: proMembersCount.toLocaleString("id-ID"),
        subContext: `+${proInRange} aktivasi pada ${rangeDef.activeLabel}`,
        change: computeSignedChange(proInRange, prevProConversions),
        bars: normalizeBarHeights(proBuckets),
        rawBuckets: proBuckets,
        barColor: "#10B981",
      },
      {
        id: "revenue-est",
        label: "Revenue Est",
        figure: formatRupiahValue(
          revenueInRange > 0 ? revenueInRange : estimatedRevenueIdr
        ),
        subContext:
          revenueInRange > 0
            ? `Total akumulasi: ${formatRupiahValue(estimatedRevenueIdr)}`
            : `Akumulasi total: ${formatRupiahValue(estimatedRevenueIdr)}`,
        change: computeSignedChange(revenueInRange, prevRevenue),
        bars: normalizeBarHeights(revenueBuckets),
        rawBuckets: revenueBuckets,
        barColor: "#F59E0B",
      },
      {
        id: "total-course",
        label: "Total Course",
        figure: activeCatalogItems.length.toLocaleString("id-ID"),
        subContext: `${coursesInRange} update pada ${rangeDef.activeLabel}`,
        change: computeSignedChange(coursesInRange, prevCourseActivity),
        bars: normalizeBarHeights(courseMiniBarsInput),
        rawBuckets: courseActivityBuckets,
        barColor: "#0EA5E9",
      },
    ];

    return {
      bucketLabels,
      newMembersBuckets,
      proBuckets,
      revenueBuckets,
      courseActivityBuckets,
      cards,
    };
  }, [
    profiles,
    proRequests,
    activeCatalogItems,
    totalMembersCount,
    proMembersCount,
    estimatedRevenueIdr,
    rangeDef,
  ]);

  // SVG Area Chart Geometry
  const svgChart = useMemo(() => {
    const width = 720;
    const height = 210;
    const padLeft = 36;
    const padRight = 16;
    const padTop = 18;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxSeries = Math.max(
      1,
      ...analytics.newMembersBuckets,
      ...analytics.proBuckets
    );
    const yTicks = [0, Math.ceil(maxSeries / 2), maxSeries];

    const toPoints = (series: number[]) =>
      series.map((val, idx) => {
        const x =
          padLeft +
          (BUCKET_COUNT > 1 ? (idx / (BUCKET_COUNT - 1)) * plotW : plotW / 2);
        const y = padTop + plotH - (val / maxSeries) * plotH;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val };
      });

    const ptsMembers = toPoints(analytics.newMembersBuckets);
    const ptsPro = toPoints(analytics.proBuckets);

    const toPolyline = (pts: { x: number; y: number }[]) =>
      pts.map((p) => `${p.x},${p.y}`).join(" ");

    const toAreaPolygon = (pts: { x: number; y: number }[]) => {
      if (pts.length === 0) return "";
      const baseY = padTop + plotH;
      return `${pts[0].x},${baseY} ${toPolyline(pts)} ${pts[pts.length - 1].x},${baseY}`;
    };

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      maxSeries,
      yTicks,
      ptsMembers,
      ptsPro,
      polyMembers: toPolyline(ptsMembers),
      polyPro: toPolyline(ptsPro),
      areaMembers: toAreaPolygon(ptsMembers),
      areaPro: toAreaPolygon(ptsPro),
    };
  }, [analytics.newMembersBuckets, analytics.proBuckets]);

  const handleExportCsv = () => {
    const lines: string[] = [
      `Analytics Overview (${rangeDef.activeLabel}) - ${rangeDef.comparedLabel}`,
      "",
      "Metrik,Nilai,Perubahan",
      ...analytics.cards.map(
        (c) => `"${c.label}","${c.figure}","${c.change.text}"`
      ),
      "",
      "Periode Bucket,Member Baru,Member PRO,Revenue Est (IDR),Aktivitas Course",
      ...analytics.bucketLabels.map(
        (lbl, idx) =>
          `"${lbl}",${analytics.newMembersBuckets[idx]},${analytics.proBuckets[idx]},${analytics.revenueBuckets[idx]},${analytics.courseActivityBuckets[idx]}`
      ),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ruang-sosmed-analytics-${activeRange}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    onShowToast?.(
      `Laporan Analytics (${rangeDef.activeLabel}) berhasil diexport ke CSV.`
    );
  };

  const activeIdx = hoveredBucketIdx;

  return (
    <section
      aria-label="Analytics Overview"
      className="space-y-4 rounded-2xl border border-[#EAECEF] bg-[#FFFFFF] p-4 sm:p-5 shadow-[0_2px_10px_rgba(16,15,17,0.03)]"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#121215]">
            Analytics Overview
          </h2>
          <p className="text-xs text-[#64748B]">
            {rangeDef.activeLabel} • {rangeDef.comparedLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range Chip Group */}
          <div
            role="group"
            aria-label="Pilih rentang waktu"
            className="inline-flex items-center rounded-lg border border-[#EAECEF] bg-[#F8F9FB] p-0.5"
          >
            {RANGE_OPTIONS.map((opt) => {
              const isActive = opt.key === activeRange;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setActiveRange(opt.key);
                    setHoveredBucketIdx(null);
                  }}
                  aria-pressed={isActive}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#121215] text-white shadow-2xs"
                      : "text-[#5E5E5E] hover:text-[#121215]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Bordered Export Button */}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F8F9FB] px-3 py-1.5 text-xs font-bold text-[#121215] transition-colors cursor-pointer"
          >
            <Download size={13} className="text-[#5E5E5E]" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Four-Card Metric Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {analytics.cards.map((card) => (
          <div
            key={card.id}
            className="rounded-xl border border-[#EAECEF] bg-[#FFFFFF] p-4 flex flex-col justify-between gap-3 transition-colors hover:border-[#CBD5E1]"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-[#64748B]">
                {card.label}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                  card.change.isPositive
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {card.change.text}
              </span>
            </div>

            <div>
              <p className="text-xl sm:text-2xl font-black tracking-tight text-[#121215] tabular-nums truncate">
                {card.figure}
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
                {card.subContext}
              </p>
            </div>

            {/* 12-Bar Mini Chart with Flex Items */}
            <div
              aria-label={`Mini chart ${card.label}`}
              className="flex h-10 items-end gap-1 pt-1"
            >
              {card.bars.map((pct, barIdx) => (
                <div
                  key={`${card.id}-bar-${barIdx}`}
                  title={`${analytics.bucketLabels[barIdx]}: ${
                    card.id === "revenue-est"
                      ? formatRupiahValue(card.rawBuckets[barIdx] || 0)
                      : card.rawBuckets[barIdx] || 0
                  }`}
                  className="flex-1 rounded-t-sm transition-all duration-300 opacity-85 hover:opacity-100"
                  style={{
                    height: `${pct}%`,
                    backgroundColor:
                      (card.rawBuckets[barIdx] || 0) > 0 ||
                      card.id === "total-course"
                        ? card.barColor
                        : "#E2E8F0",
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Wider Area Chart Card */}
      <div className="rounded-xl border border-[#EAECEF] bg-[#FAFAFA]/60 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#121215]">
              Tren Pertumbuhan Member &amp; Konversi PRO
            </h3>
            <p className="text-[11px] text-[#64748B]">
              {activeIdx !== null
                ? `${analytics.bucketLabels[activeIdx]} — Member Baru: ${
                    analytics.newMembersBuckets[activeIdx]
                  } • Member PRO: ${
                    analytics.proBuckets[activeIdx]
                  } • Revenue: ${formatRupiahValue(
                    analytics.revenueBuckets[activeIdx]
                  )}`
                : `Distribusi 12 interval (${rangeDef.activeLabel})`}
            </p>
          </div>

          {/* Legend of Two Dotted Series Labels */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4F39F6]" />
              <span>Member Baru</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
              <span>Member PRO</span>
            </span>
          </div>
        </div>

        {/* SVG Polyline Area Chart over Faint Grid */}
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
            className="w-full h-44 sm:h-52 overflow-visible"
            role="img"
            aria-label="Grafik tren Member Baru dan Member PRO"
          >
            <defs>
              <linearGradient
                id="rsAnalyticsGradMembers"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#4F39F6" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#4F39F6" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient
                id="rsAnalyticsGradPro"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Faint Grid & Y-Axis Labels */}
            {svgChart.yTicks.map((tick, idx) => {
              const y =
                svgChart.padTop +
                svgChart.plotH -
                (tick / svgChart.maxSeries) * svgChart.plotH;
              return (
                <g key={`y-grid-${idx}`}>
                  <line
                    x1={svgChart.padLeft}
                    y1={y}
                    x2={svgChart.width - svgChart.padRight}
                    y2={y}
                    stroke="#EAECEF"
                    strokeDasharray={idx === 0 ? undefined : "3 3"}
                    strokeWidth="1"
                  />
                  <text
                    x={svgChart.padLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="#94A3B8"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Vertical Faint Grid Lines */}
            {svgChart.ptsMembers.map((pt, idx) => (
              <line
                key={`v-grid-${idx}`}
                x1={pt.x}
                y1={svgChart.padTop}
                x2={pt.x}
                y2={svgChart.padTop + svgChart.plotH}
                stroke={activeIdx === idx ? "#CBD5E1" : "#F1F5F9"}
                strokeWidth="1"
              />
            ))}

            {/* Area Fills */}
            <polygon
              points={svgChart.areaMembers}
              fill="url(#rsAnalyticsGradMembers)"
            />
            <polygon
              points={svgChart.areaPro}
              fill="url(#rsAnalyticsGradPro)"
            />

            {/* Polylines */}
            <polyline
              fill="none"
              stroke="#4F39F6"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={svgChart.polyMembers}
            />
            <polyline
              fill="none"
              stroke="#10B981"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={svgChart.polyPro}
            />

            {/* Interactive Points & Hover Targets */}
            {svgChart.ptsMembers.map((pt, idx) => {
              const proPt = svgChart.ptsPro[idx];
              const isHovered = activeIdx === idx;
              return (
                <g
                  key={`pt-${idx}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredBucketIdx(idx)}
                  onMouseLeave={() => setHoveredBucketIdx(null)}
                >
                  <rect
                    x={pt.x - svgChart.plotW / (BUCKET_COUNT * 2)}
                    y={svgChart.padTop}
                    width={svgChart.plotW / BUCKET_COUNT}
                    height={svgChart.plotH + 16}
                    fill="transparent"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 4.5 : 2.5}
                    fill="#4F39F6"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  {proPt && (
                    <circle
                      cx={proPt.x}
                      cy={proPt.y}
                      r={isHovered ? 4.5 : 2.5}
                      fill="#10B981"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  )}
                  {(idx === 0 ||
                    idx === 3 ||
                    idx === 6 ||
                    idx === 9 ||
                    idx === BUCKET_COUNT - 1) && (
                    <text
                      x={pt.x}
                      y={svgChart.height - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#64748B"
                    >
                      {analytics.bucketLabels[idx]}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
