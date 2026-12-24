import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        "surface-1": "var(--surface-1)",
        "surface-2": "var(--surface-2)",
        line: "var(--line)",
        "line-strong": "var(--line-strong)",
        ink: "var(--ink)",
        "ink-muted": "var(--ink-muted)",
        "ink-faint": "var(--ink-faint)",
        accent: "var(--accent)",
        "accent-ink": "var(--accent-ink)",
        "accent-glow": "var(--accent-glow)",
        highlight: "var(--highlight)",
        "tier-strong": "var(--tier-strong)",
        "tier-potential": "var(--tier-potential)",
        "tier-low": "var(--tier-low)",
        "tier-review": "var(--tier-review)",
        danger: "var(--danger)",
        "sig-skills": "var(--sig-skills)",
        "sig-semantic": "var(--sig-semantic)",
        "sig-lexical": "var(--sig-lexical)",
        "sig-experience": "var(--sig-experience)",
        "sig-education": "var(--sig-education)",
      },
      fontFamily: {
        display: ['"Manrope"', "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ['"IBM Plex Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        pill: "999px",
        bento: "28px",
        window: "24px",
        panel: "14px",
        tile: "14px",
        control: "10px",
      },
    },
  },
  plugins: [],
} satisfies Config;
