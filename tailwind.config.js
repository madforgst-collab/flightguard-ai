/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        ink: {
          950: '#070a12',
          900: '#0b0f1a',
          800: '#111726',
          700: '#1a2236',
          600: '#26304a',
        },
        brand: {
          DEFAULT: '#5b8cff',
          400: '#7aa2ff',
          500: '#5b8cff',
          600: '#3f6fe0',
        },
        risk: {
          safe: '#22c55e',
          soon: '#facc15',
          now: '#f97316',
          miss: '#ef4444',
          black: '#111827',
        },
      },
      boxShadow: {
        glow: '0 0 40px -8px rgba(91,140,255,0.45)',
        card: '0 12px 40px -12px rgba(0,0,0,0.55)',
      },
      backgroundImage: {
        'grid-faint':
          'linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)',
        'brand-radial':
          'radial-gradient(1200px 600px at 80% -10%, rgba(91,140,255,0.18), transparent), radial-gradient(900px 500px at -10% 110%, rgba(124,58,237,0.14), transparent)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.95)', opacity: '0.7' },
          '70%': { transform: 'scale(1.25)', opacity: '0' },
          '100%': { transform: 'scale(1.25)', opacity: '0' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(0.4,0,0.6,1) infinite',
        float: 'float 6s ease-in-out infinite',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
};
