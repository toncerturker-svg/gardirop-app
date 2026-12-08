/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        carbon: '#0D0D0D',
        surface: '#151515',
        lookbook: '#161616',
        hairline: '#262626',
        ivory: '#EDEDED',
        stone: '#737373',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        sans: ['"Inter"', 'sans-serif'],
      },
      borderRadius: {
        none: '0px',
        micro: '2px',
      },
    },
  },
  plugins: [],
};
