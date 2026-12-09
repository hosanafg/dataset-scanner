import type { ReactNode } from 'react';

interface IconTooltipButtonProps {
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  variant?: 'default' | 'cta' | 'alert' | 'active';
  alwaysExpanded?: boolean;
  children: ReactNode;
}

/**
 * Botão icônico em Liquid Glass (WCAG AA/AAA) que expande horizontalmente no hover
 * para exibir sua legenda inline (ou pode iniciar expandido com alwaysExpanded).
 */
export function IconTooltipButton({
  label,
  onClick,
  href,
  disabled = false,
  variant = 'default',
  alwaysExpanded = false,
  children,
}: IconTooltipButtonProps) {
  const baseClasses = `group/exp btn-frame-hover relative inline-flex h-11 min-w-[44px] cursor-pointer items-center rounded-full transition-all duration-200 active:scale-[0.96] focus:outline-none disabled:cursor-not-allowed ${
    alwaysExpanded ? 'px-5' : 'px-3 hover:px-4'
  }`;

  const variantStyle: Record<NonNullable<IconTooltipButtonProps['variant']>, string> = {
    default: 'liquid-glass-default',
    cta: 'liquid-glass-cta',
    alert: 'liquid-glass-alert',
    active: 'liquid-glass-active',
  };

  const content = (
    <>
      <span className="flex shrink-0 items-center justify-center">{children}</span>
      <span
        className={`overflow-hidden whitespace-nowrap font-display text-xs font-bold uppercase tracking-wider transition-all duration-300 ease-out ${
          alwaysExpanded
            ? 'ml-2.5 max-w-[260px] opacity-100'
            : 'max-w-0 opacity-0 group-hover/exp:ml-2 group-hover/exp:max-w-[260px] group-hover/exp:opacity-100 group-focus-visible/exp:ml-2 group-focus-visible/exp:max-w-[260px] group-focus-visible/exp:opacity-100'
        }`}
      >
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
