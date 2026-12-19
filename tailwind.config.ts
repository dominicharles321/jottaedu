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
        obsidian: '#0C1210',
        charcoal: '#131C19',
        elevated: '#1B2723',
        borderDark: '#24332E',
        voltTeal: '#10B981',
        voltBlue: '#047857',
        acidLime: '#EA580C',
        readerPaper: '#F8F7F4',
        stonePill: '#F0EFEA',
        brand: {
          50: '#F0FDFA',
          100: '#CCFBF1',
          200: '#99F6E4',
          400: '#2DD4BF',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          800: '#115E59',
          900: '#134E4A',
        },
        electric: {
          gold: '#F59E0B',
          mint: '#10B981',
          coral: '#F43F5E',
          indigo: '#6366F1',
        },
        paper: {
          light: '#FAF7F0',
          surface: '#FFFFFF',
          border: '#E4DFD3',
        },
        ink: {
          primary: '#111318',
          secondary: '#4B5563',
          muted: '#6B7280',
        },
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        heading: ['Poppins', 'Inter', 'sans-serif'],
      },
      boxShadow: {
        'tactile-teal': '0 4px 0 0 #0F766E',
        'tactile-gold': '0 4px 0 0 #D97706',
        'tactile-dark': '0 4px 0 0 #0F172A',
        'page-lift': '4px 0 16px -2px rgba(0,0,0,0.06), 0 0 0 1px #E4DFD3',
      },
    },
  },
  plugins: [],
};

export default config;
