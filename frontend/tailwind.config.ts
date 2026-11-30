import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#141414",
        champagne: "#B89B5E",
        ivory: "#FAF7F0",
        beige: "#E8DDCE",
        dustyrose: "#C69B98",
        ink: "#242424",
        muted: "#77716A",
      },
      fontFamily: {
        display: ["var(--font-cormorant)", "Georgia", "serif"],
        editorial: ["var(--font-playfair)", "Georgia", "serif"],
        sans: ["var(--font-dm-sans)", "system-ui", "sans-serif"],
        ui: ["var(--font-manrope)", "system-ui", "sans-serif"],
        tamil: ["var(--font-noto-tamil)", "sans-serif"],
      },
      borderRadius: {
        none: "0px",
        subtle: "2px",
      },
    },
  },
  plugins: [],
};

export default config;
