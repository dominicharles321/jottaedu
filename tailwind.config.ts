import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        obsidian: 'var(--bg-canvas)',
        charcoal: 'var(--bg-surface)',
        elevated: 'var(--bg-surface-sub)',
        borderDark: 'var(--border-hairline)',
        voltTeal: 'var(--accent-cyan)',
        voltBlue: 'var(--accent-cyan)',
        acidLime: 'var(--accent-violet)',
        readerPaper: '#F8F7F4',
        stonePill: '#F0EFEA',
        brand: {
          50: 'rgba(56, 189, 248, 0.08)',
          100: 'rgba(56, 189, 248, 0.14)',
          200: '#7DD3FC',
          400: '#38BDF8',
          500: '#0EA5E9',
          600: '#0284C7',
          700: '#0369A1',
          800: '#075985',
          900: '#0C4A6E',
        },
        electric: {
          gold: '#A78BFA',
          mint: '#34D399',
          coral: '#F43F5E',
          indigo: '#818CF8',
        },
        paper: {
          light: '#F4F6F9',
          surface: '#FFFFFF',
          border: '#E2E8F0',
        },
        ink: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        heading: [
          'var(--font-jakarta)',
          'Plus Jakarta Sans',
          'var(--font-poppins)',
          'Poppins',
          'var(--font-inter)',
          'sans-serif',
        ],
      },
      boxShadow: {
        'tactile-teal': 'none',
        'tactile-gold': 'none',
        'tactile-dark': 'none',
        'page-lift': '0 0 0 1px var(--border-hairline)',
      },
    },
  },
  plugins: [],
};

export default config;
