import type { ReactNode } from 'react';

interface IconTooltipButtonProps {
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  variant?: 'default' | 'cta' | 'alert' | 'active';
  children: ReactNode;
}

/**
 * Botão icônico em glassmorphism que expande horizontalmente no hover
 * para exibir sua legenda inline.
 */
export function IconTooltipButton({
  label,
  onClick,
  href,
  disabled = false,
  variant = 'default',
  children,
}: IconTooltipButtonProps) {
  const baseClasses =
    'group/exp inline-flex h-11 cursor-pointer items-center overflow-hidden rounded-full px-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-300 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#219ebc] disabled:cursor-not-allowed disabled:opacity-40';

  const variantStyle: Record<NonNullable<IconTooltipButtonProps['variant']>, string> = {
    default:
      'bg-[var(--glass-btn-bg)] border border-[var(--glass-btn-border)] text-on-surface-strong hover:bg-[var(--glass-btn-hover)] hover:px-4',
    cta: 'bg-[var(--glass-cta-bg)] border border-[#023047]/20 text-[#011b29] hover:bg-[var(--glass-cta-hover)] hover:px-4',
    alert:
      'bg-[var(--glass-alert-bg)] border border-[#023047]/20 text-[#011b29] hover:brightness-110 hover:px-4',
    active:
      'bg-[#8ecae6]/85 border border-[#023047]/20 text-[#011b29] hover:bg-[var(--glass-cta-bg)] hover:px-4',
  };

  const content = (
    <>
      <span className="flex shrink-0 items-center justify-center">{children}</span>
      <span className="max-w-0 overflow-hidden whitespace-nowrap font-display text-xs font-bold uppercase tracking-wider opacity-0 transition-all duration-300 ease-out group-hover/exp:ml-2 group-hover/exp:max-w-[260px] group-hover/exp:opacity-100 group-focus-visible/exp:ml-2 group-focus-visible/exp:max-w-[260px] group-focus-visible/exp:opacity-100">
        {label}
      </span>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        className={`${baseClasses} ${variantStyle[variant]}`}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`${baseClasses} ${variantStyle[variant]}`}
    >
      {content}
    </button>
  );
}
