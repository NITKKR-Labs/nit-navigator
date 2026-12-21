"use client";

import { api, type EventView } from "@nav/contracts";
import { Maximize2, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CompassMark } from "@/components/logo";
import { Spinner } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { useApi } from "@/lib/query";

const REFRESH_MS = 60_000;

/**
 * Full-screen venue QR for projectors. The payload (`nav:evt:<id>:<secret>`) is rendered as-is and
 * refetched every 60 s; the live checked-in count refreshes alongside.
 */
export function CheckinScreen({ event, onClose }: { event: EventView; onClose: () => void }) {
  const code = useApi(api.events.checkinCode, { id: event.id }, { refetchInterval: REFRESH_MS });
  const live = useApi(api.events.get, { id: event.id }, { refetchInterval: 10_000 });
  const [left, setLeft] = useState(REFRESH_MS / 1000);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLeft(REFRESH_MS / 1000);
    const t = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [code.dataUpdatedAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [onClose]);

  const counts = live.data?.counts ?? event.counts;

  return createPortal(
    <div ref={root} className="fixed inset-0 z-[90] flex flex-col bg-brand-ink text-white">
      <div className="flex items-center gap-3 px-6 py-4">
        <CompassMark size={28} />
        <span className="font-semibold">Navigator check-in</span>
        <span className="flex-1" />
        <button
          onClick={() => void root.current?.requestFullscreen?.().catch(() => undefined)}
          className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[13px] text-white/80 hover:bg-white/10"
        >
          <Maximize2 className="size-4" /> Full screen
        </button>
        <button onClick={onClose} className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[13px] text-white/80 hover:bg-white/10">
          <X className="size-4" /> Close
        </button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 lg:flex-row lg:gap-16">
        <div className="rounded-[20px] bg-white p-6 shadow-2xl">
          {code.data ? (
            <QRCodeSVG value={code.data.payload} size={Math.min(560, typeof window !== "undefined" ? Math.min(window.innerWidth - 120, window.innerHeight - 260) : 480)} level="M" marginSize={0} fgColor="#0B1430" />
          ) : code.isError ? (
            <div className="flex size-[380px] items-center justify-center p-6 text-center text-danger">{code.error.message}</div>
          ) : (
            <div className="flex size-[380px] items-center justify-center">
              <Spinner className="size-8" />
            </div>
          )}
        </div>
        <div className="max-w-md text-center lg:text-left">
          <h1 className="text-[clamp(28px,4vw,48px)] leading-tight font-semibold tracking-[-0.02em]">{event.title}</h1>
          <p className="mt-2 text-lg text-white/70">{fmtDateTime(event.startsAt)}</p>
          <p className="mt-8 text-lg">Open Navigator → Events → <b>Check in</b>, then scan this code.</p>
          <div className="mt-10 flex items-baseline justify-center gap-3 lg:justify-start">
            <span className="text-[72px] leading-none font-semibold text-accent tabular-nums">{counts.checkedIn}</span>
            <span className="text-lg text-white/70">checked in{counts.going ? ` of ${counts.going} going` : ""}</span>
          </div>
          <p className="mt-6 text-sm text-white/50">Code refreshes in {left}s</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
