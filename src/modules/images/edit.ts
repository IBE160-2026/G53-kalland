import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { imageKeywords, images } from "@/db/schema";
import { KEYWORD_CATEGORIES } from "@/modules/ai";
import { assertStaff, type Actor } from "@/modules/auth";
import { Conflict, Validation } from "@/modules/shared/errors";
import { ALT_TEXT_MAX, stripControlCharacters } from "@/modules/shared/text";
import { applyAccess, type AccessInput } from "./publish";
import { imageLabel, recordImageAction } from "./record-action";

type Image = typeof images.$inferSelect;
type KeywordRow = typeof imageKeywords.$inferSelect;

// One field of a draft, as staff typed it (FR-17, FR-16a). Text comes raw from the inputs; the date is
// "YYYY-MM-DD" and the position two numbers as text, so the Upload autosave (3.3) and the Library edit
// (3.4) validate exactly the same input. Blank text clears a field.
export type DraftFieldInput =
  | { name: "title" | "description" | "altText" | "placeName" | "dateTaken"; value: string }
  | { name: "position"; latitude: string; longitude: string }
  | { name: "addKeyword"; keyword: string }
  | { name: "removeKeyword"; keywordId: string };

// The value to write once a field is valid.
export type DraftFieldPatch =
  | { name: "title" | "description" | "altText" | "placeName"; value: string | null }
  | { name: "dateTaken"; value: string | null }
  | { name: "position"; latitude: number | null; longitude: number | null }
  | { name: "addKeyword"; keyword: string }
  | { name: "removeKeyword"; keywordId: string };

// Which input an error belongs to; `position` is the pair of latitude and longitude.
export type DraftFieldErrorKey = "title" | "description" | "altText" | "placeName" | "dateTaken" | "latitude" | "longitude" | "position" | "keyword";
export type DraftFieldErrors = Partial<Record<DraftFieldErrorKey, string>>;

// A refused value: nothing is saved, and each input's message key is in `errors`.
export class DraftFieldInvalid extends Validation {
  constructor(readonly errors: DraftFieldErrors) {
    super(Object.values(errors)[0] ?? "errors.validation");
  }
}

export const FIELD_ERRORS = {
  altTextTooLong: "errors.altTextTooLong",
  dateInvalid: "errors.dateInvalid",
  latitudeRange: "errors.latRange",
  longitudeRange: "errors.lngRange",
  positionPair: "errors.positionPair",
} as const;

const osloDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit" });

// A real calendar date "YYYY-MM-DD" that is not after today in Oslo (Conventions: Time).
function isRealPastDate(value: string, now: Date): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  return value <= osloDay.format(now);
}

// A coordinate typed as text ("59.91" or "59,91"); null when blank, NaN when it is not a number.
function coordinate(value: string): number | null {
  const text = value.trim().replace(",", ".");
  if (text === "") return null;
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : Number.NaN;
}

function inRange(value: number | null, limit: number): boolean {
  return value === null || (Number.isFinite(value) && value >= -limit && value <= limit);
}

function blankToNull(value: string): string | null {
  return value === "" ? null : value;
}

