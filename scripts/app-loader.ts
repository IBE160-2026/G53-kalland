// Lets plain Node run the app's code from a developer script. The app is written for Next and Vitest:
// `@/` imports, imports without a file extension, JSON imports without `with { type: "json" }` and
// TypeScript that Node's type stripping does not cover (parameter properties). These hooks resolve and
// compile it, so a script measures the real module functions. Import this first, before any `src/` code.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const SRC_URL = new URL("../src/", import.meta.url).href;
const SRC = fileURLToPath(SRC_URL);

registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith(SRC_URL) || !/\.tsx?$/.test(url)) return nextLoad(url, context);
    const fileName = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const source = outputText.replace(/(from\s+["'][^"']+\.json["'])/g, '$1 with { type: "json" }');
    return { format: "module", source, shortCircuit: true };
  },
  resolve(specifier, context, nextResolve) {
    const aliased = specifier.startsWith("@/") ? pathToFileURL(SRC + specifier.slice(2)).href : specifier;
    try {
      return nextResolve(aliased, context);
    } catch (error) {
      const base = aliased.startsWith(".") || aliased.startsWith("file:") ? new URL(aliased, context.parentURL) : null;
      for (const suffix of [".ts", ".tsx", "/index.ts", ".js"]) {
        if (base && existsSync(fileURLToPath(base) + suffix)) return nextResolve(base.href + suffix, context);
        if (!base && !aliased.startsWith("node:")) {
          try {
            return nextResolve(aliased + suffix, context);
          } catch {
            // Try the next suffix.
          }
        }
      }
      throw error;
    }
  },
});
