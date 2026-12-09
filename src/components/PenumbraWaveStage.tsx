import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Folder } from 'lucide-react';

const SVG_W = 1200;
const SVG_H = 520;
const LINE_COUNT = 46;
const GUIDE_T = 0.22;

interface Checkpoint {
  index: string;
  keyword: string;
  u: number;
}

const CHECKPOINTS: Checkpoint[] = [
  { index: '01', keyword: 'AUDITE', u: 0.18 },
  { index: '02', keyword: 'LIMPE', u: 0.4 },
  { index: '03', keyword: 'DIVIDA', u: 0.62 },
  { index: '04', keyword: 'SEM NUVEM', u: 0.82 },
];

function getActiveCheckpoint(u: number): Checkpoint {
  if (u < 0.3) return CHECKPOINTS[0];
  if (u < 0.52) return CHECKPOINTS[1];
  if (u < 0.72) return CHECKPOINTS[2];
  return CHECKPOINTS[3];
}

/** PRNG determinístico simples (seed 3, equivalente ao gerar_ondas.py) */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeWaveY(u: number, t: number, fase: number): number {
  const base = SVG_H * (0.45 + 0.5 * t);
  const amp = 20 + 90 * Math.pow(Math.sin(Math.PI * t), 1.4);
  const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 1.2);
  return (
    base -
    amp * env * Math.sin(u * 5.2 + fase) -
    60 * (1 - t) * Math.exp(-Math.pow(u - 0.62, 2) / 0.05)
  );
}

/**
 * Assinatura visual Penumbra adaptada:
 * - Ondas SVG herdando a cor do tema (creme no claro, grafite no escuro)
 * - Ícone FOLDER sem borda substituindo a esfera, com tooltip no hover
 * - Clique: caminha pelas ondas passando pelos 4 checkpoints (AUDITE, LIMPE, DIVIDA, SEM NUVEM)
 * - Arrasto: desliza pelas ondas revelando a palavra-chave do checkpoint sem caixa/card
 */