// The one validation of an edited field (FR-17), shared by Upload (3.3) and Library (3.4). Pure: control
// characters are stripped first, then alt text ≤ ALT_TEXT_MAX, a real date not in the future, latitude
// −90..90 and longitude −180..180, saved together or both cleared.
export function validateDraftField(
  field: DraftFieldInput,
  now = new Date(),
): { ok: true; patch: DraftFieldPatch } | { ok: false; errors: DraftFieldErrors } {
  switch (field.name) {
    case "title":
    case "placeName":
      return { ok: true, patch: { name: field.name, value: blankToNull(stripControlCharacters(field.value)) } };
    case "description":
      return { ok: true, patch: { name: field.name, value: blankToNull(stripControlCharacters(field.value, { multiline: true })) } };
    case "altText": {
      const value = stripControlCharacters(field.value);
      if (Array.from(value).length > ALT_TEXT_MAX) return { ok: false, errors: { altText: FIELD_ERRORS.altTextTooLong } };
      return { ok: true, patch: { name: field.name, value: blankToNull(value) } };
    }
    case "dateTaken": {
      const value = field.value.trim();
      if (value === "") return { ok: true, patch: { name: field.name, value: null } };
      if (!isRealPastDate(value, now)) return { ok: false, errors: { dateTaken: FIELD_ERRORS.dateInvalid } };
      return { ok: true, patch: { name: field.name, value } };
    }
    case "position": {
      const latitude = coordinate(field.latitude);
      const longitude = coordinate(field.longitude);
      const errors: DraftFieldErrors = {};
      if (!inRange(latitude, 90)) errors.latitude = FIELD_ERRORS.latitudeRange;
      if (!inRange(longitude, 180)) errors.longitude = FIELD_ERRORS.longitudeRange;
      if (!errors.latitude && !errors.longitude && (latitude === null) !== (longitude === null)) {
        errors.position = FIELD_ERRORS.positionPair;
      }
      if (Object.keys(errors).length > 0) return { ok: false, errors };
      return { ok: true, patch: { name: field.name, latitude, longitude } };
    }
    case "addKeyword": {
      const keyword = stripControlCharacters(field.keyword);
      if (keyword === "") return { ok: false, errors: { keyword: "errors.validation" } };
      return { ok: true, patch: { name: field.name, keyword } };
    }
    case "removeKeyword":
      return { ok: true, patch: field };
  }
}

// The columns one patch writes. Text fields edited by staff get the source `staff`, so a later AI result
// keeps them (AD-10). A staff date has no time zone, so the camera's offset is cleared.
function columnsOf(patch: Exclude<DraftFieldPatch, { name: "addKeyword" | "removeKeyword" }>): Partial<typeof images.$inferInsert> {
  switch (patch.name) {
    case "title":
      return { title: patch.value, titleSource: "staff" };
    case "description":
      return { description: patch.value, descriptionSource: "staff" };
    case "altText":
      return { altText: patch.value, altTextSource: "staff" };
    case "placeName":
      return { placeName: patch.value };
    case "dateTaken":
      return { dateTaken: patch.value === null ? null : `${patch.value} 00:00:00`, dateTakenOffset: null };
    case "position":
      return { latitude: patch.latitude, longitude: patch.longitude };
  }
}

// Saves one field of a draft (Upload autosave, FR-17, AD-8), only while the image is a draft at the loaded
// `version` whose processing is ready or failed. A field patch is one conditional UPDATE on that condition,
// bumping `version`. A keyword patch first locks the row on the same condition, then adds the keyword
// (source `staff`) or removes it, and bumps `version` only if a row was inserted or deleted: a keyword the
// draft already has in any letter case, or the removal of a keyword it does not have, changes nothing, with
// no UPDATE and no entry, and the current version comes back (D-129). A refused value throws DraftFieldInvalid and writes nothing; a
// stale version, or an image that is no longer an editable draft, throws Conflict with the failed-save
// message. Editing never changes `processingState`. The edit is recorded in the action log in the same
// transaction.
export async function updateDraftField(
  actor: Actor,
  input: { imageId: string; version: number; field: DraftFieldInput },
): Promise<{ version: number }> {
  assertStaff(actor);
  const checked = validateDraftField(input.field);
  if (!checked.ok) throw new DraftFieldInvalid(checked.errors);
  const { patch } = checked;
  const { imageId } = input;
  const editable = and(
    eq(images.id, imageId),
    eq(images.status, "draft"),
    inArray(images.processingState, ["ready", "failed"]),
    eq(images.version, input.version),
  );
  return getDb().transaction(async (tx) => {
    if (patch.name === "addKeyword" || patch.name === "removeKeyword") {
      // The editable check comes first and locks the row, so the keyword write never runs for an image
      // that would be refused, and the version returned for a no-op is the one that stays.
      const [image] = await tx.select({ version: images.version }).from(images).where(editable).for("update");
      if (!image) throw new Conflict("errors.saveFailed");
      const changed =
        patch.name === "addKeyword"
          ? await tx.insert(imageKeywords).values({ imageId, keyword: patch.keyword, source: "staff" }).onConflictDoNothing().returning({ id: imageKeywords.id })
          : await tx
              .delete(imageKeywords)
              .where(and(eq(imageKeywords.id, patch.keywordId), eq(imageKeywords.imageId, imageId)))
              .returning({ id: imageKeywords.id });
      if (changed.length === 0) return { version: image.version };
    }
    const columns = patch.name === "addKeyword" || patch.name === "removeKeyword" ? {} : columnsOf(patch);
    const [saved] = await tx
      .update(images)
      .set({ ...columns, version: sql`${images.version} + 1`, updatedAt: new Date() })
      .where(editable)
      .returning({ version: images.version, ...imageLabel });
    if (!saved) throw new Conflict("errors.saveFailed");
    await recordImageAction(tx, actor, "image.metadata_edit", imageId, saved);
    return { version: saved.version };
  });
}

