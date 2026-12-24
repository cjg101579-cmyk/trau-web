import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#DCF3E9',
        paper: '#F7FCFA',
        sand: '#C7E9D9',
        ink: {
          DEFAULT: '#16211D',
          soft: '#2F3D38',
          muted: '#5F7269',
        },
        brass: {
          DEFAULT: '#9C7A3C',
          soft: '#B49455',
          ink: '#6E5426',
          wash: '#F1E8D6',
        },
        line: 'rgba(22, 33, 29, 0.12)',
        'line-strong': 'rgba(22, 33, 29, 0.22)',
      },
      fontFamily: {
        sans: [
          '"Pretendard Variable"',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Apple SD Gothic Neo"',
          '"Malgun Gothic"',
          'system-ui',
          'sans-serif',
        ],
        display: ['"Cormorant Garamond"', '"Noto Serif KR"', 'ui-serif', 'Georgia', 'serif'],
        serif: ['"Noto Serif KR"', '"Cormorant Garamond"', 'ui-serif', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 42, 34, 0.04), 0 8px 24px -12px rgba(16, 42, 34, 0.18)',
        lift: '0 18px 48px -16px rgba(16, 42, 34, 0.35)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
