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
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        sub: 'var(--bg-surface-sub)',
        line: 'var(--border-hairline)',
        neon: {
          DEFAULT: 'var(--accent-cyan)',
          fg: 'var(--accent-cyan-fg)',
          tint: 'var(--accent-cyan-tint)',
        },
        violet: {
          DEFAULT: 'var(--accent-violet)',
          fg: 'var(--accent-violet-fg)',
          tint: 'var(--accent-violet-tint)',
          soft: 'var(--accent-violet-tint)',
        },
        fg: {
          DEFAULT: 'var(--text-primary)',
          2: 'var(--text-secondary)',
          3: 'var(--text-muted)',
        },
        obsidian: 'var(--bg-canvas)',
        charcoal: 'var(--bg-surface)',
        elevated: 'var(--bg-surface-sub)',
        energy: {
          DEFAULT: 'var(--accent-cyan)',
          soft: 'var(--accent-cyan-tint)',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'sans-serif'],
        heading: ['var(--font-jakarta)', 'Plus Jakarta Sans', 'Inter', 'sans-serif'],
      },
      maxWidth: {
        app: '430px',
      },
      spacing: {
        header: '52px',
        nav: '60px',
      },
    },
  },
  plugins: [],
};

export default config;