// One metadata field of a Library edit: everything but the keywords, which go as a diff.
export type ImageEditField = Exclude<DraftFieldInput, { name: "addKeyword" | "removeKeyword" }>;

export type ImageEditsInput = {
  imageId: string;
  // The version the panel loaded (AD-8).
  version: number;
  // Only when staff changed visibility, price or clients; left out, the access settings stay as they are.
  access?: Omit<AccessInput, "version">;
  // Only the fields staff changed.
  fields: ImageEditField[];
  // Keywords typed in the panel, and the ids of the rows removed there.
  keywords: { added: string[]; removed: string[] };
};

// Save changes in the Library Details panel (FR-17, FR-21, AD-8, Story 3.4): the changed metadata fields,
// the keyword diff and the access settings of an image in any status, in one transaction. Every field is
// validated as on Upload (validateDraftField); all refused values come back at once in DraftFieldInvalid
// and nothing is written. The row is locked on the loaded `version`; when metadata is sent, processing must
// also be ready or failed. A stale version, or metadata for an image still processing, throws Conflict with
// the failed-save message. Then removed keyword rows and added keywords (source `staff`; a duplicate in any
// letter case is ignored), one UPDATE that writes the fields (source `staff`) and bumps `version`, and the
// access settings when sent (applyAccess, as saveAccess). Editing never changes `status` or
// `processingState`. The action log gets one metadata entry when fields were sent or a keyword row was
// inserted or deleted, and one access entry when access was sent. A save with no fields and no access whose
// keywords change no row (a keyword the image already has, a row it no longer has) writes nothing, records
// nothing and returns the current version (D-129, DW-23).
export async function saveImageEdits(actor: Actor, input: ImageEditsInput): Promise<{ version: number }> {
  assertStaff(actor);
  const errors: DraftFieldErrors = {};
  let columns: Partial<typeof images.$inferInsert> = {};
  for (const field of input.fields) {
    const checked = validateDraftField(field);
    if (!checked.ok) Object.assign(errors, checked.errors);
    else if (checked.patch.name !== "addKeyword" && checked.patch.name !== "removeKeyword") {
      columns = { ...columns, ...columnsOf(checked.patch) };
    }
  }
  const added = new Map<string, string>();
  for (const keyword of input.keywords.added) {
    const checked = validateDraftField({ name: "addKeyword", keyword });
    if (!checked.ok) Object.assign(errors, checked.errors);
    else if (checked.patch.name === "addKeyword" && !added.has(checked.patch.keyword.toLowerCase())) {
      added.set(checked.patch.keyword.toLowerCase(), checked.patch.keyword);
    }
  }
  if (Object.keys(errors).length > 0) throw new DraftFieldInvalid(errors);

  const { imageId } = input;
  const removed = [...new Set(input.keywords.removed)];
  const sendsMetadata = input.fields.length > 0 || added.size > 0 || removed.length > 0;
  const editable = and(
    eq(images.id, imageId),
    eq(images.version, input.version),
    sendsMetadata ? inArray(images.processingState, ["ready", "failed"]) : undefined,
  );
  return getDb().transaction(async (tx) => {
    // The editable check comes first and locks the row, so the keyword writes never run for an image that
    // would be refused, and the version returned for a no-op is the one that stays.
    const [image] = await tx.select({ version: images.version }).from(images).where(editable).for("update");
    if (!image) throw new Conflict("errors.saveFailed");
    const removedRows =
      removed.length > 0
        ? await tx
            .delete(imageKeywords)
            .where(and(eq(imageKeywords.imageId, imageId), inArray(imageKeywords.id, removed)))
            .returning({ id: imageKeywords.id })
        : [];
    const addedRows =
      added.size > 0
        ? await tx
            .insert(imageKeywords)
            .values([...added.values()].map((keyword) => ({ imageId, keyword, source: "staff" as const })))
            .onConflictDoNothing()
            .returning({ id: imageKeywords.id })
        : [];
    const editsMetadata = input.fields.length > 0 || removedRows.length > 0 || addedRows.length > 0;
    if (!editsMetadata && !input.access) return { version: image.version };
    const [saved] = await tx
      .update(images)
      .set({ ...columns, version: sql`${images.version} + 1`, updatedAt: new Date() })
      .where(editable)
      .returning({ version: images.version, ...imageLabel });
    if (!saved) throw new Conflict("errors.saveFailed");
    if (input.access) await applyAccess(tx, imageId, input.access);
    if (editsMetadata) await recordImageAction(tx, actor, "image.metadata_edit", imageId, saved);
    if (input.access) await recordImageAction(tx, actor, "image.access_change", imageId, saved);
    return { version: saved.version };
  });
}

