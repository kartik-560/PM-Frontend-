import React, { useState, useRef, useCallback, useEffect } from 'react';
import gsap from 'gsap';
import {
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  Trash2,
  Check,
  Sparkles,
  Loader2,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════
   Constants & types shared with RaiseIssueModal
   ═══════════════════════════════════════════════════ */
export const MAX_EVIDENCE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_EVIDENCE_FILES = 5;

const ALLOWED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp',
  'pdf', 'txt', 'doc', 'docx', 'xls', 'xlsx',
]);

export interface SelectedEvidenceFile {
  id: string;
  file: File;
  previewUrl?: string;
  error?: string;
}

export interface BasketballUploaderProps {
  evidenceFiles: SelectedEvidenceFile[];
  setEvidenceFiles: React.Dispatch<React.SetStateAction<SelectedEvidenceFile[]>>;
  setFormError: (msg: string | null) => void;
  isSubmitting?: boolean;
  maxFiles?: number;
  maxSizeMB?: number;
  accept?: string;
  acceptedTypesLabel?: string;
  label?: string;
  showHeader?: boolean;
  existingCount?: number;
}

/* ═══════════════════════════════════════════════════
   Helpers
   ═══════════════════════════════════════════════════ */
const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileCategory = (filename: string): 'image' | 'pdf' | 'doc' | 'sheet' | 'text' | 'other' => {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (['doc', 'docx'].includes(ext)) return 'doc';
  if (['xls', 'xlsx'].includes(ext)) return 'sheet';
  if (ext === 'txt') return 'text';
  return 'other';
};

/* ═══════════════════════════════════════════════════
   Net Thread Geometry (8 cords + 3 cross-weave arcs)
   Coordinate space: Hoop center at x=140, rim y=76, rim radius=28 (x: 112..168)
   ═══════════════════════════════════════════════════ */
const RIM_X = 140;
const RIM_Y = 76;
const RIM_RX = 28;
const NET_HEIGHT = 44;
const CORD_COUNT = 8;

interface NetPhysicsState {
  bulge: number; // outward mid-bulge (-4..12)
  stretch: number; // vertical stretch (0..12)
  whipX: number; // horizontal bottom-tip whip (-10..10)
  phase: number; // phase offset for strand wave
}

