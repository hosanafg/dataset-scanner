/**
 * Gradientes abstratos suaves de fundo usando apenas a paleta oficial (#8ecae6, #219ebc, #023047).
 */
export function AbstractBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Gradiente radial principal */}
      <div
        className="absolute -left-32 -top-24 h-[580px] w-[580px] rounded-full opacity-45 blur-[110px] dark:opacity-25"
        style={{
          background:
            'radial-gradient(circle, #219ebc 0%, #8ecae6 55%, transparent 100%)',
        }}
      />

      {/* Gradiente secundário inferior */}
      <div
        className="absolute -bottom-40 left-1/4 h-[480px] w-[480px] rounded-full opacity-25 blur-[120px] dark:opacity-20"
        style={{
          background:
            'radial-gradient(circle, #8ecae6 0%, #219ebc 60%, transparent 100%)',
        }}
      />

      {/* Gradiente lateral direito sutil */}
      <div
        className="absolute -right-28 top-1/3 h-[460px] w-[460px] rounded-full opacity-30 blur-[120px] dark:opacity-20"
        style={{
          background:
            'radial-gradient(circle, #8ecae6 0%, #219ebc 50%, transparent 100%)',
        }}
      />
    </div>
  );
}
