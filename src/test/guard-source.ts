import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Reads src/app as source for the static guard tests (AD-5, Story 2.4): which exports a file has, and
// which guard each exported function awaits as its first statement.

export const APP_DIR = fileURLToPath(new URL("../app", import.meta.url));

export const GUARDS = ["requireStaff", "requireContact", "requireUser"] as const;
export type Guard = (typeof GUARDS)[number];

export type ParsedFile = { file: string; relative: string; source: ts.SourceFile };

// Every source file under src/app with one of the extensions, tests left out; paths relative to src/app with "/".
export function appFiles(extensions: RegExp): ParsedFile[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return extensions.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
    });
  return walk(APP_DIR).map((file) => ({
    file,
    relative: path.relative(APP_DIR, file).split(path.sep).join("/"),
    source: ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true),
  }));
}

// The guard a route must use: requireStaff() under (staff), requireContact() under (client), any outside both.
export function requiredGuards(relative: string): readonly Guard[] {
  const segments = relative.split("/");
  if (segments.includes("(staff)")) return ["requireStaff"];
  if (segments.includes("(client)")) return ["requireContact"];
  return GUARDS;
}

function isDirective(statement: ts.Node, text: string): boolean {
  return ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression) && statement.expression.text === text;
}

export function startsWithUseServer(source: ts.SourceFile): boolean {
  const [first] = source.statements;
  return !!first && isDirective(first, "use server");
}

// Every "use server" directive that is not the file's first statement, e.g. inside a function body.
export function inlineUseServer(source: ts.SourceFile): number {
  let found = 0;
  const visit = (node: ts.Node) => {
    if (node !== source.statements[0] && isDirective(node, "use server")) found++;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);
}

// One value export of a file. `body` is set only for a function this reader understands:
// `export async function x() {}` or `export const x = async () => {}` / `= async function () {}`.
// `isConst` marks an `export const x = <not a function>`. Type exports are left out.
export type ExportEntry = { name: string; body?: ts.Block; isConst?: boolean };

export function valueExports(source: ts.SourceFile): ExportEntry[] {
  const found: ExportEntry[] = [];
  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement)) found.push({ name: "default" });
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      const clause = statement.exportClause;
      if (!clause || ts.isNamespaceExport(clause)) {
        found.push({ name: "*" });
        continue;
      }
      for (const element of clause.elements) if (!element.isTypeOnly) found.push({ name: element.name.text });
    }
    if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) continue;
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword);
    if (ts.isFunctionDeclaration(statement)) {
      found.push({ name: isDefault || !statement.name ? "default" : statement.name.text, body: statement.body });
    } else if (ts.isClassDeclaration(statement)) {
      found.push({ name: isDefault || !statement.name ? "default" : statement.name.text });
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const name = ts.isIdentifier(declaration.name) ? declaration.name.text : declaration.name.getText(source);
        const init = declaration.initializer;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          found.push({ name, body: ts.isBlock(init.body) ? init.body : undefined });
        } else {
          found.push({ name, isConst: true });
        }
      }
    } else if (ts.isEnumDeclaration(statement)) {
      found.push({ name: statement.name.text });
    }
  }
  return found;
}

// The guard the body awaits as its first statement (`await requireX()` or `const actor = await requireX()`), or null.
export function firstGuard(body: ts.Block | undefined): Guard | null {
  const statement = body?.statements[0];
  if (!statement) return null;
  let expression: ts.Expression | undefined;
  if (ts.isExpressionStatement(statement)) expression = statement.expression;
  if (ts.isVariableStatement(statement) && statement.declarationList.declarations.length === 1) {
    expression = statement.declarationList.declarations[0].initializer;
  }
  if (!expression || !ts.isAwaitExpression(expression) || !ts.isCallExpression(expression.expression)) return null;
  const call = expression.expression;
  if (!ts.isIdentifier(call.expression) || call.arguments.length > 0) return null;
  return (GUARDS as readonly string[]).includes(call.expression.text) ? (call.expression.text as Guard) : null;
}
