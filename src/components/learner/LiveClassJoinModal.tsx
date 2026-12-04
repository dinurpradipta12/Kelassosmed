"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Copy,
  MessageCircle,
  QrCode,
  Radio,
  User,
  Video,
  X,
} from "lucide-react";
import type {
  LearnerProPlanConfig,
  LiveClassItem,
} from "@/context/RuangSosmedStore";

export interface LiveClassJoinModalProps {
  open: boolean;
  liveClass: LiveClassItem | null;
  learnerProConfig?: Partial<LearnerProPlanConfig>;
  learnerDisplayName: string;
  learnerEmail?: string;
  onClose: () => void;
}

function normalizeWhatsappDigits(raw: string): string {
  const digits = (raw || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

function formatLiveScheduleDisplay(raw: string): string {
  const val = (raw || "").trim();
  if (!val) return "Jadwal segera diumumkan";
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return val;
  try {
    const dateStr = parsed.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const timeStr = parsed.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${dateStr} • ${timeStr}`;
  } catch {
    return val;
  }
}

export function LiveClassJoinModal({
  open,
  liveClass,
  learnerProConfig,
  learnerDisplayName,
  learnerEmail,
  onClose,
}: LiveClassJoinModalProps) {
  const [copiedWa, setCopiedWa] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const rawWaNumber = (
    liveClass?.whatsappOverride?.trim() ||
    learnerProConfig?.whatsappNumber ||
    ""
  ).trim();

  const waDigits = useMemo(
    () => normalizeWhatsappDigits(rawWaNumber),
    [rawWaNumber]
  );

  const scheduleDisplay = useMemo(
    () => (liveClass ? formatLiveScheduleDisplay(liveClass.scheduledAt) : ""),
    [liveClass]
  );

  if (!open || !liveClass) return null;

  const qrUrl = (learnerProConfig?.qrCodeUrl || "").trim();
  const merchantName =
    (learnerProConfig?.merchantName || "").trim() || "Ruang Sosmed 2.0";
  const paymentInstructions =
    (learnerProConfig?.paymentInstructions || "").trim() ||
    "Scan kode QRIS di atas melalui m-Banking atau e-Wallet, lalu klik tombol konfirmasi WhatsApp di bawah untuk menerima link Live Class.";

  const waMessageLines = [
    `Halo Admin ${merchantName}, saya ingin konfirmasi pembayaran Live Class:`,
    ``,
    `• Kelas: ${liveClass.title}`,
    `• Jadwal: ${scheduleDisplay}`,
    `• Nominal: ${liveClass.priceLabel}`,
    `• Nama: ${learnerDisplayName || "Learner"}`,
    ...(learnerEmail?.trim() ? [`• Email: ${learnerEmail.trim()}`] : []),
    ``,
    `Berikut saya lampirkan bukti pembayarannya. Mohon info link akses Live Class-nya ya, terima kasih!`,
  ];
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        waMessageLines.join("\n")
      )}`
    : "";

  const handleCopyWa = async () => {
    if (!rawWaNumber) return;
    try {
      await navigator.clipboard.writeText(rawWaNumber);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 1800);
    } catch {}
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-class-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-[#FFFFFF] border border-[#EAECEF] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Cover Poster */}
        <div className="relative h-44 w-full overflow-hidden bg-[#EEF2FF]">
          {liveClass.thumbnailUrl ? (
            <img
              src={liveClass.thumbnailUrl}
              alt={liveClass.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#4F39F6] via-[#6D28D9] to-[#0EA5E9] text-white">
              <Video size={40} />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Live Class"
            className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 hover:bg-black/70 text-white backdrop-blur-xs cursor-pointer transition-colors"
          >
            <X size={16} />
          </button>

          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[10px] font-extrabold text-white shadow-xs">
              <Radio size={11} className="animate-pulse" />
              LIVE CLASS
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-[#121215] shadow-sm">
              {liveClass.priceLabel}
            </span>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <h2
              id="live-class-modal-title"
              className="text-lg font-extrabold text-[#121215] leading-snug"
            >
              {liveClass.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E5E5E]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#4F39F6]">
                <Calendar size={13} />
                {scheduleDisplay}
              </span>
              {liveClass.speakerName && (
                <span className="inline-flex items-center gap-1.5">
                  <User size={13} />
                  {liveClass.speakerName}
                </span>
              )}
            </div>
            {liveClass.description && (
              <p className="text-xs text-[#5E5E5E] leading-relaxed pt-1">
                {liveClass.description}
              </p>
            )}
          </div>

          {/* QRIS Section */}
          <div className="rounded-2xl border border-[#EAECEF] bg-[#F8F9FB] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#121215] flex items-center gap-1.5">
                <QrCode size={15} className="text-[#4F39F6]" />
                Pembayaran QRIS ({merchantName})
              </span>
              <span className="rounded-lg bg-[#EEF2FF] px-2.5 py-1 text-xs font-extrabold text-[#4F39F6]">
                {liveClass.priceLabel}
              </span>
            </div>

            {qrUrl ? (
              <div className="flex flex-col items-center gap-2 rounded-xl bg-white border border-[#EAECEF] p-4">
                <img
                  src={qrUrl}
                  alt={`QRIS ${merchantName}`}
                  className="max-h-60 w-auto rounded-lg object-contain"
                />
                <span className="text-[11px] font-semibold text-[#5E5E5E]">
                  Scan menggunakan m-Banking atau e-Wallet
                </span>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-800">
                Gambar QRIS belum diunggah di pengaturan paket. Silakan klik
                tombol WhatsApp di bawah untuk meminta detail pembayaran dari
                admin.
              </div>
            )}

            <p className="text-[11px] text-[#5E5E5E] leading-relaxed">
              {paymentInstructions}
            </p>
          </div>

          {/* WhatsApp Confirmation Section */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-emerald-950">
                  Konfirmasi Pembayaran via WhatsApp
                </p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Nomor WA Admin:{" "}
                  <span className="font-bold">
                    {rawWaNumber || "Belum diatur"}
                  </span>
                </p>
              </div>
              {rawWaNumber && (
                <button
                  type="button"
                  onClick={handleCopyWa}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 cursor-pointer shrink-0 transition-colors"
                >
                  {copiedWa ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedWa ? "Tersalin" : "Salin Nomor"}</span>
                </button>
              )}
            </div>

            {waHref ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-3 text-xs sm:text-sm font-extrabold text-white shadow-sm transition-colors"
              >
                <MessageCircle size={16} />
                <span>Konfirmasi via WhatsApp &amp; Minta Link Kelas</span>
              </a>
            ) : (
              <div className="rounded-xl bg-white/80 border border-emerald-200 px-3 py-2 text-center text-xs font-semibold text-emerald-900">
                Nomor WhatsApp admin belum diatur di Pengaturan Paket Subs.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
