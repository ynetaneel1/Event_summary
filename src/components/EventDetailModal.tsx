import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Film,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  Send,
  User,
  X,
} from 'lucide-react';
import type { EventTypeItem, MediaItem, SecurityEvent } from '../types';
import {
  buildWhatsappSummary,
  canShareFiles,
  fetchMediaImageFiles,
  formatDisplayDate,
  getEventTypeMeta,
  getMediaImageSources,
  getMediaVideoInfo,
  isVideoMedia,
} from '../utils';
import { EventTypeIcon, getSeverityBadgeStyle } from './EventTypeIcon';

interface EventDetailModalProps {
  event: SecurityEvent | null;
  eventTypes: EventTypeItem[];
  onClose: () => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({
  event,
  eventTypes,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [preparedFiles, setPreparedFiles] = useState<File[] | null>(null);
  const [preparingImages, setPreparingImages] = useState(false);
  const [imageShareNotice, setImageShareNotice] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (event) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      setLightboxUrl(null);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [event]);

  useEffect(() => {
    setPreparedFiles(null);
    setPreparingImages(false);
    setImageShareNotice(null);

    if (!event) return;
    const eventImages = event.Media_JSON.filter((m) => !isVideoMedia(m));
    if (eventImages.length === 0) return;

    const controller = new AbortController();
    void fetchMediaImageFiles(eventImages, controller.signal)
      .then((files) => {
        if (!controller.signal.aborted) {
          setPreparedFiles(files);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPreparedFiles([]);
        }
      });

    return () => controller.abort();
  }, [event]);

  if (!event) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="hidden"
      />
    );
  }

  const meta = getEventTypeMeta(event.Event_Type, eventTypes);
  const summaryText = buildWhatsappSummary(event);
  const images = event.Media_JSON.filter((m) => !isVideoMedia(m));
  const videos = event.Media_JSON.filter((m) => isVideoMedia(m));

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleWhatsappShare = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleShareImagesBatch = async () => {
    if (images.length === 0) return;
    setImageShareNotice(null);

    let filesToShare = preparedFiles;
    let fetchedNow = false;

    if (!filesToShare || filesToShare.length === 0) {
      setPreparingImages(true);
      try {
        filesToShare = await fetchMediaImageFiles(images);
        setPreparedFiles(filesToShare);
        fetchedNow = true;
      } finally {
        setPreparingImages(false);
      }
    }

    if (filesToShare.length === 0) {
      setImageShareNotice('לא ניתן היה לטעון את התמונות לשיתוף ישיר מהמכשיר.');
      return;
    }

    if (!canShareFiles(filesToShare)) {
      setImageShareNotice('הדפדפן במכשיר זה אינו תומך בשיתוף קבצי תמונה ישירות.');
      return;
    }

    try {
      await navigator.share({ files: filesToShare });
    } catch (err) {
      const errorName = (err as Error)?.name;
      if (errorName === 'AbortError') return;
      if (fetchedNow && errorName === 'NotAllowedError') {
        setImageShareNotice('התמונות מוכנות — לחץ שוב על "שתף תמונות במרוכז" לשליחה.');
        return;
      }
      setImageShareNotice('לא ניתן לפתוח את חלון השיתוף במכשיר זה.');
    }
  };

  const getImageThumb = (m: MediaItem) => getMediaImageSources(m)[0] || '';
  const getImageFull = (m: MediaItem) => getMediaImageSources(m)[0] || m.url || m.embedUrl || '';

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>, el: HTMLDialogElement) => {
    const r = el.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        setLightboxUrl(null);
        onClose();
      }}
      onPointerDown={(e) => {
        if (dialogRef.current) {
          pressedOutsideRef.current = isOutsideDialog(e, dialogRef.current);
        }
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && dialogRef.current && isOutsideDialog(e, dialogRef.current)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-0 mt-auto sm:m-auto w-full sm:max-w-4xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl p-0 bg-transparent text-inherit border-0 shadow-none overflow-visible"
    >
      <div className="hud-card hud-reticle w-full max-h-[92dvh] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 border"
              style={{
                backgroundColor: `${meta.color}22`,
                borderColor: `${meta.color}66`,
              }}
            >
              <EventTypeIcon meta={meta} size="sm" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 id={titleId} className="text-base sm:text-lg font-bold truncate">
                  {event.Event_Type}
                </h1>
                {meta.severity && (
                  <span
                    className="px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0"
                    style={{
                      backgroundColor: getSeverityBadgeStyle(meta.severity).bg,
                      color: getSeverityBadgeStyle(meta.severity).text,
                      borderColor: getSeverityBadgeStyle(meta.severity).border,
                    }}
                  >
                    {meta.severity}
                  </span>
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-3 text-xs mt-0.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Calendar className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  {formatDisplayDate(event.Event_Date)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Clock className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  {event.Event_Time}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="touch-target p-2 rounded-lg hover:bg-slate-500/15 transition cursor-pointer flex items-center justify-center"
            aria-label="סגור חלונית פרטי אירוע"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body: 2-Column Tactical Investigation Layout on Desktop/Tablet */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Right Column (RTL Start): Structured Findings + Location & Reporter */}
          <div className={`${event.Media_JSON.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-3`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="hud-elevated rounded-xl p-3 flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    מיקום
                  </div>
                  <div className="text-sm font-semibold break-words">
                    {event.Location_Name || 'ללא שם מיקום'}
                  </div>
                  <div
                    dir="ltr"
                    className="text-[11px] font-mono-num mt-0.5 text-sky-400"
                  >
                    {event.Lat.toFixed(5)}°N {event.Lng.toFixed(5)}°E
                  </div>
                </div>
              </div>

              <div className="hud-elevated rounded-xl p-3 flex items-start gap-2.5">
                <User className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    מדווח
                  </div>
                  <div className="text-sm font-semibold break-words">
                    {event.Reporter_Name || 'לא צוין'}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <DetailBlock label="זוהה" value={event.Identified} />
              <DetailBlock label="מה נעשה" value={event.Actions_Taken} />
              <DetailBlock label="כוחות מעורבים" value={event.Forces_Involved} />
              <DetailBlock label="הערות נוספות" value={event.Notes} />
            </div>
          </div>

          {/* Left Column (RTL End): Media Evidence Gallery */}
          {event.Media_JSON.length > 0 && (
            <div className="lg:col-span-6 hud-elevated rounded-xl p-3.5 space-y-3">
              <h2 className="text-sm font-bold flex items-center justify-between gap-2">
                <span>תיעוד ומדיה מצורפת ({event.Media_JSON.length})</span>
                <span className="text-[11px] font-mono-num text-sky-400">EVIDENCE</span>
              </h2>

              {/* Images */}
              {images.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className="text-xs flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>תמונות (לחץ להגדלה)</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {images.map((m, idx) => {
                      const thumb = getImageThumb(m);
                      const full = getImageFull(m);
                      return (
                        <button
                          key={m.id || idx}
                          type="button"
                          onClick={() => full && setLightboxUrl(full)}
                          className="group relative aspect-video rounded-xl overflow-hidden hud-elevated cursor-pointer"
                          aria-label={`הגדל תמונה ${idx + 1}`}
                        >
                          <img
                            src={thumb}
                            alt={m.name || `תמונה ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={(e) => {
                              const sources = getMediaImageSources(m);
                              const el = e.currentTarget;
                              const cur = Number(el.dataset.fb || '0') + 1;
                              if (cur < sources.length) {
                                el.dataset.fb = String(cur);
                                el.src = sources[cur];
                              }
                            }}
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition flex items-center justify-center">
                            <Maximize2 className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition" aria-hidden="true" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Videos */}
              {videos.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-xs flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Film className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>סרטונים</span>
                  </div>
                  <div className="space-y-3">
                    {videos.map((m, idx) => (
                      <div
                        key={m.id || idx}
                        className="rounded-xl overflow-hidden hud-elevated border"
                        style={{ borderColor: 'var(--border-color)' }}
                      >
                        {(() => {
                          const vid = getMediaVideoInfo(m);
                          if (vid.embedUrl) {
                            return (
                              <iframe
                                src={vid.embedUrl}
                                title={m.name || `וידאו ${idx + 1}`}
                                className="w-full aspect-video bg-black border-0"
                                allow="autoplay; fullscreen"
                                allowFullScreen
                              />
                            );
                          }
                          if (vid.videoUrl) {
                            return (
                              <video
                                src={vid.videoUrl}
                                controls
                                playsInline
                                className="w-full aspect-video bg-black"
                              />
                            );
                          }
                          return (
                            <div className="p-4 text-xs text-center text-slate-400">
                              קובץ וידאו אינו זמין להשמעה ישירה
                            </div>
                          );
                        })()}
                        {m.name && (
                          <div
                            className="px-3 py-1.5 text-xs truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {m.name}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {imageShareNotice && (
          <div
            className="mx-4 sm:mx-5 mb-2 hud-elevated rounded-xl border border-sky-400/35 px-3.5 py-2 text-xs leading-relaxed shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            {imageShareNotice}
          </div>
        )}

        {/* Footer Quick Actions */}
        <div
          className="px-4 sm:px-5 py-3.5 pb-safe border-t flex flex-wrap items-center gap-2 justify-between shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="touch-target px-3.5 py-2 rounded-xl hud-elevated hover:border-sky-400/50 text-xs sm:text-sm font-medium flex items-center gap-2 transition cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-400">הועתק!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <span>העתק סיכום</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleWhatsappShare}
              className="touch-target px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#002113] text-xs sm:text-sm font-extrabold flex items-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/20"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>שלח שוב בווצאפ</span>
            </button>

            {images.length > 0 && (
              <button
                type="button"
                disabled={preparingImages}
                onClick={handleShareImagesBatch}
                className="touch-target px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-2 transition cursor-pointer shadow-lg shadow-sky-500/20"
              >
                {preparingImages ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ImageIcon className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {preparingImages
                    ? 'מכין תמונות...'
                    : `שתף תמונות במרוכז (${images.length})`}
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="touch-target px-4 py-2 rounded-xl text-xs sm:text-sm font-medium hover:bg-slate-500/15 transition cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            סגור
          </button>
        </div>
      </div>

      {/* Lightbox inside top-layer dialog */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[1300] bg-black/92 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="touch-target absolute top-4 left-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer flex items-center justify-center"
            aria-label="סגור תצוגה מוגדלת"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>
          <img
            src={lightboxUrl}
            referrerPolicy="no-referrer"
            alt="תצוגה מוגדלת"
            className="max-w-full max-h-[90dvh] object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </dialog>
  );
};

const DetailBlock: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  if (!value) return null;
  return (
    <div className="hud-elevated rounded-xl p-3">
      <div className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
        {label}
      </div>
      <div className="text-sm whitespace-pre-wrap leading-relaxed">{value}</div>
    </div>
  );
};
