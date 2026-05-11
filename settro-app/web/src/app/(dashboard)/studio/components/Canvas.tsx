"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, MoveHorizontal, Play, Sparkles } from "lucide-react";
import { ReactCompareSlider } from "react-compare-slider";

const SIDE_LABEL_STYLE: CSSProperties = {
  position: "absolute",
  top: "16px",
  background: "rgba(0,0,0,0.6)",
  backdropFilter: "blur(4px)",
  color: "white",
  padding: "6px 14px",
  borderRadius: "99px",
  fontSize: "0.75rem",
  fontWeight: 600,
  pointerEvents: "none",
  transition: "opacity 0.2s",
  textTransform: "uppercase" as const,
  letterSpacing: "0.05em",
  zIndex: 30,
};

function normalizeVideoIdentity(videoUrl: string | null): string | null {
  if (!videoUrl) return null;
  try {
    const parsed = new URL(videoUrl, "http://localhost");
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    const noHash = videoUrl.split("#")[0] || videoUrl;
    return noHash.split("?")[0] || videoUrl;
  }
}

interface CanvasProps {
  inputImageUrl: string | null;
  previewVideoUrl: string | null;
  generationStatusMessage: string | null;
  isGenerating: boolean;
}

function ComparisonHandle() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative inline-flex h-full flex-col items-center"
    >
      <div className="pointer-events-auto w-[2px] flex-1 bg-[linear-gradient(180deg,rgba(255,250,246,0.92),rgba(242,222,205,0.98))] shadow-[0_0_12px_rgba(18,13,9,0.4)]" />
      <div className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full border border-[rgba(95,68,49,0.16)] bg-[rgba(255,247,241,0.95)] shadow-[0_16px_34px_-18px_rgba(27,18,12,0.62)] backdrop-blur-md">
        <span className="font-display inline-flex items-center justify-center rounded-full bg-[rgba(111,77,55,0.08)] px-2 py-2 text-[#4F372A]">
          <MoveHorizontal className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </span>
      </div>
      <div className="pointer-events-auto w-[2px] flex-1 bg-[linear-gradient(180deg,rgba(242,222,205,0.98),rgba(255,250,246,0.92))] shadow-[0_0_12px_rgba(18,13,9,0.4)]" />
    </div>
  );
}

function BeforePane({ inputImageUrl }: { inputImageUrl: string }) {
  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={inputImageUrl}
        alt="Source dish"
        className="h-full w-full object-cover"
      />
      <div style={{ ...SIDE_LABEL_STYLE, left: "16px" }}>Photo Before</div>
    </div>
  );
}

function ReelAfterPlaceholder({
  inputImageUrl,
  isGenerating,
  generationStatusMessage,
}: {
  inputImageUrl: string;
  isGenerating: boolean;
  generationStatusMessage: string | null;
}) {
  return (
    <motion.div
      key="after-placeholder"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28 }}
      className="absolute inset-0 overflow-hidden"
    >
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        className="pointer-events-none absolute"
      >
        <filter id="studio-magic-reveal">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.014 0.02"
            numOctaves="2"
            seed="7"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="4.4s"
              values="0.014 0.02;0.02 0.014;0.014 0.02"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="26"
            xChannelSelector="R"
            yChannelSelector="B"
          />
        </filter>
      </svg>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <motion.img
        src={inputImageUrl}
        alt=""
        aria-hidden="true"
        className="h-full w-full object-cover"
        initial={{
          scale: 1.08,
          filter:
            "url(#studio-magic-reveal) blur(18px) saturate(0.78) brightness(0.82)",
        }}
        animate={{
          scale: isGenerating ? [1.09, 1.135, 1.09] : 1.08,
          filter: isGenerating
            ? [
                "url(#studio-magic-reveal) blur(20px) saturate(0.8) brightness(0.79)",
                "url(#studio-magic-reveal) blur(12px) saturate(1) brightness(0.94)",
                "url(#studio-magic-reveal) blur(20px) saturate(0.8) brightness(0.79)",
              ]
            : "url(#studio-magic-reveal) blur(16px) saturate(0.88) brightness(0.86)",
        }}
        transition={{
          duration: isGenerating ? 2.8 : 0.3,
          repeat: isGenerating ? Number.POSITIVE_INFINITY : 0,
          ease: "easeInOut",
        }}
      />

      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.18),transparent_36%),linear-gradient(180deg,rgba(255,255,255,0.06),transparent_26%,rgba(8,8,8,0.38)_100%)]" />

      <motion.div
        aria-hidden="true"
        className="absolute inset-y-[-8%] w-[42%] rounded-full bg-white/14"
        initial={{ x: "-55%", opacity: 0 }}
        animate={{
          x: ["-68%", "228%"],
          opacity: [0, 0.68, 0],
        }}
        transition={{
          duration: 1.85,
          repeat: Number.POSITIVE_INFINITY,
          ease: "easeInOut",
        }}
        style={{
          filter: "blur(28px)",
          mixBlendMode: "screen",
        }}
      />

      <motion.div
        aria-hidden="true"
        className="absolute inset-x-0 top-[16%] h-[28%]"
        animate={{
          opacity: isGenerating ? [0.2, 0.42, 0.2] : 0.22,
          y: isGenerating ? [0, -14, 0] : 0,
        }}
        transition={{
          duration: 2.2,
          repeat: Number.POSITIVE_INFINITY,
          ease: "easeInOut",
        }}
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(255,255,255,0.26), rgba(255,255,255,0.02) 58%, transparent 72%)",
          filter: "blur(34px)",
          mixBlendMode: "screen",
        }}
      />

      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),transparent_34%,rgba(255,255,255,0.04)_58%,transparent_78%)]" />

      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(12,10,8,0.14),transparent_22%,transparent_68%,rgba(12,10,8,0.32))]"
        style={{ mixBlendMode: "multiply" }}
      />

      <div style={{ ...SIDE_LABEL_STYLE, right: "16px" }}>Reel After</div>

      <div className="pointer-events-none absolute bottom-4 right-4 z-30">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[rgba(24,17,12,0.56)] px-3 py-1.5 text-[11px] font-medium text-[#E6D5C4] shadow-[0_12px_30px_-16px_rgba(10,7,5,0.92)] backdrop-blur-md">
          {isGenerating ? (
            <Loader2 className="h-3.5 w-3.5 text-[#F0DDCD] animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-[#F0DDCD]" />
          )}
          {generationStatusMessage || "Preparing reel reveal"}
        </div>
      </div>
    </motion.div>
  );
}

