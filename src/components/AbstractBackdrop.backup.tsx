/**
 * Backup do componente AbstractBackdrop (focos de iluminação e gradientes suaves).
 * Para reativar: substitua src/components/AbstractBackdrop.tsx por este arquivo.
 */
export function AbstractBackdropBackup() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute -left-40 top-1/3 h-[560px] w-[560px] rounded-full opacity-35 blur-[140px] dark:opacity-15"
        style={{
          background:
            'radial-gradient(circle, #ffffff 0%, #e2e2de 55%, transparent 100%)',
        }}
      />
      <div
        className="absolute -right-32 bottom-12 h-[480px] w-[480px] rounded-full opacity-25 blur-[140px] dark:opacity-15"
        style={{
          background:
            'radial-gradient(circle, #cfcfca 0%, #e2e2de 55%, transparent 100%)',
        }}
      />
    </div>
  );
}
