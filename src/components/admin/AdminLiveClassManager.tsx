"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Crown,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  Radio,
  Settings,
  Trash2,
  Upload,
  User,
  Video,
  X,
} from "lucide-react";
import {
  formatIdr,
  useRuangSosmedStore,
  type LiveClassItem,
} from "@/context/RuangSosmedStore";
import { STORAGE_BUCKETS } from "@/lib/supabase/client";
import { uploadOptimizedImageToStorage } from "@/lib/supabase/media-upload";

interface AdminLiveClassManagerProps {
  onShowToast: (msg: string) => void;
  onGoToSettings?: () => void;
}

function formatLiveScheduleDisplay(raw: string): string {
  const val = (raw || "").trim();
  if (!val) return "Jadwal belum diatur";
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return val;
  try {
    const dateStr = parsed.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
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

function toDatetimeLocalValue(raw?: string): string {
  if (!raw) {
    const now = new Date();
    now.setMinutes(0, 0, 0);
    now.setHours(now.getHours() + 2);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) {
    return raw.slice(0, 16);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(
    parsed.getDate()
  )}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

export function AdminLiveClassManager({
  onShowToast,
  onGoToSettings,
}: AdminLiveClassManagerProps) {
  const {
    liveClasses,
    activeLiveClass,
    learnerProConfig,
    addLiveClass,
    updateLiveClass,
    deleteLiveClass,
    setLiveClassBroadcast,
  } = useRuangSosmedStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LiveClassItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form states
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formThumbnailUrl, setFormThumbnailUrl] = useState("");
  const [formScheduledAt, setFormScheduledAt] = useState("");
  const [formSpeakerName, setFormSpeakerName] = useState("");
  const [formMeetingUrl, setFormMeetingUrl] = useState("");
  const [formAccessType, setFormAccessType] = useState<"free" | "paid">("free");
  const [formPriceIdr, setFormPriceIdr] = useState<number>(49000);
  const [formFreeForPro, setFormFreeForPro] = useState<boolean>(true);
  const [formWhatsappOverride, setFormWhatsappOverride] = useState("");
  const [formIsBroadcasted, setFormIsBroadcasted] = useState<boolean>(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sortedLiveClasses = useMemo(() => {
    return [...(liveClasses || [])].sort((a, b) => {
      if (a.isBroadcasted && !b.isBroadcasted) return -1;
      if (!a.isBroadcasted && b.isBroadcasted) return 1;
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
  }, [liveClasses]);

  const hasQrisConfigured = Boolean((learnerProConfig?.qrCodeUrl || "").trim());
  const defaultWaNumber = (learnerProConfig?.whatsappNumber || "").trim();

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormTitle("");
    setFormDescription("");
    setFormThumbnailUrl("");
    setFormScheduledAt(toDatetimeLocalValue());
    setFormSpeakerName("");
    setFormMeetingUrl("https://");
    setFormAccessType("free");
    setFormPriceIdr(49000);
    setFormFreeForPro(true);
    setFormWhatsappOverride("");
    setFormIsBroadcasted(!activeLiveClass);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: LiveClassItem) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormDescription(item.description || "");
    setFormThumbnailUrl(item.thumbnailUrl || "");
    setFormScheduledAt(toDatetimeLocalValue(item.scheduledAt));
    setFormSpeakerName(item.speakerName || "");
    setFormMeetingUrl(item.meetingUrl || "");
    setFormAccessType(item.accessType);
    setFormPriceIdr(item.priceIdr > 0 ? item.priceIdr : 49000);
    setFormFreeForPro(Boolean(item.freeForPro));
    setFormWhatsappOverride(item.whatsappOverride || "");
    setFormIsBroadcasted(Boolean(item.isBroadcasted));
    setFormError(null);
    setModalOpen(true);
  };

  const handleUploadThumbnail = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingThumb(true);
    setFormError(null);
    try {
      const res = await uploadOptimizedImageToStorage(file, {
        bucket: STORAGE_BUCKETS.MEDIA,
        folderPath: "live-classes",
        fileName: file.name,
        maxWidth: 960,
        maxHeight: 540,
        quality: 0.82,
      });
      setFormThumbnailUrl(res.url);
      onShowToast(
        res.uploadedToStorage
          ? "Foto Live Class berhasil dikompresi & diunggah."
          : "Preview foto siap digunakan."
      );
    } catch {
      setFormError("Gagal memproses gambar. Coba file gambar lain.");
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setFormError("Nama Live Class wajib diisi.");
      return;
    }
    if (!formScheduledAt.trim()) {
      setFormError("Tanggal & jam Live Class wajib diisi.");
      return;
    }

    const cleanMeetingUrl =
      formMeetingUrl.trim() === "https://" ? "" : formMeetingUrl.trim();
    const numericPrice =
      formAccessType === "paid"
        ? Math.max(1000, Math.round(Number(formPriceIdr) || 0))
        : 0;
    const priceLabel =
      formAccessType === "paid" ? formatIdr(numericPrice) : "Gratis";

    if (formAccessType === "free" && !cleanMeetingUrl) {
      setFormError("Link meeting wajib diisi untuk Live Class Gratis.");
      return;
    }
    if (formAccessType === "paid" && formFreeForPro && !cleanMeetingUrl) {
      setFormError(
        "Link meeting wajib diisi karena opsi Gratis untuk Member PRO aktif."
      );
      return;
    }

    const payload = {
      title: cleanTitle,
      description: formDescription.trim(),
      thumbnailUrl: formThumbnailUrl.trim(),
      scheduledAt: formScheduledAt.trim(),
      meetingUrl: cleanMeetingUrl,
      accessType: formAccessType,
      priceIdr: numericPrice,
      priceLabel,
      freeForPro: formAccessType === "paid" ? formFreeForPro : false,
      isBroadcasted: formIsBroadcasted,
      speakerName: formSpeakerName.trim() || undefined,
      whatsappOverride:
        formAccessType === "paid"
          ? formWhatsappOverride.trim() || undefined
          : undefined,
    };

    if (editingItem) {
      updateLiveClass(editingItem.id, payload);
      onShowToast(
        payload.isBroadcasted
          ? `Live Class "${cleanTitle}" diperbarui & langsung di-broadcast ke Home Learner.`
          : `Live Class "${cleanTitle}" berhasil diperbarui.`
      );
    } else {
      addLiveClass(payload);
      onShowToast(
        payload.isBroadcasted
          ? `Live Class "${cleanTitle}" dibuat & langsung di-broadcast ke Home Learner.`
          : `Live Class "${cleanTitle}" berhasil disimpan.`
      );
    }

    setModalOpen(false);
  };

  const handleToggleBroadcast = (item: LiveClassItem) => {
    const nextState = !item.isBroadcasted;
    setLiveClassBroadcast(item.id, nextState);
    onShowToast(
      nextState
        ? `Live Class "${item.title}" sedang di-broadcast di Home Learner.`
        : `Broadcast Live Class "${item.title}" dihentikan.`
    );
  };

  const handleDelete = (item: LiveClassItem) => {
    deleteLiveClass(item.id);
    setConfirmDeleteId(null);
    onShowToast(`Live Class "${item.title}" telah dihapus.`);
  };

  return (
    <div className="min-h-full bg-[#FAFAFA] px-4 sm:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF2FF] px-3 py-1 text-[11px] font-bold text-[#4F39F6]">
            <Radio size={13} className={activeLiveClass ? "animate-pulse" : ""} />
            <span>SPOTLIGHT LIVE CLASS</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#121215]">
            Live Class &amp; Broadcast
          </h1>
          <p className="text-xs sm:text-sm text-[#5E5E5E]">
            Atur jadwal kelas live, akses Gratis/Berbayar, dan broadcast 1 spotlight
            aktif ke sebelah banner jam di Home Learner.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4F39F6] hover:bg-[#3B28CC] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[0_4px_14px_rgba(79,57,246,0.28)] transition-all cursor-pointer shrink-0"
        >
          <Plus size={16} />
          <span>Buat Live Class</span>
        </button>
      </div>

      {/* Active Spotlight Status + QRIS/WA Config Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Active Broadcast Card */}
        <div className="lg:col-span-8 rounded-2xl bg-[#FFFFFF] border border-[#EAECEF] p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          {activeLiveClass ? (
            <>
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-[#EEF2FF] border border-[#EAECEF]">
                  {activeLiveClass.thumbnailUrl ? (
                    <img
                      src={activeLiveClass.thumbnailUrl}
                      alt={activeLiveClass.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#4F39F6] to-[#7C3AED] text-white">
                      <Video size={20} />
                    </div>
                  )}
                  <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow-xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                    LIVE
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                      Sedang Tampil di Home Learner
                    </span>
                    <span className="inline-flex items-center rounded-md bg-[#F8F9FB] border border-[#EAECEF] px-2 py-0.5 text-[10px] font-bold text-[#121215]">
                      {activeLiveClass.accessType === "free"
                        ? "Gratis"
                        : activeLiveClass.priceLabel}
                    </span>
                    {activeLiveClass.accessType === "paid" &&
                      activeLiveClass.freeForPro && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          <Crown size={10} />
                          Gratis utk PRO
                        </span>
                      )}
                  </div>
                  <p className="text-sm font-bold text-[#121215] truncate">
                    {activeLiveClass.title}
                  </p>
                  <p className="text-xs text-[#5E5E5E] flex items-center gap-1.5">
                    <Calendar size={12} className="text-[#4F39F6] shrink-0" />
                    <span className="truncate">
                      {formatLiveScheduleDisplay(activeLiveClass.scheduledAt)}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleBroadcast(activeLiveClass)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-700 transition-colors cursor-pointer shrink-0"
              >
                <Radio size={14} />
                <span>Hentikan Broadcast</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F8F9FB] border border-[#EAECEF] text-[#64748B]">
                <Radio size={20} />
              </div>
              <div>
                <p className="text-sm font-bold text-[#121215]">
                  Tidak ada Live Class yang sedang di-broadcast
                </p>
                <p className="text-xs text-[#5E5E5E]">
                  Banner Home Learner tampil penuh seperti biasa. Aktifkan
                  broadcast pada salah satu kelas untuk menampilkannya di
                  sebelah jam.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* QRIS & WhatsApp Setting Sync Status */}
        <div className="lg:col-span-4 rounded-2xl bg-[#FFFFFF] border border-[#EAECEF] p-4 sm:p-5 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#121215] flex items-center gap-1.5">
                <QrCode size={14} className="text-[#4F39F6]" />
                QRIS &amp; WA Paket Subs
              </span>
              {onGoToSettings && (
                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4F39F6] hover:underline cursor-pointer"
                >
                  <Settings size={11} />
                  <span>Atur</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold border ${
                  hasQrisConfigured
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-amber-50 border-amber-200 text-amber-700"
                }`}
              >
                <CheckCircle2 size={11} />
                {hasQrisConfigured ? "QRIS Terpasang" : "QRIS Belum Diatur"}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold border ${
                  defaultWaNumber
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-amber-50 border-amber-200 text-amber-700"
                }`}
              >
                <MessageCircle size={11} />
                {defaultWaNumber ? `WA: ${defaultWaNumber}` : "WA Belum Diatur"}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-[#5E5E5E] leading-relaxed">
            Live Class berbayar otomatis menggunakan gambar QRIS dan nomor WA
            konfirmasi dari pengaturan Paket Subs.
          </p>
        </div>
      </div>

      {/* Live Class List */}
      {sortedLiveClasses.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-dashed border-[#CBD5E1] p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4F39F6]">
            <Video size={24} />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-bold text-[#121215]">
              Belum ada jadwal Live Class
            </h2>
            <p className="text-xs text-[#5E5E5E]">
              Buat Live Class pertama Anda (Gratis atau Berbayar), lalu klik
              Broadcast agar tampil tepat di sebelah banner jam pada Home
              Learner.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F39F6] hover:bg-[#3B28CC] px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <Plus size={14} />
            <span>Buat Live Class Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortedLiveClasses.map((item) => (
            <div
              key={item.id}
              className={`rounded-2xl bg-[#FFFFFF] border transition-all overflow-hidden flex flex-col justify-between shadow-2xs ${
                item.isBroadcasted
                  ? "border-[#4F39F6] ring-2 ring-[#4F39F6]/15"
                  : "border-[#EAECEF] hover:border-[#CBD5E1]"
              }`}
            >
              <div>
                {/* Thumbnail */}
                <div className="relative aspect-video w-full bg-[#F1F5F9] overflow-hidden">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EEF2FF] via-[#F5F3FF] to-[#E0F2FE] text-[#4F39F6]">
                      <Video size={32} />
                    </div>
                  )}

                  {/* Top-left Broadcast Badge */}
                  {item.isBroadcasted && (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[10px] font-extrabold text-white shadow-sm">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                      SEDANG BROADCAST
                    </span>
                  )}

                  {/* Top-right Price Badge */}
                  <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold shadow-sm ${
                        item.accessType === "free"
                          ? "bg-emerald-600 text-white"
                          : "bg-[#121215]/90 text-white"
                      }`}
                    >
                      {item.accessType === "free" ? "GRATIS" : item.priceLabel}
                    </span>
                    {item.accessType === "paid" && item.freeForPro && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-extrabold text-[#121215] shadow-sm">
                        <Crown size={9} />
                        Gratis utk PRO
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="p-4 space-y-2.5">
                  <h3 className="text-sm font-extrabold text-[#121215] line-clamp-2">
                    {item.title}
                  </h3>
                  <div className="space-y-1 text-xs text-[#5E5E5E]">
                    <p className="flex items-center gap-1.5 font-medium text-[#121215]">
                      <Calendar size={13} className="text-[#4F39F6] shrink-0" />
                      <span>{formatLiveScheduleDisplay(item.scheduledAt)}</span>
                    </p>
                    {item.speakerName && (
                      <p className="flex items-center gap-1.5">
                        <User size={13} className="text-[#64748B] shrink-0" />
                        <span className="truncate">{item.speakerName}</span>
                      </p>
                    )}
                    {item.meetingUrl && (
                      <p className="flex items-center gap-1.5 text-[11px] text-[#4F39F6]">
                        <Link2 size={12} className="shrink-0" />
                        <a
                          href={
                            /^https?:\/\//i.test(item.meetingUrl)
                              ? item.meetingUrl
                              : `https://${item.meetingUrl}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate hover:underline inline-flex items-center gap-1"
                        >
                          <span className="truncate">{item.meetingUrl}</span>
                          <ExternalLink size={10} className="shrink-0" />
                        </a>
                      </p>
                    )}
                  </div>
                  {item.description && (
                    <p className="text-xs text-[#5E5E5E] line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Footer Actions */}
              <div className="border-t border-[#EAECEF] px-4 py-3 bg-[#FAFAFA] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleBroadcast(item)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    item.isBroadcasted
                      ? "bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700"
                      : "bg-[#4F39F6] hover:bg-[#3B28CC] text-white"
                  }`}
                >
                  <Radio size={13} />
                  <span>
                    {item.isBroadcasted ? "Stop Broadcast" : "Broadcast ke Home"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openEditModal(item)}
                  aria-label={`Edit ${item.title}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F8F9FB] text-[#475569] cursor-pointer"
                >
                  <Pencil size={13} />
                </button>

                {confirmDeleteId === item.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="rounded-lg bg-rose-600 hover:bg-rose-700 px-2 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                    >
                      Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[#EAECEF] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#5E5E5E] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(item.id)}
                    aria-label={`Hapus ${item.title}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#EAECEF] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#64748B] hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FFFFFF] border border-[#EAECEF] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#EAECEF] bg-[#FFFFFF] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#121215]">
                  {editingItem ? "Edit Live Class" : "Buat Live Class Baru"}
                </h2>
                <p className="text-xs text-[#5E5E5E]">
                  Atur poster, jadwal, akses Gratis/Berbayar, dan status broadcast.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8F9FB] hover:text-[#121215] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              {/* Thumbnail Upload + URL */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#121215]">
                  Foto / Poster Kelas
                </label>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl border border-[#EAECEF] bg-[#F8F9FB] flex items-center justify-center">
                    {formThumbnailUrl ? (
                      <img
                        src={formThumbnailUrl}
                        alt="Preview poster"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-[#94A3B8]">
                        <ImageIcon size={20} />
                        <span className="text-[10px] font-medium">16:9 Poster</span>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 w-full space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadThumbnail}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingThumb}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAECEF] bg-[#F8F9FB] hover:bg-[#EEF2FF] hover:border-[#4F39F6]/40 px-3 py-2 text-xs font-bold text-[#121215] cursor-pointer disabled:opacity-60"
                      >
                        {uploadingThumb ? (
                          <Loader2 size={13} className="animate-spin text-[#4F39F6]" />
                        ) : (
                          <Upload size={13} className="text-[#4F39F6]" />
                        )}
                        <span>
                          {uploadingThumb ? "Mengunggah..." : "Upload Foto"}
                        </span>
                      </button>
                      {formThumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => setFormThumbnailUrl("")}
                          className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={formThumbnailUrl}
                      onChange={(e) => setFormThumbnailUrl(e.target.value)}
                      placeholder="Atau tempel URL gambar poster (https://...)"
                      className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3 py-2 text-xs text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Nama Kelas */}
              <div className="space-y-1.5">
                <label
                  htmlFor="live-class-title"
                  className="block text-xs font-bold text-[#121215]"
                >
                  Nama Live Class <span className="text-rose-500">*</span>
                </label>
                <input
                  id="live-class-title"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Mis. Bedah Algoritma Reels & Hook Viral 2026"
                  className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none"
                />
              </div>

              {/* Tanggal & Pemateri */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="live-class-schedule"
                    className="block text-xs font-bold text-[#121215]"
                  >
                    Tanggal &amp; Jam <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="live-class-schedule"
                    type="datetime-local"
                    required
                    value={formScheduledAt}
                    onChange={(e) => setFormScheduledAt(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="live-class-speaker"
                    className="block text-xs font-bold text-[#121215]"
                  >
                    Pemateri / Host (opsional)
                  </label>
                  <input
                    id="live-class-speaker"
                    type="text"
                    value={formSpeakerName}
                    onChange={(e) => setFormSpeakerName(e.target.value)}
                    placeholder="Mis. Coach Dinur"
                    className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none"
                  />
                </div>
              </div>

              {/* Deskripsi Singkat */}
              <div className="space-y-1.5">
                <label
                  htmlFor="live-class-desc"
                  className="block text-xs font-bold text-[#121215]"
                >
                  Deskripsi Singkat (opsional)
                </label>
                <textarea
                  id="live-class-desc"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Ringkasan topik yang akan dibahas di sesi live..."
                  className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3.5 py-2 text-xs text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none resize-none"
                />
              </div>

              {/* Tipe Akses: Gratis vs Berbayar */}
              <div className="space-y-3 rounded-2xl border border-[#EAECEF] bg-[#FAFAFA] p-3.5">
                <span className="block text-xs font-bold text-[#121215]">
                  Tipe Akses Live Class
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormAccessType("free")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      formAccessType === "free"
                        ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                        : "bg-white border-[#EAECEF] text-[#5E5E5E] hover:text-[#121215]"
                    }`}
                  >
                    Gratis (Semua Member)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormAccessType("paid")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      formAccessType === "paid"
                        ? "bg-[#4F39F6] border-[#4F39F6] text-white shadow-xs"
                        : "bg-white border-[#EAECEF] text-[#5E5E5E] hover:text-[#121215]"
                    }`}
                  >
                    Berbayar (QRIS + WA)
                  </button>
                </div>

                {formAccessType === "paid" && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="live-class-price"
                          className="block text-[11px] font-bold text-[#121215]"
                        >
                          Harga Tiket (Rp)
                        </label>
                        <input
                          id="live-class-price"
                          type="number"
                          min={1000}
                          step={1000}
                          value={formPriceIdr}
                          onChange={(e) =>
                            setFormPriceIdr(Number(e.target.value) || 0)
                          }
                          className="w-full rounded-xl border border-[#EAECEF] bg-white px-3 py-2 text-xs font-bold text-[#121215] focus:border-[#4F39F6] focus:outline-none"
                        />
                        <p className="text-[10px] text-[#5E5E5E]">
                          Tampil: {formatIdr(Math.max(0, formPriceIdr))}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="live-class-wa"
                          className="block text-[11px] font-bold text-[#121215]"
                        >
                          Nomor WA Khusus (opsional)
                        </label>
                        <input
                          id="live-class-wa"
                          type="text"
                          value={formWhatsappOverride}
                          onChange={(e) =>
                            setFormWhatsappOverride(e.target.value)
                          }
                          placeholder={
                            defaultWaNumber
                              ? `Default: ${defaultWaNumber}`
                              : "6281234567890"
                          }
                          className="w-full rounded-xl border border-[#EAECEF] bg-white px-3 py-2 text-xs text-[#121215] focus:border-[#4F39F6] focus:outline-none"
                        />
                        <p className="text-[10px] text-[#5E5E5E]">
                          Kosongkan untuk pakai WA dari Paket Subs.
                        </p>
                      </div>
                    </div>

                    {/* Checkbox Gratis untuk Member PRO */}
                    <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formFreeForPro}
                        onChange={(e) => setFormFreeForPro(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-amber-400 text-[#4F39F6] focus:ring-[#4F39F6]"
                      />
                      <span className="text-xs text-[#121215]">
                        <span className="font-bold inline-flex items-center gap-1">
                          <Crown size={12} className="text-amber-600" />
                          Gratis untuk Member PRO
                        </span>
                        <span className="block text-[11px] text-[#5E5E5E]">
                          Member PRO bisa langsung klik Join tanpa bayar QRIS.
                          Member FREE/Basic tetap bayar via QRIS &amp; konfirmasi
                          WA.
                        </span>
                      </span>
                    </label>

                    <div className="rounded-xl border border-[#EAECEF] bg-white px-3 py-2 text-[11px] text-[#5E5E5E] flex items-center gap-2">
                      <QrCode size={14} className="text-[#4F39F6] shrink-0" />
                      <span>
                        {hasQrisConfigured
                          ? "QRIS otomatis diambil dari Pengaturan Paket Subs."
                          : "QRIS di Pengaturan Paket Subs belum diunggah — peserta diarahkan konfirmasi via WA."}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Link Meeting */}
              <div className="space-y-1.5">
                <label
                  htmlFor="live-class-meeting"
                  className="block text-xs font-bold text-[#121215]"
                >
                  Link Join Meeting (Zoom / Google Meet / YouTube Live)
                  {(formAccessType === "free" || formFreeForPro) && (
                    <span className="text-rose-500"> *</span>
                  )}
                </label>
                <input
                  id="live-class-meeting"
                  type="text"
                  value={formMeetingUrl}
                  onChange={(e) => setFormMeetingUrl(e.target.value)}
                  placeholder="https://zoom.us/j/... atau https://meet.google.com/..."
                  className="w-full rounded-xl border border-[#EAECEF] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#121215] focus:bg-white focus:border-[#4F39F6] focus:outline-none"
                />
                <p className="text-[11px] text-[#5E5E5E]">
                  {formAccessType === "free"
                    ? "Link ini langsung dibuka ketika learner menekan tombol Join."
                    : formFreeForPro
                    ? "Dipakai oleh Member PRO saat klik Join. Member berbayar menerima link setelah konfirmasi WA."
                    : "Opsional untuk kelas berbayar (link dikirim admin via WhatsApp setelah konfirmasi bayar)."}
                </p>
              </div>

              {/* Langsung Broadcast */}
              <label className="flex items-center gap-2.5 rounded-xl border border-[#4F39F6]/20 bg-[#EEF2FF]/60 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsBroadcasted}
                  onChange={(e) => setFormIsBroadcasted(e.target.checked)}
                  className="h-4 w-4 rounded border-[#4F39F6] text-[#4F39F6] focus:ring-[#4F39F6]"
                />
                <span className="text-xs text-[#121215]">
                  <span className="font-bold">
                    Langsung Broadcast ke Home Learner
                  </span>
                  <span className="block text-[11px] text-[#5E5E5E]">
                    Otomatis menggantikan spotlight Live Class lain yang sedang
                    aktif.
                  </span>
                </span>
              </label>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECEF]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F8F9FB] px-4 py-2 text-xs font-bold text-[#5E5E5E] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#4F39F6] hover:bg-[#3B28CC] px-5 py-2 text-xs font-bold text-white shadow-sm cursor-pointer"
                >
                  {editingItem ? "Simpan Perubahan" : "Simpan Live Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
