import { and, type AnyColumn, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { fileVersions, imageKeywords, images } from "@/db/schema";
import { generate, type AiErrorCategory, type AiResult } from "@/modules/ai";
import { assertStaff, type Actor } from "@/modules/auth";
import { isLocationTag, makeAiInput } from "@/modules/media";
import { Conflict } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import { stripControlCharacters } from "@/modules/shared/text";

// Twice the provider timeout (30 s), so a live call never outlives its lease (AD-12). Only the FR-15
// worker would read the lease to reclaim an image; without it, app start fails every `generating` image.
export const LEASE_MS = 60_000;

export const COORDINATES_RULE = "Never turn coordinates into a place name.";

type FailureReason = AiErrorCategory | "interrupted";
type ImageRow = typeof images.$inferSelect;

// One line per value: line breaks inside embedded text become spaces, so a value cannot add lines.
function oneLine(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ");
}

const PLACE_NAME = "Place name";

// The text input (FR-12): the stored embedded metadata, headed by the coordinates rule. With place names
// off (Story 3.7, SC-13) it has no place name and no line whose label is on media's location checklist.
// Title, description and alt text are sent only while their source is `embedded`: a value staff wrote
// (kept on a retry, Story 3.9) is not embedded metadata.
function buildMetadataText(row: ImageRow, keywords: string[]): string {
  const camera = [row.cameraMake, row.cameraModel].filter(Boolean).join(" ");
  const embedded = (value: string | null, source: ImageRow["titleSource"]) => source === "embedded" && value && oneLine(value);
  const fields: [label: string, value: string | null | false][] = [
    ["Title", embedded(row.title, row.titleSource)],
    ["Description", embedded(row.description, row.descriptionSource)],
    ["Alt text", embedded(row.altText, row.altTextSource)],
    ["Keywords", keywords.length > 0 && keywords.map(oneLine).join(", ")],
    ["Date taken", row.dateTaken && `${row.dateTaken}${row.dateTakenOffset ? ` ${row.dateTakenOffset}` : ""}`],
    ["Camera", camera && oneLine(camera)],
    [PLACE_NAME, row.placeName && oneLine(row.placeName)],
    ["GPS", row.latitude !== null && row.longitude !== null && `${row.latitude}, ${row.longitude}`],
  ];
  const lines = fields
    .filter(([label]) => row.placeNamesToAi || (label !== PLACE_NAME && !isLocationTag(label)))
    .filter(([, value]) => Boolean(value))
    .map(([label, value]) => `${label}: ${value}`);
  const body = lines.length > 0 ? `Embedded metadata from the file:\n${lines.join("\n")}` : "The file has no embedded metadata.";
  return `${COORDINATES_RULE}\n\n${body}`;
}

// Step 1, claim (AD-12): `queued` → `generating` with a new token and a lease. Null when the image is
// not `queued` (someone else has it, or it is gone).
async function claim(imageId: string): Promise<ImageRow | null> {
  const [row] = await getDb()
    .update(images)
    .set({
      processingState: "generating",
      generationToken: sql`gen_random_uuid()`,
      leaseUntil: sql`now() + make_interval(secs => ${LEASE_MS / 1000})`,
      updatedAt: new Date(),
    })
    .where(and(eq(images.id, imageId), eq(images.processingState, "queued")))
    .returning();
  return row ?? null;
}

// The save is only for the claim that is still current, and only while the image is a draft.
function holdsClaim(imageId: string, token: string) {
  return and(eq(images.id, imageId), eq(images.generationToken, token), eq(images.status, "draft"));
}

function releaseClaim() {
  return { generationToken: null, leaseUntil: null, updatedAt: new Date() };
}

function keepStaff(value: AnyColumn, source: AnyColumn, generated: string) {
  return sql`case when ${source} = 'staff' then ${value} else ${generated} end`;
}

function keepStaffSource(source: AnyColumn) {
  return sql`case when ${source} = 'staff' then 'staff' else 'ai' end`;
}

// Step 3, save (AD-10, AD-12): replaces the fields whose source is not `staff` and the `embedded` and
// `ai` keyword rows. The ai module has already capped the AI keywords at MAX_AI_KEYWORDS (Story
// 3.8); here they are deduplicated case-insensitively, and one that clashes with a kept `shared` or
// `staff` keyword is skipped, so fewer than the cap may be stored. Returns false when the claim was
// lost: nothing is written.
export async function saveAiResult(imageId: string, token: string, output: AiResult): Promise<boolean> {
  const title = stripControlCharacters(output.title);
  const description = stripControlCharacters(output.description, { multiline: true });
  const altText = stripControlCharacters(output.altText);
  return getDb().transaction(async (tx) => {
    const updated = await tx
      .update(images)
      .set({
        title: keepStaff(images.title, images.titleSource, title),
        titleSource: keepStaffSource(images.titleSource),
        description: keepStaff(images.description, images.descriptionSource, description),
        descriptionSource: keepStaffSource(images.descriptionSource),
        altText: keepStaff(images.altText, images.altTextSource, altText),
        altTextSource: keepStaffSource(images.altTextSource),
        processingState: "ready",
        failureReason: null,
        ...releaseClaim(),
      })
      .where(holdsClaim(imageId, token))
      .returning({ id: images.id });
    if (updated.length === 0) return false;

    await tx.delete(imageKeywords).where(and(eq(imageKeywords.imageId, imageId), inArray(imageKeywords.source, ["embedded", "ai"])));
    const kept = await tx.select({ keyword: imageKeywords.keyword }).from(imageKeywords).where(eq(imageKeywords.imageId, imageId));
    const seen = new Set(kept.map((row) => row.keyword.toLowerCase()));
    const rows = [];
    for (const { term, category } of output.keywords) {
      const keyword = stripControlCharacters(term);
      if (!keyword || seen.has(keyword.toLowerCase())) continue;
      seen.add(keyword.toLowerCase());
      rows.push({ imageId, keyword, source: "ai" as const, category });
    }
    if (rows.length > 0) await tx.insert(imageKeywords).values(rows).onConflictDoNothing();
    return true;
  });
}

// Fails a claimed image (FR-16a). Embedded fields and keywords are left as they are.
async function markFailed(imageId: string, token: string, reason: FailureReason): Promise<void> {
  await getDb()
    .update(images)
    .set({ processingState: "failed", failureReason: reason, ...releaseClaim() })
    .where(holdsClaim(imageId, token));
}

// The only generation path (AD-12), in three steps that are never one transaction: claim, generate
// (media makes the AI input, ai runs the provider and records the run), save. Called inline after an
// upload completes. Never throws: an unexpected error is logged and fails the image as `unavailable`.
export async function generateMetadata(imageId: string): Promise<void> {
  let token: string | null = null;
  try {
    const row = await claim(imageId);
    if (!row?.generationToken) return;
    token = row.generationToken;

    const db = getDb();
    const embedded = await db
      .select({ keyword: imageKeywords.keyword })
      .from(imageKeywords)
      .where(and(eq(imageKeywords.imageId, imageId), eq(imageKeywords.source, "embedded")));
    const [version] = await db
      .select({ id: fileVersions.id })
      .from(fileVersions)
      .where(eq(fileVersions.imageId, imageId))
      .orderBy(desc(fileVersions.createdAt), desc(fileVersions.id))
      .limit(1);
    if (!version) throw new Error("The image has no stored file.");
    const aiImage = await makeAiInput(version.id);

    const result = await generate(imageId, {
      image: aiImage.bytes,
      mediaType: aiImage.mediaType,
      metadataText: buildMetadataText(row, embedded.map((k) => k.keyword)),
      outputLanguage: "en",
      filename: row.filename,
    });
    if (result.ok) {
      const saved = await saveAiResult(imageId, token, result.output);
      if (!saved) log.info({ imageId }, "A generation result was discarded: the claim was lost.");
    } else {
      await markFailed(imageId, token, result.category);
    }
  } catch (error) {
    log.error({ err: error, imageId }, "Metadata generation failed unexpectedly.");
    if (token) {
      await markFailed(imageId, token, "unavailable").catch((failError: unknown) =>
        log.error({ err: failError, imageId }, "Could not mark a generation as failed."),
      );
    }
  }
}

type RetryTarget = { imageId: string } | { batchId: string };

// "Try again" on a failed row, or "Try the n failed again" for a batch (FR-16b, AD-8, Story 3.9). One
// conditional UPDATE moves the failed drafts with AI on back to `queued`, clears the reason and bumps
// `version` (an editor open on the old version cannot save over the new result). A batch's images are
// chosen here by `batchId`, never from a client list. Only the images this UPDATE returned are generated,
// one after another, so a double submit generates each image once. Returns how many were retried; a
// single image that is not a failed draft throws Conflict and nothing changes.
export async function retryFailedImages(actor: Actor, target: RetryTarget): Promise<number> {
  assertStaff(actor);
  const scope = "imageId" in target ? eq(images.id, target.imageId) : eq(images.batchId, target.batchId);
  const moved = await getDb()
    .update(images)
    .set({ processingState: "queued", failureReason: null, version: sql`${images.version} + 1`, updatedAt: new Date() })
    .where(and(scope, eq(images.status, "draft"), eq(images.processingState, "failed"), eq(images.aiEnabled, true)))
    .returning({ id: images.id });
  if (moved.length === 0 && "imageId" in target) throw new Conflict("errors.conflict");
  for (const { id } of moved) await generateMetadata(id);
  return moved.length;
}

// At app start (AD-12, without the FR-15 worker): every `queued` and every `generating` image becomes
// `failed` with the reason "interrupted", whatever its lease. The app is one process, so no generation
// from before the start can still be running (DW-19). Returns how many.
export async function failInterruptedGenerations(tx: Tx, now: Date): Promise<number> {
  const failed = await tx
    .update(images)
    .set({ processingState: "failed", failureReason: "interrupted", generationToken: null, leaseUntil: null, updatedAt: now })
    .where(or(eq(images.processingState, "queued"), eq(images.processingState, "generating")))
    .returning({ id: images.id });
  return failed.length;
}
