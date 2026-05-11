import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        surface: "var(--surface)",
        "surface-2": "var(--surface-2)",
        "surface-light": "var(--muted)",
        "surface-hover": "var(--surface-hover)",
        "surface-active": "var(--surface-active)",
        "surface-selected": "var(--surface-selected)",
        border: {
          DEFAULT: "var(--border)",
          light: "var(--border-light)",
        },

        // Primary — theme-aware, supports opacity modifiers
        primary: {
          DEFAULT: "rgb(var(--primary) / <alpha-value>)",
          foreground: "rgb(var(--primary-foreground) / <alpha-value>)",
          50: "#f5f3ff",
          100: "#ede9fe",
          200: "#ddd6fe",
          300: "#c4b5fd",
          400: "#a78bfa",
          500: "#8b5cf6",
          600: "#7c3aed",
          700: "#6d28d9",
          800: "#5b21b6",
          900: "#4c1d95",
        },

        // Secondary accent — coral/orange for CTAs
        accent: {
          DEFAULT: "#f97316",
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#fb923c",
          500: "#f97316",
          600: "#ea580c",
          700: "#c2410c",
          800: "#9a3412",
          900: "#7c2d12",
        },

        // Success — theme-aware, supports opacity modifiers
        success: {
          DEFAULT: "rgb(var(--success) / <alpha-value>)",
          500: "rgb(var(--success) / <alpha-value>)",
          600: "#16a34a",
        },

        // Error — theme-aware, supports opacity modifiers
        error: {
          DEFAULT: "rgb(var(--destructive) / <alpha-value>)",
          500: "rgb(var(--destructive) / <alpha-value>)",
          600: "#dc2626",
        },

        // Text colors — foreground supports opacity, others are direct
        "text-primary": "rgb(var(--foreground) / <alpha-value>)",
        "text-secondary": "var(--muted-foreground)",
        "text-muted": "var(--text-muted)",

        // Chart palette — theme-aware
        "chart-1": "var(--chart-1)",
        "chart-2": "var(--chart-2)",
        "chart-3": "var(--chart-3)",
        "chart-4": "var(--chart-4)",
        "chart-5": "var(--chart-5)",

        // Light-mode colors for menu pages
        menu: {
          bg: "#ffffff",
          surface: "#f8f9fa",
          border: "#e5e7eb",
          text: "#1f2937",
          "text-secondary": "#6b7280",
          accent: "#8b5cf6",
        },
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"],
      },
      backgroundImage: {
        "gradient-primary": "linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-end) 100%)",
        "gradient-accent": "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "8px",
        md: "10px",
        lg: "12px",
        xl: "16px",
        "2xl": "20px",
      },
      boxShadow: {
        "elevation-1": "0 1px 2px 0 rgba(0, 0, 0, 0.3), 0 1px 3px 0 rgba(0, 0, 0, 0.15)",
        "elevation-2": "0 4px 6px -1px rgba(0, 0, 0, 0.3), 0 2px 4px -2px rgba(0, 0, 0, 0.15)",
        "elevation-3": "0 10px 15px -3px rgba(0, 0, 0, 0.3), 0 4px 6px -4px rgba(0, 0, 0, 0.15)",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        pageIn: {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideDown: {
          "0%": { opacity: "0", transform: "translateY(-10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        fadeIn: "fadeIn 300ms ease-out",
        pageIn: "pageIn 150ms ease-out forwards",
        slideUp: "slideUp 300ms ease-out",
        slideDown: "slideDown 300ms ease-out",
        scaleIn: "scaleIn 200ms ease-out",
        shimmer: "shimmer 2s linear infinite",
        fadeInUp: "fadeInUp 400ms ease-out forwards",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
