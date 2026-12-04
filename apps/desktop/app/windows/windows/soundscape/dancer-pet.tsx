import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

const POS_KEY = "ai-system-6-dancer-pos";
const FLOAT_POS_KEY = "ai-system-6-floating-stage-pos";
const SIZE = 144;
const FLOAT_W = 360;
const FLOAT_H = 256;

interface DancerPosition {
  x: number;
  y: number;
}

interface DancerEngineModule {
  drawClioHiDPI: (
    ctx: CanvasRenderingContext2D,
    size: number,
    dpr: number,
    beatPos: number,
    energy: number,
    fieldColor: string,
    reducedMotion: boolean,
    monochrome: boolean,
  ) => void;
}

let enginePromise: Promise<DancerEngineModule | null> | null = null;

function loadDancerEngine(): Promise<DancerEngineModule | null> {
  if (!enginePromise) {
    const engineUrl = new URL("./apps/soundscape/dancer-engine.js?v=1.1.1", window.location.href).href;
    enginePromise = (import(/* @vite-ignore */ engineUrl) as Promise<DancerEngineModule>).catch(() => null);
  }
  return enginePromise;
}

function clampPos(pos: DancerPosition, w = SIZE, h = SIZE): DancerPosition {
  return {
    x: Math.max(0, Math.min((window.innerWidth || 1024) - w, pos.x)),
    y: Math.max(24, Math.min((window.innerHeight || 768) - h, pos.y)),
  };
}

function loadSavedPos(key: string, fallback: DancerPosition, w = SIZE, h = SIZE): DancerPosition {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null") as { x?: unknown; y?: unknown } | null;
    if (raw && typeof raw.x === "number" && typeof raw.y === "number") {
      return clampPos({ x: raw.x, y: raw.y }, w, h);
    }
  } catch {
    /* ignore */
  }
  return clampPos(fallback, w, h);
}

function loadDefaultPos(): DancerPosition {
  return loadSavedPos(POS_KEY, {
    x: 24,
    y: Math.max(40, (window.innerHeight || 768) - SIZE - 64),
  });
}

function isZhLocale(): boolean {
  return String(document.documentElement.lang || "")
    .toLowerCase()
    .startsWith("zh");
}

