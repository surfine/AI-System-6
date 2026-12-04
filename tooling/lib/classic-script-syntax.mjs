import { readSource } from "./desk-source.mjs";
import { Script } from "node:vm";
import { parse } from "acorn";

/**
 * Parse a classic-script source without executing it.
 *
 * Returning the SyntaxError keeps the release verifier's existing
 * collect-all-failures behavior while avoiding one Node process per file.
 */
export function classicScriptSyntaxError(source, filename = "<classic-script>") {
  try {
    new Script(String(source), { filename, displayErrors: true });
    return null;
  } catch (error) {
    // Desk sources are ES modules now (readSource keeps import/export).
    try {
      parse(String(source), { ecmaVersion: "latest", sourceType: "module" });
      return null;
    } catch {
      return error;
    }
  }
}

export function classicScriptFileSyntaxError(filePath) {
  return classicScriptSyntaxError(readSource(filePath, "utf8"), filePath);
}
