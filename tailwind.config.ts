import type { Config } from 'tailwindcss';

// 제목·본문 모두 Pretendard 하나로 통일합니다.
const pretendard = [
  '"Pretendard Variable"',
  'Pretendard',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Apple SD Gothic Neo"',
  '"Malgun Gothic"',
  'system-ui',
  'sans-serif',
];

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
        sans: pretendard,
        display: pretendard,
        serif: pretendard,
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
