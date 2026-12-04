export default [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "apps/desktop/app.bundle.js",
      "apps/desktop/styles.bundle.css",
    ],
  },
  {
    files: ["tests/integration/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
    },
    rules: {
      "no-shadow": "error",
      "no-redeclare": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-constant-condition": ["error", { checkLoops: false }],
      "no-unsafe-finally": "error",
      "require-await": "error",
    },
  },
];