function AfterPane({
  inputImageUrl,
  renderVideoUrl,
  isGenerating,
  generationStatusMessage,
  latestIncomingVideoUrlRef,
  onVideoUrlChange,
}: {
  inputImageUrl: string;
  renderVideoUrl: string | null;
  isGenerating: boolean;
  generationStatusMessage: string | null;
  latestIncomingVideoUrlRef: React.MutableRefObject<string | null>;
  onVideoUrlChange: (videoUrl: string | null) => void;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#111111]">
      <AnimatePresence mode="wait">
        {renderVideoUrl ? (
          <motion.div
            key="after-video"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0"
          >
            <video
              src={renderVideoUrl}
              controls
              autoPlay
              loop
              playsInline
              preload="auto"
              onLoadedData={(event) => {
                event.currentTarget.volume = 0.5;
                void event.currentTarget.play().catch(() => {});
              }}
              onError={() => {
                const latestIncomingUrl = latestIncomingVideoUrlRef.current;
                if (!latestIncomingUrl || latestIncomingUrl === renderVideoUrl) {
                  return;
                }
                onVideoUrlChange(latestIncomingUrl);
              }}
              className="h-full w-full object-cover"
            />
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0.85, filter: "blur(18px)" }}
              animate={{ opacity: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-0 bg-white/10"
            />
            <div style={{ ...SIDE_LABEL_STYLE, right: "16px" }}>Reel After</div>
          </motion.div>
        ) : (
          <ReelAfterPlaceholder
            key="after-placeholder"
            inputImageUrl={inputImageUrl}
            isGenerating={isGenerating}
            generationStatusMessage={generationStatusMessage}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Canvas({
  inputImageUrl,
  previewVideoUrl,
  generationStatusMessage,
  isGenerating,
}: CanvasProps) {
  const incomingVideoIdentity = useMemo(
    () => normalizeVideoIdentity(previewVideoUrl),
    [previewVideoUrl]
  );
  const latestIncomingVideoUrlRef = useRef<string | null>(previewVideoUrl);
  const [renderVideoUrl, setRenderVideoUrl] = useState<string | null>(previewVideoUrl);
  const [renderVideoIdentity, setRenderVideoIdentity] = useState<string | null>(
    () => normalizeVideoIdentity(previewVideoUrl)
  );

  useEffect(() => {
    latestIncomingVideoUrlRef.current = previewVideoUrl;
  }, [previewVideoUrl]);

  useEffect(() => {
    if (!previewVideoUrl) {
      setRenderVideoUrl(null);
      setRenderVideoIdentity(null);
      return;
    }

    const sameVideoIdentity = incomingVideoIdentity === renderVideoIdentity;
    if (sameVideoIdentity && renderVideoUrl) {
      return;
    }

    setRenderVideoUrl(previewVideoUrl);
    setRenderVideoIdentity(incomingVideoIdentity);
  }, [previewVideoUrl, incomingVideoIdentity, renderVideoIdentity, renderVideoUrl]);

  return (
    <div className="sticky top-4 space-y-3 self-start">
      <div className="rounded-[32px] bg-white p-3 shadow-[0_22px_60px_-28px_rgba(23,17,11,0.32)]">
        <div
          className="relative overflow-hidden rounded-[20px] bg-[#111111]"
          style={{ aspectRatio: "9 / 16" }}
        >
          {!inputImageUrl ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="rounded-full bg-white/8 p-4">
                <Play className="h-6 w-6 text-white/45" />
              </div>
              <p className="max-w-[220px] text-sm text-white/72">
                Upload or import a dish photo to build the before-and-after reel preview.
              </p>
            </div>
          ) : (
            <ReactCompareSlider
              className="h-full w-full"
              itemOne={<BeforePane inputImageUrl={inputImageUrl} />}
              itemTwo={
                <AfterPane
                  inputImageUrl={inputImageUrl}
                  renderVideoUrl={renderVideoUrl}
                  isGenerating={isGenerating}
                  generationStatusMessage={generationStatusMessage}
                  latestIncomingVideoUrlRef={latestIncomingVideoUrlRef}
                  onVideoUrlChange={(nextVideoUrl) => {
                    setRenderVideoUrl(nextVideoUrl);
                    setRenderVideoIdentity(normalizeVideoIdentity(nextVideoUrl));
                  }}
                />
              }
              handle={<ComparisonHandle />}
              defaultPosition={50}
              onlyHandleDraggable={true}
              keyboardIncrement="4%"
              transition="0.22s ease-out"
            />
          )}
        </div>
      </div>

      {/* ── Generation progress pill ── */}
      <AnimatePresence>
        {generationStatusMessage && !isGenerating && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary"
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            {generationStatusMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
