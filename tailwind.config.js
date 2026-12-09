/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-alt': 'var(--surface-2)',
        'on-surface': 'var(--fg)',
        'on-surface-strong': 'var(--fg-strong)',
        'on-surface-muted': 'var(--fg-muted)',
        'accent-blue': 'var(--accent-blue)',
        'accent-cyan': 'var(--accent-cyan)',
        'accent-green': 'var(--accent-green)',
        'accent-amber': 'var(--accent-amber)',
        'accent-orange': 'var(--accent-orange)',
        'accent-red': 'var(--accent-red)',
        'accent-violet': 'var(--accent-violet)',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        sans: ['"Roboto Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        mono: ['"Roboto Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        'headline-lg': ['34px', { lineHeight: '42px', letterSpacing: '-0.02em', fontWeight: '600' }],
        'headline-md': ['22px', { lineHeight: '30px', letterSpacing: '-0.015em', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '26px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '24px', fontWeight: '400' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.08em', fontWeight: '600' }],
      },
      borderRadius: {
        sm: '10px',
        DEFAULT: '16px',
        md: '16px',
        lg: '22px',
        xl: '28px',
        '2xl': '28px',
        glass: '9999px',
        full: '9999px',
      },
      transitionTimingFunction: {
        glass: 'cubic-bezier(.2,.7,.2,1)',
      },
    },
  },
  plugins: [],
};
