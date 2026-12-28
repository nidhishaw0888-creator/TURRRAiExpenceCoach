/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        frog: {
          50: "#F0FDF4",
          100: "#DCFCE7",
          200: "#BBF7D0",
          300: "#86EFAC",
          400: "#4ADE80",
          500: "#22C55E",
          600: "#16A34A",
          700: "#15803D",
          800: "#166534",
          900: "#14532D",
        },
      },
      boxShadow: {
        soft: "0 8px 30px -12px rgba(15, 23, 42, 0.12)",
        card: "0 2px 12px -4px rgba(16, 185, 129, 0.10), 0 1px 3px rgba(15, 23, 42, 0.05)",
      },
    },
  },
  plugins: [],
};
