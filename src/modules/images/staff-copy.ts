import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { fileVersions, imageKeywords, images } from "@/db/schema";
import { assertStaff, type Actor } from "@/modules/auth";
import type { CopyMetadataFields, ImageMediaType } from "@/modules/media";
import { NotFound } from "@/modules/shared/errors";

export type StaffCopySource = {
  filename: string;
  fileVersionId: string;
  mediaType: ImageMediaType;
  fields: CopyMetadataFields;
};

// What a staff copy is built from (FR-34): the image's current fields and keywords and its latest file
// version. Staff only. NotFound for an unknown image or one without a file yet.
export async function getStaffCopySource(actor: Actor, imageId: string): Promise<StaffCopySource> {
  assertStaff(actor);
  const db = getDb();
  const [row] = await db
    .select({
      filename: images.filename,
      title: images.title,
      description: images.description,
      altText: images.altText,
      dateTaken: images.dateTaken,
      dateTakenOffset: images.dateTakenOffset,
      latitude: images.latitude,
      longitude: images.longitude,
      placeName: images.placeName,
      fileVersionId: fileVersions.id,
      mediaType: fileVersions.mediaType,
    })
    .from(images)
    .innerJoin(fileVersions, eq(fileVersions.imageId, images.id))
    .where(eq(images.id, imageId))
    .orderBy(desc(fileVersions.createdAt), desc(fileVersions.id))
    .limit(1);
  if (!row) throw new NotFound();
  const keywords = await db
    .select({ keyword: imageKeywords.keyword })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(asc(imageKeywords.keyword));
  const { filename, fileVersionId, mediaType, ...fields } = row;
  return { filename, fileVersionId, mediaType, fields: { ...fields, keywords: keywords.map((k) => k.keyword) } };
}