function DesktopDancerPet() {
  const [visible, setVisible] = useState<boolean>(false);
  const [hiddenByUser, setHiddenByUser] = useState<boolean>(false);
  const [pos, setPos] = useState<DancerPosition>(loadDefaultPos);
  const [dragging, setDragging] = useState<boolean>(false);
  const [menuPos, setMenuPos] = useState<DancerPosition | null>(null);
  const [floatBust] = useState<number>(() => Date.now());
  const [floatingOpen, setFloatingOpen] = useState<boolean>(false);
  const [floatPos, setFloatPos] = useState<DancerPosition>(() =>
    loadSavedPos(
      FLOAT_POS_KEY,
      {
        x: Math.max(24, (window.innerWidth || 1024) - FLOAT_W - 28),
        y: Math.max(48, (window.innerHeight || 768) - FLOAT_H - 80),
      },
      FLOAT_W,
      FLOAT_H,
    ),
  );
  const [floatDragging, setFloatDragging] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const floatFrameRef = useRef<HTMLIFrameElement | null>(null);
  const dragOffsetRef = useRef<DancerPosition>({ x: 0, y: 0 });
  const floatDragOffsetRef = useRef<DancerPosition>({ x: 0, y: 0 });
  const posRef = useRef<DancerPosition>(pos);
  posRef.current = pos;
  const floatPosRef = useRef<DancerPosition>(floatPos);
  floatPosRef.current = floatPos;

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => clampPos(prev));
      setFloatPos((prev) => clampPos(prev, FLOAT_W, FLOAT_H));
    };
    const onSummon = () => {
      setHiddenByUser(false);
      const next = clampPos({
        x: 24,
        y: Math.max(40, (window.innerHeight || 768) - SIZE - 64),
      });
      setPos(next);
      const hostEl = document.getElementById("desk-dancer-pet");
      if (hostEl) {
        placeDancerHost(hostEl, next);
      }
      try {
        localStorage.setItem(POS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    };
    const onToggleFloating = () => setFloatingOpen((v) => !v);
    const onDocPointerDown = () => setMenuPos(null);

    window.addEventListener("resize", onResize);
    window.addEventListener("ais6-dancer-summon", onSummon);
    window.addEventListener("ais6-floating-stage-toggle", onToggleFloating);
    window.addEventListener("pointerdown", onDocPointerDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("ais6-dancer-summon", onSummon);
      window.removeEventListener("ais6-floating-stage-toggle", onToggleFloating);
      window.removeEventListener("pointerdown", onDocPointerDown);
    };
  }, []);

  useEffect(() => {
    const ss = window.AISystem6Soundscape as
      | {
          getPlayerSnapshot?: () => { isPlaying?: boolean };
          subscribePlayer?: (fn: () => void) => () => void;
        }
      | undefined;

    const pushFloatingSync = () => {
      if (!floatingOpen) return;
      const full = (ss as { getMediaSnapshot?: () => Record<string, unknown> } | undefined)?.getMediaSnapshot?.();
      const playerSnap = ss?.getPlayerSnapshot?.() as Record<string, unknown> | undefined;
      const src = full || playerSnap || {};
      const beat = (ss as { getBeatSnapshot?: () => Record<string, unknown> } | undefined)?.getBeatSnapshot?.();
      const tId = String(document.documentElement.dataset.theme || document.body.dataset.theme || "system-6");
      const oneBit =
        (
          window as { AISystem6Theme?: { hasCapability?: (c: string, id: string) => boolean } }
        ).AISystem6Theme?.hasCapability?.("one-bit-chrome", tId) ??
        (tId === "classic" || tId === "system-6");
      const payload = {
        type: "ais6-frameless-sync",
        media: {
          title: String(src.title || src.currentTitle || ""),
          artist: String(src.artist || ""),
          album: String(src.album || ""),
          playing: Boolean(src.playing || src.isPlaying),
          color: String(src.color || "rgb(172 170 162)"),
        },
        beat: beat
          ? {
              playing: Boolean(beat.playing),
              energy: Number(beat.energy) || 0,
              bass: Number(beat.bass) || 0,
              beat: Boolean(beat.beat),
              bpm: Number(beat.bpm) || 118,
              color: String(beat.color || src.color || "rgb(172 170 162)"),
            }
          : null,
        theme: tId,
        oneBit: Boolean(oneBit),
        lang: document.documentElement.lang || "en",
      };
      floatFrameRef.current?.contentWindow?.postMessage(payload, "*");
    };

    const sync = () => {
      const snap = ss?.getPlayerSnapshot?.();
      const isPhone = window.innerWidth <= 640 || document.body.classList.contains("is-writer-mode");
      setVisible(Boolean(snap?.isPlaying && !isPhone && !hiddenByUser));
      pushFloatingSync();
    };
    const unsub = ss?.subscribePlayer?.(sync);
    const onFramelessReady = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === "ais6-frameless-ready") {
        pushFloatingSync();
      }
    };
    window.addEventListener("message", onFramelessReady);
    const floatTimer = floatingOpen ? window.setInterval(pushFloatingSync, 250) : 0;
    sync();
    return () => {
      unsub?.();
      window.removeEventListener("message", onFramelessReady);
      if (floatTimer) window.clearInterval(floatTimer);
    };
  }, [hiddenByUser, floatingOpen]);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;
    let disposed = false;
    let beatPos = 0;
    let lastT = performance.now();

    void loadDancerEngine().then((engine) => {
      if (disposed || !engine) return;

      const tick = (now: number) => {
        if (disposed) return;
        const ss = window.AISystem6Soundscape as
          | {
              getBeatSnapshot?: () => {
                playing?: boolean;
                bpm?: number;
                energy?: number;
                bass?: number;
                beat?: boolean;
                color?: string;
              };
            }
          | undefined;
        const beat = ss?.getBeatSnapshot?.();
        const isPhone = window.innerWidth <= 640 || document.body.classList.contains("is-writer-mode");
        if (!beat?.playing || isPhone || hiddenByUser) {
          setVisible(false);
          return;
        }

        const dpr = Math.min(3, window.devicePixelRatio || 2);
        const targetPx = Math.round(SIZE * dpr);
        if (canvas.width !== targetPx || canvas.height !== targetPx) {
          canvas.width = targetPx;
          canvas.height = targetPx;
        }

        const dt = Math.min(0.1, (now - lastT) / 1000);
        lastT = now;
        const bpm = beat.bpm && beat.bpm > 40 ? beat.bpm : 116;
        const energy = Number(beat.energy) || 0;
        const bass = Number(beat.bass) || 0;
        if (beat.beat) {
          beatPos = Math.floor(beatPos) + 1;
        } else {
          beatPos += (dt * bpm * (0.75 + energy * 0.65)) / 60;
        }

        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
        const themeId = String(document.documentElement.dataset.theme || document.body.dataset.theme || "system-6");
        const monochrome = themeId === "classic" || themeId === "system-6";
        engine.drawClioHiDPI(ctx, SIZE, dpr, beatPos, Math.max(energy, bass), beat.color || "", reduced, monochrome);
        raf = requestAnimationFrame(tick);
      };

      raf = requestAnimationFrame(tick);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, [visible, hiddenByUser]);

  const runCmd = (action: string) => {
    const ss = window.AISystem6Soundscape as { runMediaCommand?: (a: string) => Promise<unknown> } | undefined;
    void ss?.runMediaCommand?.(action);
  };

  const themeId = String(document.documentElement.dataset.theme || document.body.dataset.theme || "system-6");
  const isMono = themeId === "classic" || themeId === "system-6";
  const zh = isZhLocale();

  return (
    <>
      {visible ? (
        <canvas
          ref={canvasRef}
          style={{
            width: "100%",
            height: "100%",
            display: "block",
            pointerEvents: "auto",
            cursor: dragging ? "grabbing" : "grab",
          }}
          onPointerDown={(e: PointerEvent) => {
            if (e.button !== 0) return;
            setMenuPos(null);
            setDragging(true);
            dragOffsetRef.current = { x: e.clientX - posRef.current.x, y: e.clientY - posRef.current.y };
            (e.currentTarget as HTMLCanvasElement | null)?.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e: PointerEvent) => {
            if (!dragging) return;
            const next = clampPos({
              x: e.clientX - dragOffsetRef.current.x,
              y: e.clientY - dragOffsetRef.current.y,
            });
            setPos(next);
            const hostEl = (e.currentTarget as HTMLCanvasElement | null)?.parentElement;
            if (hostEl) {
              placeDancerHost(hostEl, next);
            }
          }}
          onPointerUp={() => {
            if (!dragging) return;
            setDragging(false);
            try {
              localStorage.setItem(POS_KEY, JSON.stringify(posRef.current));
            } catch {
              /* ignore */
            }
          }}
          onPointerCancel={() => setDragging(false)}
          onContextMenu={(e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            const clamped = clampPos({ x: e.clientX, y: e.clientY }, 168, 196);
            setMenuPos(clamped);
          }}
          onDblClick={() => runCmd("open-stage")}
        />
      ) : null}

      {menuPos ? (
        <div
          role="menu"
          onPointerDown={(e: PointerEvent) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: `${Math.round(menuPos.x)}px`,
            top: `${Math.round(menuPos.y)}px`,
            zIndex: 9999,
            minWidth: "152px",
            padding: "4px",
            pointerEvents: "auto",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "12px",
            background: isMono ? "#ffffff" : "rgba(255, 255, 255, 0.94)",
            color: "#111111",
            border: isMono ? "1px solid #000000" : "1px solid rgba(0, 0, 0, 0.18)",
            borderRadius: isMono ? "0px" : "8px",
            boxShadow: isMono ? "2px 2px 0 #000000" : "0 8px 24px rgba(0, 0, 0, 0.22)",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
          }}
        >
          {[
            { label: zh ? "下一首" : "Next Track", onClick: () => runCmd("next") },
            { label: zh ? "暂停 / 播放" : "Play / Pause", onClick: () => runCmd("toggle") },
            { label: zh ? "打开剪影舞台" : "Open Stage", onClick: () => runCmd("open-stage") },
            {
              label: zh
                ? floatingOpen
                  ? "关闭悬浮舞台"
                  : "悬浮无边框舞台"
                : floatingOpen
                  ? "Close Float Stage"
                  : "Frameless Stage",
              onClick: () => setFloatingOpen((v) => !v),
            },
            {
              label: zh ? "归位左下角" : "Reset Position",
              onClick: () => window.dispatchEvent(new CustomEvent("ais6-dancer-summon")),
            },
            { label: zh ? "隐藏桌宠" : "Hide Dancer", onClick: () => setHiddenByUser(true) },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              style={{
                textAlign: "left",
                background: "transparent",
                color: "inherit",
                border: "none",
                padding: "5px 8px",
                borderRadius: isMono ? "0px" : "5px",
                cursor: "pointer",
                font: "inherit",
              }}
              onClick={() => {
                item.onClick();
                setMenuPos(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {floatingOpen ? (
        <div
          id="desk-floating-stage"
          style={{
            position: "fixed",
            left: `${Math.round(floatPos.x)}px`,
            top: `${Math.round(floatPos.y)}px`,
            width: `${FLOAT_W}px`,
            height: `${FLOAT_H}px`,
            zIndex: 58,
            pointerEvents: "auto",
            overflow: "hidden",
            // No frame: the stage page and its canvas are transparent, so only
            // the dancer and its shadow stand on the desk.
            background: "transparent",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: "0 0 auto 0",
              height: "28px",
              zIndex: 2,
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              padding: "4px 6px",
              cursor: floatDragging ? "grabbing" : "grab",
            }}
            onPointerDown={(e: PointerEvent) => {
              if ((e.target as HTMLElement | null)?.tagName === "BUTTON") return;
              setFloatDragging(true);
              floatDragOffsetRef.current = {
                x: e.clientX - floatPosRef.current.x,
                y: e.clientY - floatPosRef.current.y,
              };
              (e.currentTarget as HTMLDivElement | null)?.setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e: PointerEvent) => {
              if (!floatDragging) return;
              setFloatPos(
                clampPos(
                  {
                    x: e.clientX - floatDragOffsetRef.current.x,
                    y: e.clientY - floatDragOffsetRef.current.y,
                  },
                  FLOAT_W,
                  FLOAT_H,
                ),
              );
            }}
            onPointerUp={() => {
              if (!floatDragging) return;
              setFloatDragging(false);
              try {
                localStorage.setItem(FLOAT_POS_KEY, JSON.stringify(floatPosRef.current));
              } catch {
                /* ignore */
              }
            }}
          >
            <button
              type="button"
              aria-label={zh ? "关闭悬浮舞台" : "Close Floating Stage"}
              onClick={() => setFloatingOpen(false)}
              style={{
                width: "20px",
                height: "20px",
                borderRadius: isMono ? "0px" : "999px",
                border: isMono ? "1px solid #000000" : "1px solid rgba(255,255,255,0.45)",
                background: isMono ? "#ffffff" : "rgba(0,0,0,0.45)",
                color: isMono ? "#000000" : "#ffffff",
                fontSize: "12px",
                lineHeight: "1",
                cursor: "pointer",
              }}
            >
              ×
            </button>
          </div>
          <iframe
            ref={floatFrameRef}
            title={zh ? "悬浮剪影舞台" : "Floating Silhouette Stage"}
            src={`./apps/soundscape/soundscape.html?frameless=1&v=${floatBust}&lang=${zh ? "zh" : "en"}`}
            onLoad={() => {
              const ss = window.AISystem6Soundscape as { getMediaSnapshot?: () => Record<string, unknown> } | undefined;
              const tId = String(document.documentElement.dataset.theme || document.body.dataset.theme || "system-6");
              const oneBit =
                (
                  window as { AISystem6Theme?: { hasCapability?: (c: string, id: string) => boolean } }
                ).AISystem6Theme?.hasCapability?.("one-bit-chrome", tId) ??
                (tId === "classic" || tId === "system-6");
              floatFrameRef.current?.contentWindow?.postMessage(
                {
                  type: "ais6-frameless-sync",
                  media: ss?.getMediaSnapshot?.(),
                  theme: tId,
                  oneBit: Boolean(oneBit),
                  lang: document.documentElement.lang || "en",
                },
                "*",
              );
            }}
            style={{
              width: "100%",
              height: "100%",
              border: "0",
              display: "block",
              background: "transparent",
              // A frame whose colour scheme differs from the page is painted
              // opaque; matching it keeps the transparent page see-through.
              colorScheme: "normal",
            }}
          />
        </div>
      ) : null}
    </>
  );
}

let petInstalled = false;

// The pet's place is two custom properties the host's own left/top read, so
// a drag writes variables, not layout properties.
function placeDancerHost(host: HTMLElement, pos: DancerPosition): void {
  host.style.setProperty("--dancer-x", `${Math.round(pos.x)}px`);
  host.style.setProperty("--dancer-y", `${Math.round(pos.y)}px`);
}

export function installDesktopDancerPet(): void {
  if (petInstalled || typeof document === "undefined") return;
  petInstalled = true;
  window.AISystem6DancerPetLoaded = true;

  const host = document.createElement("div");
  host.id = "desk-dancer-pet";
  host.setAttribute("aria-label", "Clio Dancer");
  const initial = loadDefaultPos();
  host.style.cssText = [
    "position:fixed",
    "z-index:60",
    "pointer-events:none",
    `width:${SIZE}px`,
    `height:${SIZE}px`,
    "left:var(--dancer-x)",
    "top:var(--dancer-y)",
    "touch-action:none",
  ].join(";");
  placeDancerHost(host, initial);
  document.body.appendChild(host);
  render(<DesktopDancerPet />, host);
}
