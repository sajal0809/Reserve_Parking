"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Notice } from "./ui";

/** Camera QR scanner (works on phones over https or localhost). Calls onResult once per new code. */
export function QrScanner({ onResult }: { onResult: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<string>("");
  const cb = useRef(onResult);
  useEffect(() => {
    cb.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open the camera here. Type the booking code instead.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        timer = setInterval(() => {
          const c = canvas.current;
          if (!c || v.readyState < 2) return;
          const w = 480;
          const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(v, 0, 0, w, h);
          const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
          if (code?.data && code.data !== last.current) {
            last.current = code.data;
            navigator.vibrate?.(60);
            cb.current(code.data);
          }
        }, 220);
      } catch (e) {
        const err = e as Error;
        setError(err.name === "NotAllowedError" ? "Camera permission was denied. Allow it in the browser, or type the booking code." : err.message);
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div>
      {error ? (
        <Notice tone="error">{error}</Notice>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-asphalt">
          <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-[18%] rounded-xl border-4 border-marking/90" />
        </div>
      )}
      <canvas ref={canvas} className="hidden" />
    </div>
  );
}
