interface StackCell {
  col: number; // Coluna modular (0..7)
  row: number; // Camada de empilhamento a partir da base (0..5)
  delay: number; // Atraso em segundos para criar sensação de empilhamento
  shade?: 'base' | 'deep' | 'outlined';
}

const CELL_SIZE = 54;
const CELL_GAP = 6;
const STEP = CELL_SIZE + CELL_GAP;
const CYCLE_DURATION = 6.8;

/**
 * Grid modular 1×1 (quadrados exatos) caindo rapidamente e empilhando
 * em colunas atrás do texto até o começo do padding do carrossel.
 * - Modo claro: cinza arquitetônico
 * - Modo escuro: mantém o tom sutil original
 */
const STACK_CELLS: StackCell[] = [
  // Coluna 0
  { col: 0, row: 0, delay: 0.0, shade: 'base' },
  { col: 0, row: 1, delay: 0.45, shade: 'deep' },
  { col: 0, row: 2, delay: 0.95, shade: 'outlined' },
  { col: 0, row: 3, delay: 1.5, shade: 'base' },

  // Coluna 1
  { col: 1, row: 0, delay: 0.2, shade: 'deep' },
  { col: 1, row: 1, delay: 0.7, shade: 'base' },
  { col: 1, row: 2, delay: 1.25, shade: 'base' },

  // Coluna 2
  { col: 2, row: 0, delay: 0.1, shade: 'base' },
  { col: 2, row: 1, delay: 0.6, shade: 'outlined' },
  { col: 2, row: 2, delay: 1.1, shade: 'deep' },
  { col: 2, row: 3, delay: 1.65, shade: 'base' },
  { col: 2, row: 4, delay: 2.15, shade: 'outlined' },

  // Coluna 3
  { col: 3, row: 0, delay: 0.35, shade: 'base' },
  { col: 3, row: 1, delay: 0.85, shade: 'deep' },
  { col: 3, row: 2, delay: 1.4, shade: 'base' },

  // Coluna 4
  { col: 4, row: 0, delay: 0.15, shade: 'outlined' },
  { col: 4, row: 1, delay: 0.65, shade: 'base' },
  { col: 4, row: 2, delay: 1.15, shade: 'deep' },
  { col: 4, row: 3, delay: 1.7, shade: 'base' },

  // Coluna 5
  { col: 5, row: 0, delay: 0.3, shade: 'deep' },
  { col: 5, row: 1, delay: 0.8, shade: 'base' },
  { col: 5, row: 2, delay: 1.35, shade: 'outlined' },
  { col: 5, row: 3, delay: 1.85, shade: 'base' },
  { col: 5, row: 4, delay: 2.35, shade: 'deep' },

  // Coluna 6
  { col: 6, row: 0, delay: 0.25, shade: 'base' },
  { col: 6, row: 1, delay: 0.75, shade: 'deep' },
  { col: 6, row: 2, delay: 1.3, shade: 'base' },

  // Coluna 7
  { col: 7, row: 0, delay: 0.4, shade: 'outlined' },
  { col: 7, row: 1, delay: 0.9, shade: 'base' },
  { col: 7, row: 2, delay: 1.45, shade: 'deep' },
];

export function FallingGridBlocks() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      {STACK_CELLS.map((cell, i) => {
        const toneClass =
          cell.shade === 'outlined'
            ? 'border border-[#8c8c88]/45 bg-transparent dark:border-on-surface-strong/[0.12]'
            : cell.shade === 'deep'
              ? 'bg-[#8f8f8b]/30 dark:bg-on-surface-strong/[0.08]'
              : 'bg-[#a8a8a3]/34 dark:bg-on-surface-strong/[0.055]';

        return (
          <span
            key={i}
            className={`animate-grid-stack absolute block aspect-square ${toneClass}`}
            style={{
              left: `${cell.col * STEP + 24}px`,
              bottom: `${cell.row * STEP + 24}px`,
              width: `${CELL_SIZE}px`,
              height: `${CELL_SIZE}px`,
              animationDuration: `${CYCLE_DURATION}s`,
              animationDelay: `${-CYCLE_DURATION + cell.delay}s`,
            }}
          />
        );
      })}
    </div>
  );
}
