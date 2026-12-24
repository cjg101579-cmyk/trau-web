import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#F7F4EE',
        paper: '#FCFAF6',
        sand: '#EFEBE2',
        ink: {
          DEFAULT: '#171614',
          soft: '#3A3733',
          muted: '#6F6A62',
        },
        brass: {
          DEFAULT: '#9C7A3C',
          soft: '#B49455',
          ink: '#6E5426',
          wash: '#F1E8D6',
        },
        line: 'rgba(23, 22, 20, 0.10)',
        'line-strong': 'rgba(23, 22, 20, 0.20)',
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
        card: '0 1px 2px rgba(23, 22, 20, 0.04), 0 8px 24px -12px rgba(23, 22, 20, 0.18)',
        lift: '0 18px 48px -16px rgba(23, 22, 20, 0.35)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
