import { readFileSync } from "node:fs";

// The app's UI strings, read once from the same file the app renders from (NFR-7, NFR-8).
const messages: unknown = JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8"));

// The text of a message key in messages/en.json, e.g. message("upload.rejected.damaged", { name: "x.png" }),
// with each {placeholder} filled. A missing key or an unfilled placeholder fails the test, so a renamed
// key never passes by matching nothing.
export function message(key: string, values: Record<string, string | number> = {}): string {
  const template = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
  if (typeof template !== "string") throw new Error(`No message ${key} in messages/en.json.`);
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    if (!(name in values)) throw new Error(`No value for ${placeholder} in ${key}.`);
    return String(values[name]);
  });
}