export type DraftKeyword = Pick<KeywordRow, "id" | "keyword" | "source" | "category">;

// What the Upload editor and the Library panel show: the editable fields as stored, the camera data (read-only), and the
// keyword rows with their source and category, so the chips can be grouped: `ai` rows in the order of
// the seven categories, then every other row, each part alphabetical.
export type DraftFields = Pick<
  Image,
  | "id"
  | "version"
  | "status"
  | "processingState"
  | "title"
  | "description"
  | "altText"
  | "placeName"
  | "latitude"
  | "longitude"
  | "cameraMake"
  | "cameraModel"
  | "lens"
  | "exposureTime"
  | "fNumber"
  | "focalLength"
  | "iso"
> & {
  // "YYYY-MM-DD", the day part of the stored date taken.
  dateTaken: string | null;
  keywords: DraftKeyword[];
};

// One image's editable fields for the Upload editor and the Library panel, or null when it does not exist.
export async function getDraftFields(actor: Actor, imageId: string): Promise<DraftFields | null> {
  assertStaff(actor);
  const db = getDb();
  const [row] = await db
    .select({
      id: images.id,
      version: images.version,
      status: images.status,
      processingState: images.processingState,
      title: images.title,
      description: images.description,
      altText: images.altText,
      placeName: images.placeName,
      dateTaken: images.dateTaken,
      latitude: images.latitude,
      longitude: images.longitude,
      cameraMake: images.cameraMake,
      cameraModel: images.cameraModel,
      lens: images.lens,
      exposureTime: images.exposureTime,
      fNumber: images.fNumber,
      focalLength: images.focalLength,
      iso: images.iso,
    })
    .from(images)
    .where(eq(images.id, imageId));
  if (!row) return null;
  const keywords = await db
    .select({ id: imageKeywords.id, keyword: imageKeywords.keyword, source: imageKeywords.source, category: imageKeywords.category })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(asc(sql`lower(${imageKeywords.keyword})`), asc(imageKeywords.id));
  return { ...row, dateTaken: row.dateTaken?.slice(0, 10) ?? null, keywords: [...keywords].sort((a, b) => categoryRank(a) - categoryRank(b)) };
}

const CATEGORY_ORDER: readonly string[] = KEYWORD_CATEGORIES;

function categoryRank(keyword: DraftKeyword): number {
  const rank = keyword.source === "ai" && keyword.category ? CATEGORY_ORDER.indexOf(keyword.category) : -1;
  return rank < 0 ? CATEGORY_ORDER.length : rank;
}
