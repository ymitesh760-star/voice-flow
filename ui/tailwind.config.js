/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#050608",
        surface: "#0B0D12",
        "surface-elevated": "#11141C",
        violet: {
          electric: "#7857FF",
          glow: "#9A80FF",
        },
        cyan: {
          electric: "#63D8FF",
        },
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "SF Pro Display", "sans-serif"],
        mono: ["JetBrains Mono", "SF Mono", "Menlo", "monospace"],
      },
      boxShadow: {
        "glow-violet": "0 0 40px -8px rgba(120, 87, 255, 0.45)",
        "glow-cyan": "0 0 36px -8px rgba(99, 216, 255, 0.35)",
        "pill-glass": "0 20px 60px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
      },
      animation: {
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
    },
  },
  plugins: [],
};