export function PenumbraWaveStage() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startClientX: number;
    startU: number;
    moved: boolean;
  }>({ active: false, startClientX: 0, startU: 0.18, moved: false });

  const [u, setU] = useState(0.18);
  const [isWalking, setIsWalking] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [walkStep, setWalkStep] = useState(0);

  const { paths, guideFase } = useMemo(() => {
    const rand = mulberry32(3);
    const list: { d: string; opacity: number }[] = [];
    let gFase = GUIDE_T * 2.4;

    for (let i = 0; i < LINE_COUNT; i++) {
      const t = i / (LINE_COUNT - 1);
      const fase = t * 2.4 + (rand() * 0.1 - 0.05);
      if (Math.abs(t - GUIDE_T) < 0.015) {
        gFase = fase;
      }
      const pts: string[] = [];
      for (let x = 0; x <= SVG_W; x += 12) {
        const uu = x / SVG_W;
        const y = computeWaveY(uu, t, fase);
        pts.push(`${x},${y.toFixed(1)}`);
      }
      const opacity = 0.12 + 0.5 * Math.sin(Math.PI * t);
      list.push({ d: `M${pts.join(' L')}`, opacity: Number(opacity.toFixed(2)) });
    }
    return { paths: list, guideFase: gFase };
  }, []);

  const stopWalk = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setIsWalking(false);
  }, []);

  useEffect(() => () => stopWalk(), [stopWalk]);

  const startWaveWalk = useCallback(() => {
    stopWalk();
    setIsWalking(true);
    setRevealed(true);
    const startVal = u;
    const targetVal = startVal > 0.55 ? 0.16 : 0.82;
    const duration = 3400;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;

      const nextU = startVal + (targetVal - startVal) * eased;
      setU(nextU);
      setWalkStep(Math.sin(progress * Math.PI * 12));

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        setWalkStep(0);
        setIsWalking(false);
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);
  }, [stopWalk, u]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    stopWalk();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startClientX: e.clientX,
      startU: u,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || !stageRef.current) return;

    const dx = e.clientX - drag.startClientX;
    if (Math.abs(dx) > 6) {
      drag.moved = true;
      setRevealed(true);
    }

    const rect = stageRef.current.getBoundingClientRect();
    const deltaU = dx / Math.max(rect.width, 1);
    const clamped = Math.max(0.1, Math.min(0.88, drag.startU + deltaU));
    setU(clamped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasDrag = drag.moved;
    drag.active = false;
    setIsDragging(false);

    if (!wasDrag) {
      startWaveWalk();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stopWalk();
      setU((prev) => Math.min(0.88, prev + 0.08));
      setRevealed(true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stopWalk();
      setU((prev) => Math.max(0.1, prev - 0.08));
      setRevealed(true);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startWaveWalk();
    }
  };

  // Posição e inclinação sobre a onda
  const y = computeWaveY(u, GUIDE_T, guideFase);
  const yNext = computeWaveY(Math.min(1, u + 0.01), GUIDE_T, guideFase);
  const slopeRad = Math.atan2(yNext - y, SVG_W * 0.01);
  const slopeDeg = (slopeRad * 180) / Math.PI;

  const leftPct = `${(u * 100).toFixed(2)}%`;
  const topPct = `${((y / SVG_H) * 100).toFixed(2)}%`;
  const bobPx = isWalking ? Math.abs(walkStep) * -8 : 0;

  const checkpoint = getActiveCheckpoint(u);
  // Quando perto da borda direita, inverte o texto para a esquerda do Folder para manter 100% de legibilidade
  const placeLeft = u > 0.62;

  return (
    <div
      ref={stageRef}
      className="relative h-[300px] w-full select-none overflow-hidden sm:h-[340px] md:h-[380px]"
    >
      {/* Ondas Penumbra herdando a cor do tema */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full text-on-surface-strong opacity-45 dark:opacity-75"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
      >
        {paths.map((p, idx) => (
          <path
            key={idx}
            d={p.d}
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            opacity={p.opacity}
          />
        ))}
      </svg>

      {/* Folder sem borda + palavra-chave do checkpoint sem caixa */}
      <div
        className={`absolute z-10 flex items-center ${placeLeft ? 'flex-row-reverse' : 'flex-row'}`}
        style={{
          left: leftPct,
          top: topPct,
          transform: `translate(-50%, calc(-58% + ${bobPx}px))`,
          transition: isDragging ? 'none' : 'transform 120ms ease-out',
        }}
      >
        {/* Botão Folder sem borda + tooltip no hover */}
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
          aria-label="Ícone de pasta nas ondas: clique para caminhar ou arraste pelos checkpoints"
          title="Clique para caminhar · Arraste pelos checkpoints"
          style={{
            transform: `rotate(${(slopeDeg * 0.65).toFixed(1)}deg)`,
          }}
          className={`group relative flex h-[132px] w-[132px] shrink-0 touch-none items-center justify-center rounded-full border-0 transition-colors duration-200 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d4a017] sm:h-[160px] sm:w-[160px] md:h-[184px] md:w-[184px] ${
            isDragging
              ? 'cursor-grabbing bg-[#e0ab16]/90 text-[#151514]'
              : 'cursor-grab bg-on-surface-strong/[0.08] text-on-surface-strong hover:bg-[#e0ab16]/90 hover:text-[#151514] dark:bg-[#222220]/75'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full backdrop-blur-md"
            style={{
              boxShadow:
                'inset 0 1.5px 0 rgba(255,255,255,0.3), inset 0 -1.5px 4px rgba(0,0,0,0.12)',
            }}
          />
          <Folder
            className="relative z-10 h-16 w-16 transition-transform duration-200 group-hover:scale-105 sm:h-20 sm:w-20 md:h-24 md:w-24"
            strokeWidth={1.35}
          />

          {/* Mira / Bounding Box YOLO [ folder 0.99 ] que trava no hover, foco ou arrasto */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-3 transition-opacity duration-150 ${
              isDragging
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
            }`}
          >
            {/* 4 cantos de mira de detecção */}
            <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l-2 border-t-2 border-[#d4a017]" />
            <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r-2 border-t-2 border-[#d4a017]" />
            <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b-2 border-l-2 border-[#d4a017]" />
            <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b-2 border-r-2 border-[#d4a017]" />

            {/* Etiqueta de classe YOLO no canto superior esquerdo da mira */}
            <span className="absolute -top-6 left-0 whitespace-nowrap bg-[#d4a017] px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tracking-wider tabular-nums text-[#151514]">
              [ folder {isDragging ? '1.00' : '0.99'} ]
            </span>
          </span>

          {/* Tooltip discreta só no hover / foco */}
          <span
            role="tooltip"
            className="pointer-events-none invisible absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--surface)] px-3 py-1 font-mono text-[10px] font-medium text-on-surface-strong opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100"
          >
            Clique ou arraste
          </span>
        </button>

        {/* Palavra-chave do checkpoint SEM CAIXA, na mesma fonte de DATASET SCANNER */}
        <div
          aria-live="polite"
          className={`pointer-events-none relative transition-all duration-300 ease-out ${
            placeLeft ? 'mr-5 text-right' : 'ml-5 text-left'
          } ${
            revealed
              ? 'translate-x-0 opacity-100'
              : placeLeft
                ? 'translate-x-8 opacity-0'
                : '-translate-x-8 opacity-0'
          }`}
        >
          {/* Véu difuso invisível (sem caixa/borda) apenas para garantir contraste sobre as ondas */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-6 -inset-y-3 -z-10 rounded-full bg-[var(--bg)]/85 blur-xl"
          />
          <span
            key={checkpoint.keyword}
            className="block whitespace-nowrap font-display text-[clamp(2rem,4.6vw,4.2rem)] font-bold uppercase leading-none tracking-tight text-on-surface-strong"
          >
            {checkpoint.keyword}
          </span>
        </div>
      </div>
    </div>
  );
}
