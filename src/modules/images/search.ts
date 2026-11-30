import { and, or, sql, type SQL } from "drizzle-orm";
import { imageKeywords, images } from "@/db/schema";

// The one search builder (AD-6): staff search the Library with STAFF_SEARCH_FIELDS; the client lists
// (Story 4.4) pass CLIENT_SEARCH_FIELDS through the access module.
export type SearchField = "title" | "description" | "altText" | "keywords" | "placeName";

export const STAFF_SEARCH_FIELDS = ["title", "description", "keywords", "placeName"] as const satisfies readonly SearchField[];
export const CLIENT_SEARCH_FIELDS = ["title", "description", "altText", "keywords"] as const satisfies readonly SearchField[];

const MAX_TERMS = 10;
const MAX_TERM_LENGTH = 100;

// A query as search terms: NUL bytes (which Postgres refuses) removed, split on whitespace, each cut to
// 100 characters (code points, so a surrogate pair is never split), repeats (in any letter case) dropped,
// at most 10. A blank query gives no terms, which means no search.
export function parseTerms(q: string | null | undefined): string[] {
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const word of (q ?? "").replace(/\u0000/g, "").split(/\s+/)) {
    const term = Array.from(word).slice(0, MAX_TERM_LENGTH).join("");
    const key = term.toLowerCase();
    if (!term || seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length === MAX_TERMS) break;
  }
  return terms;
}

// `\`, `%` and `_` match themselves (backslash is ILIKE's default escape character).
function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

// Correlated to the outer row as "images" (Drizzle leaves column names unqualified in a single-table select).
function matchField(field: SearchField, pattern: string): SQL {
  switch (field) {
    case "title":
      return sql`${images.title} ilike ${pattern}`;
    case "description":
      return sql`${images.description} ilike ${pattern}`;
    case "altText":
      return sql`${images.altText} ilike ${pattern}`;
    case "placeName":
      return sql`${images.placeName} ilike ${pattern}`;
    case "keywords":
      // EXISTS, not a join, so an image with several matching keywords is still one row.
      return sql`exists (select 1 from ${imageKeywords} k where k.image_id = ${images}.id and k.keyword ilike ${pattern})`;
  }
}

// Every term must match at least one field, ignoring case: AND over terms, OR over fields. Substring
// match, so "win" finds "winter". Undefined (no condition) when there are no terms.
export function buildSearchCondition(terms: readonly string[], fields: readonly SearchField[]): SQL | undefined {
  if (terms.length === 0 || fields.length === 0) return undefined;
  return and(...terms.map((term) => or(...fields.map((field) => matchField(field, `%${escapeLike(term)}%`)))));
}
