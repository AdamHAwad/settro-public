import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
  ...nextCoreWebVitals,
  // Extra ignores specific to this repo.
  { ignores: ["dist/**", "test-results/**", "playwright-report/**"] },
  // Keep lint focused on correctness; avoid refactors driven solely by new rule defaults.
  {
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/static-components": "off",
      "react/no-unescaped-entities": "off",
    },
  },
];

export default config;
