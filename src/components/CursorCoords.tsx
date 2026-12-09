import { useEffect, useState } from 'react';

/**
 * Leitura discreta das coordenadas do cursor em estilo crosshair de visão computacional.
 * Exibida apenas em desktop, sem interferir na interação.
 */
export function CursorCoords() {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      setCoords({ x: Math.round(e.clientX), y: Math.round(e.clientY) });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const fmt = (n: number) => String(Math.max(0, n)).padStart(4, '0');

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none hidden select-none items-center gap-3 font-mono text-[11px] tracking-[0.12em] tabular-nums text-on-surface-muted/75 md:flex"
    >
      <span>X:{coords ? fmt(coords.x) : '0000'}</span>
      <span>Y:{coords ? fmt(coords.y) : '0000'}</span>
    </div>
  );
}