function buildFrontCordPath(index: number, state: NetPhysicsState): string {
  const t = index / (CORD_COUNT - 1); // 0..1 left to right
  const topX = RIM_X - RIM_RX + t * (RIM_RX * 2);
  const topY = RIM_Y + Math.sin(t * Math.PI) * 5; // follows front rim curve

  const taper = 0.46; // bottom opening narrower than rim
  const bottomSpread = RIM_RX * 2 * taper;
  const bottomBaseX = RIM_X - bottomSpread / 2 + t * bottomSpread;

  // Per-strand phase stagger so left/center/right threads ripple organically
  const strandBias = (t - 0.5) * 2; // -1..1
  const waveOffset = Math.sin(state.phase + t * Math.PI * 1.3) * (state.bulge * 0.25);

  const midX =
    (topX + bottomBaseX) / 2 +
    strandBias * state.bulge +
    state.whipX * 0.38 +
    waveOffset;
  const midY = topY + (NET_HEIGHT + state.stretch) * 0.52;

  const endX = bottomBaseX + state.whipX + strandBias * (state.bulge * 0.22);
  const endY = RIM_Y + NET_HEIGHT + state.stretch;

  return `M ${topX.toFixed(1)} ${topY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
}

function buildCrossWeavePath(rowRatio: number, state: NetPhysicsState): string {
  const widthAtRow = RIM_RX * 2 * (1 - rowRatio * 0.52) + state.bulge * (1.2 - Math.abs(rowRatio - 0.45));
  const centerX = RIM_X + state.whipX * (rowRatio * 0.85);
  const leftX = centerX - widthAtRow / 2;
  const rightX = centerX + widthAtRow / 2;
  const y = RIM_Y + 4 + (NET_HEIGHT + state.stretch) * rowRatio;
  const sagY = y + 5 + state.bulge * 0.25;
  return `M ${leftX.toFixed(1)} ${y.toFixed(1)} Q ${centerX.toFixed(1)} ${sagY.toFixed(1)} ${rightX.toFixed(1)} ${y.toFixed(1)}`;
}

/* ═══════════════════════════════════════════════════
   Main BasketballUploader Component
   ═══════════════════════════════════════════════════ */
export const BasketballUploader: React.FC<BasketballUploaderProps> = ({
  evidenceFiles,
  setEvidenceFiles,
  setFormError,
  isSubmitting = false,
  maxFiles = MAX_EVIDENCE_FILES,
  maxSizeMB = 5,
  accept = '.png,.jpg,.jpeg,.webp,.pdf,.txt,.doc,.docx,.xls,.xlsx,image/png,image/jpeg,image/webp,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  acceptedTypesLabel = 'PNG, JPG, WEBP, PDF, DOC, XLS, TXT',
  label = 'Proof Files / Images',
  showHeader = true,
  existingCount = 0,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isSwishing, setIsSwishing] = useState(false);
  const [shotCountBadge, setShotCountBadge] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const courtRef = useRef<HTMLDivElement | null>(null);
  const hoopGroupRef = useRef<HTMLDivElement | null>(null);
  const rimFrontRef = useRef<SVGGElement | null>(null);
  const rimBackRef = useRef<SVGGElement | null>(null);
  const shooterSquareRef = useRef<SVGRectElement | null>(null);
  const frontCordRefs = useRef<Array<SVGPathElement | null>>([]);
  const crossWeaveRefs = useRef<Array<SVGPathElement | null>>([]);
  const orbRefs = useRef<Array<HTMLDivElement | null>>([]);

  const netPhysicsRef = useRef<NetPhysicsState>({
    bulge: 0,
    stretch: 0,
    whipX: 0,
    phase: 0,
  });

  const gsapCtxRef = useRef<gsap.Context | null>(null);
  const breezeTweenRef = useRef<gsap.core.Tween | null>(null);
  const badgeTimerRef = useRef<number | null>(null);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Apply current net physics state directly to SVG path `d` attributes (60fps, zero React re-renders)
  const syncNetPaths = useCallback(() => {
    const s = netPhysicsRef.current;
    for (let i = 0; i < CORD_COUNT; i++) {
      const pathEl = frontCordRefs.current[i];
      if (pathEl) {
        pathEl.setAttribute('d', buildFrontCordPath(i, s));
      }
    }
    const rowRatios = [0.28, 0.56, 0.84];
    for (let r = 0; r < rowRatios.length; r++) {
      const arcEl = crossWeaveRefs.current[r];
      if (arcEl) {
        arcEl.setAttribute('d', buildCrossWeavePath(rowRatios[r], s));
      }
    }
  }, []);

  // Initialize GSAP context & initial net geometry; clean up all timelines/tweens on unmount
  useEffect(() => {
    syncNetPaths();
    gsapCtxRef.current = gsap.context(() => {}, courtRef);
    return () => {
      breezeTweenRef.current?.kill();
      gsapCtxRef.current?.revert();
      if (badgeTimerRef.current) {
        window.clearTimeout(badgeTimerRef.current);
      }
    };
  }, [syncNetPaths]);

  // Subtle net breeze sway on drag-over
  useEffect(() => {
    breezeTweenRef.current?.kill();
    if (isDragging && !reducedMotion && !isSwishing) {
      breezeTweenRef.current = gsap.to(netPhysicsRef.current, {
        whipX: 2.2,
        bulge: 1.2,
        duration: 0.75,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        onUpdate: syncNetPaths,
      });
    } else if (!isSwishing) {
      gsap.to(netPhysicsRef.current, {
        whipX: 0,
        bulge: 0,
        stretch: 0,
        duration: 0.3,
        ease: 'power2.out',
        onUpdate: syncNetPaths,
      });
    }
  }, [isDragging, reducedMotion, isSwishing, syncNetPaths]);

  // ──────────── File Validation & Addition (Preserved Exact Logic) ────────────
  const validateAndAddFiles = useCallback(
    (incomingFiles: FileList | File[]) => {
      setFormError(null);
      const filesArray = Array.from(incomingFiles);
      const newItems: SelectedEvidenceFile[] = [];

      const maxBytes = maxSizeMB * 1024 * 1024;
      if (existingCount + evidenceFiles.length + filesArray.length > maxFiles) {
        setFormError(
          `You can attach a maximum of ${maxFiles} files. Please select fewer attachments.`
        );
        return false;
      }

      for (const file of filesArray) {
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        let error: string | undefined;

        if (!ALLOWED_EXTENSIONS.has(ext)) {
          error = `.${ext || 'unknown'} format not supported. Supported: ${acceptedTypesLabel}.`;
        } else if (file.size > maxBytes) {
          error = `Exceeds ${maxSizeMB} MB limit (${formatFileSize(file.size)}).`;
        }

        const isDuplicate = evidenceFiles.some(
          (existing) => existing.file.name === file.name && existing.file.size === file.size
        );
        if (isDuplicate) continue;

        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;

        newItems.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          file,
          previewUrl,
          error,
        });
      }

      if (newItems.length > 0) {
        setEvidenceFiles((prev) => [...prev, ...newItems]);
      }
      return true;
    },
    [evidenceFiles, setEvidenceFiles, setFormError, maxFiles, maxSizeMB, acceptedTypesLabel, existingCount]
  );

  // ──────────── GSAP Swish Choreography (Up to 3 Staggered Shots) ────────────
  const playSwishSequence = useCallback(
    (fileCount: number, launchOffsetX = 0) => {
      if (reducedMotion || fileCount <= 0) {
        setShotCountBadge(fileCount);
        if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = window.setTimeout(() => setShotCountBadge(null), 900);
        return;
      }

      breezeTweenRef.current?.kill();
      setIsSwishing(true);
      const shots = Math.min(3, fileCount);

      gsapCtxRef.current?.add(() => {
        const master = gsap.timeline({
          onComplete: () => {
            setIsSwishing(false);
          },
        });

        for (let idx = 0; idx < shots; idx++) {
          const orb = orbRefs.current[idx];
          if (!orb) continue;

          const startOffset = idx * 0.14;
          const startX = Math.max(-80, Math.min(80, launchOffsetX + (idx - (shots - 1) / 2) * 18));

          const shotTl = gsap.timeline();

          // Reset orb at bottom launch position
          shotTl.set(orb, {
            opacity: 0,
            x: startX,
            y: 92,
            scale: 1.05,
            rotation: 0,
          });

          // 1. Parabolic ascent above the backboard
          shotTl.to(orb, {
            opacity: 1,
            x: startX * 0.3,
            y: -48,
            scale: 0.88,
            rotation: 190,
            duration: 0.28,
            ease: 'power2.out',
          });

          // 2. Drop cleanly into the center of the rim (Layer 3 behind Layer 4 front rim)
          shotTl.to(orb, {
            x: 0,
            y: 0,
            scale: 0.72,
            rotation: 360,
            duration: 0.18,
            ease: 'power2.in',
          });

          // 3. Rim micro-recoil + Backboard shooter's square glow pulse
          if (rimFrontRef.current && rimBackRef.current) {
            shotTl.to(
              [rimFrontRef.current, rimBackRef.current],
              {
                y: 2,
                duration: 0.08,
                ease: 'power2.out',
              },
              '-=0.04'
            );
            shotTl.to([rimFrontRef.current, rimBackRef.current], {
              y: 0,
              duration: 0.42,
              ease: 'elastic.out(1, 0.4)',
            });
          }

          if (shooterSquareRef.current) {
            shotTl.to(
              shooterSquareRef.current,
              {
                stroke: '#D49446',
                strokeOpacity: 1,
                duration: 0.1,
              },
              '<'
            );
            shotTl.to(shooterSquareRef.current, {
              stroke: '#D84326',
              strokeOpacity: 0.75,
              duration: 0.45,
            });
          }

          // 4. Net Thread Swish Physics: Entry -> Pass-through -> Elastic Settle
          shotTl.to(
            netPhysicsRef.current,
            {
              bulge: 9.5,
              stretch: 4.5,
              phase: 1.2,
              duration: 0.14,
              ease: 'power2.out',
              onUpdate: syncNetPaths,
            },
            '-=0.45'
          );

          shotTl.to(
            netPhysicsRef.current,
            {
              bulge: 4.5,
              stretch: 9.5,
              whipX: idx % 2 === 0 ? 7.5 : -7.5,
              phase: 2.8,
              duration: 0.18,
              ease: 'power1.inOut',
              onUpdate: syncNetPaths,
            },
            '-=0.31'
          );

          shotTl.to(
            netPhysicsRef.current,
            {
              bulge: 0,
              stretch: 0,
              whipX: 0,
              phase: 0,
              duration: 0.63,
              ease: 'elastic.out(1.1, 0.35)',
              onUpdate: syncNetPaths,
            },
            '-=0.13'
          );

          // 5. Orb exits through the bottom of the net and fades cleanly
          shotTl.to(
            orb,
            {
              y: 56,
              scale: 0.56,
              opacity: 0,
              rotation: 460,
              duration: 0.24,
              ease: 'power2.in',
            },
            '-=0.78'
          );

          master.add(shotTl, startOffset);
        }
      });

      setShotCountBadge(fileCount);
      if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
      badgeTimerRef.current = window.setTimeout(() => setShotCountBadge(null), 1300);
    },
    [reducedMotion, syncNetPaths]
  );

  // ──────────── Drag & Drop / Browse Handlers ────────────
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = courtRef.current?.getBoundingClientRect();
    if (rect) {
      const { clientX, clientY } = e;
      if (
        clientX <= rect.left ||
        clientX >= rect.right ||
        clientY <= rect.top ||
        clientY >= rect.bottom
      ) {
        setIsDragging(false);
      }
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const files = Array.from(e.dataTransfer.files);
        let offsetX = 0;
        if (courtRef.current) {
          const rect = courtRef.current.getBoundingClientRect();
          offsetX = e.clientX - (rect.left + rect.width / 2);
        }
        const ok = validateAndAddFiles(files);
        if (ok) {
          playSwishSequence(files.length, offsetX);
        }
      }
    },
    [validateAndAddFiles, playSwishSequence]
  );

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        const files = Array.from(e.target.files);
        const ok = validateAndAddFiles(files);
        if (ok) {
          playSwishSequence(files.length, 0);
        }
        e.target.value = '';
      }
    },
    [validateAndAddFiles, playSwishSequence]
  );

  const handleCourtClick = useCallback(() => {
    if (isSubmitting) return;
    fileInputRef.current?.click();
  }, [isSubmitting]);

  const handleRemoveFile = useCallback(
    (id: string) => {
      setEvidenceFiles((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target?.previewUrl) {
          URL.revokeObjectURL(target.previewUrl);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [setEvidenceFiles]
  );

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      evidenceFiles.forEach((ef) => {
        if (ef.previewUrl) URL.revokeObjectURL(ef.previewUrl);
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      {/* Header with High-Contrast Label & File Count */}
      {showHeader && (
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-xs font-semibold text-ink">
            {label} <span className="text-muted font-normal">(Optional)</span>
          </label>
          <span className="text-[11px] text-muted font-medium tabular-nums">
            {existingCount + evidenceFiles.length} of {maxFiles} files
          </span>
        </div>
      )}

      {/* Hidden native input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={accept}
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Obsidian-Plum Recessed Dropzone Stage */}
      <div
        ref={courtRef}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={handleCourtClick}
        role="button"
        tabIndex={0}
        aria-label="Upload evidence files — drag and shoot into basketball hoop or click to browse"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCourtClick();
          }
        }}
        className={`relative p-5 rounded-2xl border-2 border-dashed transition-all duration-300 cursor-pointer text-center flex flex-col items-center justify-center gap-2 overflow-hidden select-none bg-surface-subtle/90 ${
          isDragging
            ? 'border-brand shadow-[0_0_28px_rgba(168,36,91,0.28)]'
            : shotCountBadge !== null
            ? 'border-[#D49446]/80 shadow-[0_0_22px_rgba(212,148,70,0.2)]'
            : 'border-line hover:border-brand/60'
        }`}
        style={{ minHeight: '220px' }}
      >
        {/* Ambient Radial Spotlight (#4B0E3A, #A8245B, #D49446 fading into #120E15) */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: isDragging ? 1 : 0.72,
            background: isDragging
              ? 'radial-gradient(circle at 50% 34%, rgba(168,36,91,0.26) 0%, rgba(212,148,70,0.16) 30%, rgba(75,14,58,0.22) 55%, rgba(18,14,21,0) 80%)'
              : 'radial-gradient(circle at 50% 34%, rgba(75,14,58,0.22) 0%, rgba(168,36,91,0.16) 32%, rgba(212,148,70,0.12) 52%, rgba(18,14,21,0) 78%)',
          }}
        />

        {/* Subtle Perspective Court Arc Lines (6-8% opacity) */}
        <svg
          className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-24 opacity-[0.07]"
          viewBox="0 0 400 100"
          preserveAspectRatio="none"
        >
          <path d="M 35 100 A 165 82 0 0 1 365 100" fill="none" stroke="#D49446" strokeWidth="1.5" />
          <path d="M 110 100 L 145 36 L 255 36 L 290 100" fill="none" stroke="#9F92A6" strokeWidth="1.2" />
          <circle cx="200" cy="36" r="24" fill="none" stroke="#9F92A6" strokeWidth="1.2" />
        </svg>

        {/* Centered 3D Hoop Stage with True Z-Index Layering */}
        <div
          ref={hoopGroupRef}
          className={`relative w-[280px] h-[126px] flex items-center justify-center transition-transform duration-300 ${
            isDragging ? 'scale-[1.03]' : 'scale-100'
          }`}
        >
          {/* Halo on drag-over */}
          {isDragging && (
            <div
              className="pointer-events-none absolute w-24 h-10 rounded-full blur-md animate-pulse"
              style={{
                top: '62px',
                background: 'radial-gradient(circle, rgba(212,148,70,0.45), rgba(168,36,91,0.25))',
              }}
            />
          )}

          {/* LAYER 1 (z-1): Frosted Acrylic Backboard & Wall Bracket */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-[1]"
            viewBox="0 0 280 126"
          >
            <defs>
              <linearGradient id="crest-bracket-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4A3D54" />
                <stop offset="100%" stopColor="#1E1724" />
              </linearGradient>
              <linearGradient id="crest-glass-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="rgba(245,241,244,0.14)" />
                <stop offset="45%" stopColor="rgba(43,32,51,0.68)" />
                <stop offset="100%" stopColor="rgba(18,14,21,0.88)" />
              </linearGradient>
              <filter id="crest-board-shadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.55" />
              </filter>
            </defs>

            {/* Wall bracket */}
            <rect x="132" y="4" width="16" height="16" rx="3" fill="url(#crest-bracket-grad)" />

            {/* Frosted Obsidian-Glass Backboard */}
            <g filter="url(#crest-board-shadow)">
              <rect
                x="88"
                y="14"
                width="104"
                height="66"
                rx="8"
                fill="url(#crest-glass-grad)"
                stroke="rgba(245,241,244,0.22)"
                strokeWidth="1"
              />
              {/* Specular top-left highlight */}
              <path
                d="M 96 18 L 184 18"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1"
                strokeLinecap="round"
              />
              {/* Inner shooter's square */}
              <rect
                ref={shooterSquareRef}
                x="118"
                y="38"
                width="44"
                height="30"
                rx="3"
                fill="rgba(216,67,38,0.06)"
                stroke="#D84326"
                strokeOpacity="0.75"
                strokeWidth="1.75"
              />
            </g>
          </svg>

          {/* LAYER 2 (z-2): Back Half of Rim + Rear Net Strands */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-[2]"
            viewBox="0 0 280 126"
          >
            <defs>
              <linearGradient id="crest-rim-back" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#8F2616" />
                <stop offset="50%" stopColor="#D84326" />
                <stop offset="100%" stopColor="#8F2616" />
              </linearGradient>
            </defs>

            {/* Rear net mesh strands */}
            <g stroke="rgba(245, 241, 244, 0.28)" strokeWidth="1" fill="none">
              <path d="M 116 74 Q 121 96 128 118" />
              <path d="M 126 72 Q 130 96 134 118" />
              <path d="M 140 71 Q 140 96 140 118" />
              <path d="M 154 72 Q 150 96 146 118" />
              <path d="M 164 74 Q 159 96 152 118" />
            </g>

            {/* Upper / rear half of the metallic torus rim */}
            <g ref={rimBackRef}>
              <rect x="135" y="67" width="10" height="6" rx="1.5" fill="#7D2014" />
              <path
                d="M 112 76 A 28 7 0 0 1 168 76"
                fill="none"
                stroke="url(#crest-rim-back)"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </g>
          </svg>

          {/* LAYER 3 (z-3): Middle Projectile — Soft 3D Basketball Orbs */}
          <div className="absolute inset-0 pointer-events-none z-[3] flex items-center justify-center">
            {[0, 1, 2].map((orbIdx) => (
              <div
                key={orbIdx}
                ref={(el) => {
                  orbRefs.current[orbIdx] = el;
                }}
                style={{ opacity: 0, top: '56px' }}
                className="absolute w-9 h-9 rounded-full"
              >
                <svg viewBox="0 0 40 40" className="w-full h-full drop-shadow-[0_4px_10px_rgba(216,67,38,0.45)]">
                  <defs>
                    <radialGradient id={`crest-ball-${orbIdx}`} cx="34%" cy="30%" r="68%">
                      <stop offset="0%" stopColor="#E8A864" />
                      <stop offset="48%" stopColor="#D84326" />
                      <stop offset="100%" stopColor="#4B0E3A" />
                    </radialGradient>
                  </defs>
                  <circle cx="20" cy="20" r="18" fill={`url(#crest-ball-${orbIdx})`} />
                  {/* Curved basketball seam lines */}
                  <path
                    d="M 2 20 Q 20 15 38 20"
                    fill="none"
                    stroke="rgba(18,14,21,0.55)"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M 20 2 Q 15 20 20 38"
                    fill="none"
                    stroke="rgba(18,14,21,0.55)"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M 8 6 Q 16 20 8 34"
                    fill="none"
                    stroke="rgba(18,14,21,0.45)"
                    strokeWidth="1.1"
                  />
                  <path
                    d="M 32 6 Q 24 20 32 34"
                    fill="none"
                    stroke="rgba(18,14,21,0.45)"
                    strokeWidth="1.1"
                  />
                </svg>
              </div>
            ))}
          </div>

          {/* LAYER 4 (z-4): Front Half of Rim + Interactive Front Net Threads */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-[4]"
            viewBox="0 0 280 126"
          >
            <defs>
              <linearGradient id="crest-rim-front" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#C8223A" />
                <stop offset="50%" stopColor="#F4A261" />
                <stop offset="100%" stopColor="#D84326" />
              </linearGradient>
            </defs>

            {/* Front dynamic Bezier net cords (8 vertical cords) */}
            <g stroke="rgba(245, 241, 244, 0.78)" strokeWidth="1.15" fill="none" strokeLinecap="round">
              {Array.from({ length: CORD_COUNT }).map((_, i) => (
                <path
                  key={`cord-${i}`}
                  ref={(el) => {
                    frontCordRefs.current[i] = el;
                  }}
                  d={buildFrontCordPath(i, netPhysicsRef.current)}
                />
              ))}
            </g>

            {/* Front horizontal cross-weave arcs */}
            <g stroke="rgba(245, 241, 244, 0.52)" strokeWidth="1" fill="none" strokeLinecap="round">
              {[0.28, 0.56, 0.84].map((ratio, idx) => (
                <path
                  key={`weave-${idx}`}
                  ref={(el) => {
                    crossWeaveRefs.current[idx] = el;
                  }}
                  d={buildCrossWeavePath(ratio, netPhysicsRef.current)}
                />
              ))}
            </g>

            {/* Front half of 3D metallic rim with specular highlight */}
            <g ref={rimFrontRef}>
              <path
                d="M 112 76 A 28 7 0 0 0 168 76"
                fill="none"
                stroke="url(#crest-rim-front)"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <path
                d="M 117 78.5 A 24 5 0 0 0 163 78.5"
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            </g>
          </svg>

          {/* Swish Toast Pill */}
          {shotCountBadge !== null && (
            <div className="absolute -bottom-1 z-[5] px-3 py-1 rounded-full bg-surface/95 border border-[#D49446]/50 shadow-lg flex items-center gap-1.5 text-[11px] font-bold text-ink animate-in fade-in zoom-in-95 duration-150">
              <Sparkles className="w-3.5 h-3.5 text-[#D49446]" />
              <span>Swish! +{shotCountBadge} {shotCountBadge === 1 ? 'file' : 'files'}</span>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            </div>
          )}
        </div>

        {/* Typography Prompt */}
        <div className="relative z-[5] space-y-1 max-w-md">
          <p className="text-xs sm:text-sm text-ink font-medium">
            Drag files to shoot into hoop, or{' '}
            <span className="text-accent hover:text-brand-hover underline-offset-4 hover:underline font-semibold">
              Browse Files
            </span>
          </p>
          <p className="text-[11px] text-muted">
            Supports{' '}
            <span className="text-ink/80 font-medium">{acceptedTypesLabel}</span>{' '}
            &bull; Max <span className="tabular-nums text-ink/80 font-medium">{maxSizeMB} MB</span> each &bull; Up to{' '}
            <span className="tabular-nums text-ink/80 font-medium">{maxFiles} files</span>
          </p>
        </div>
      </div>

      {/* Upload Progress Indicator during Form Submission */}
      {isSubmitting && evidenceFiles.length > 0 && (
        <div className="mt-3 p-3 rounded-xl crest-surface border-[#A8245B]/45 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              Uploading {evidenceFiles.length} evidence attachment{evidenceFiles.length > 1 ? 's' : ''}...
            </span>
            <span className="text-[11px] font-bold text-accent">Syncing</span>
          </div>
          <div className="w-full h-1.5 bg-surface-subtle rounded-full overflow-hidden border border-line">
            <div
              className="h-full animate-pulse rounded-full w-4/5"
              style={{ background: 'linear-gradient(90deg, #A8245B 0%, #D49446 100%)' }}
            />
          </div>
        </div>
      )}

      {/* Attached Files List */}
      {evidenceFiles.length > 0 && (
        <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-1">
          {evidenceFiles.map((item) => {
            const category = getFileCategory(item.file.name);
            return (
              <div
                key={item.id}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors ${
                  item.error
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                    : 'bg-surface border-line text-ink'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt="preview"
                      className="w-10 h-10 rounded-lg object-cover border border-line shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-surface-subtle border border-line flex items-center justify-center shrink-0 text-muted">
                      {category === 'pdf' && <FileText className="w-5 h-5 text-rose-400" />}
                      {category === 'sheet' && (
                        <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                      )}
                      {category === 'doc' && <FileText className="w-5 h-5 text-sky-400" />}
                      {category === 'text' && <FileText className="w-5 h-5 text-muted" />}
                      {category === 'image' && <FileImage className="w-5 h-5 text-purple-400" />}
                      {category === 'other' && <FileIcon className="w-5 h-5 text-muted" />}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-xs text-ink truncate">{item.file.name}</p>
                    <div className="flex items-center gap-2 text-[11px] text-muted tabular-nums">
                      <span>{formatFileSize(item.file.size)}</span>
                      <span>&bull;</span>
                      <span className="uppercase text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-surface-subtle border border-line text-muted">
                        {category}
                      </span>
                    </div>
                    {item.error && (
                      <p className="text-[11px] text-rose-400 font-medium mt-0.5">{item.error}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveFile(item.id)}
                  disabled={isSubmitting}
                  className="p-1.5 text-muted hover:text-rose-300 rounded-lg hover:bg-rose-500/15 min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                  title="Remove attachment"
                  aria-label={`Remove ${item.file.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
