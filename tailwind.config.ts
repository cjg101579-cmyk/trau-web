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
        // 로고 실제 픽셀에서 샘플링한 따뜻한 크림(#FCEFC5) 바탕 + 다크 에스프레소(#3D1C02) 잉크
        ivory: '#FCEFC5',
        paper: '#FFFCF0',
        sand: '#F2E5B8',
        ink: {
          DEFAULT: '#3D1C02',
          soft: '#5A3314',
          muted: '#6E4C2E',
        },
        brass: {
          DEFAULT: '#9C7A3C',
          soft: '#B49455',
          ink: '#6E4C2E',
          wash: '#F7E9BC',
        },
        line: 'rgba(61, 28, 2, 0.14)',
        'line-strong': 'rgba(61, 28, 2, 0.26)',
      },
      fontFamily: {
        sans: pretendard,
        display: pretendard,
        serif: pretendard,
      },
      boxShadow: {
        card: '0 1px 2px rgba(61, 28, 2, 0.05), 0 8px 24px -12px rgba(61, 28, 2, 0.18)',
        lift: '0 18px 48px -16px rgba(61, 28, 2, 0.32)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
