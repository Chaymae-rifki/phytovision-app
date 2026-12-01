import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "node_modules/**/*", "python_project/**/*"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
