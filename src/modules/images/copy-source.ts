import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { fileVersions, imageKeywords, images } from "@/db/schema";
import { assertContact, assertStaff, type Actor } from "@/modules/auth";
import type { AgencyFields, CopyMetadataFields, ImageMediaType } from "@/modules/media";
import { NotFound } from "@/modules/shared/errors";

export type StaffCopySource = {
  filename: string;
  fileVersionId: string;
  mediaType: ImageMediaType;
  fields: CopyMetadataFields;
};

export type ClientCopySource = Omit<StaffCopySource, "fields"> & { fields: AgencyFields };

// The image's current fields and keywords and its latest file version. NotFound for an unknown image or
// one without a file yet. No role check: the exported functions below make it.
async function readCopySource(imageId: string): Promise<StaffCopySource> {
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

// What a staff copy is built from (FR-34): every current field, location included. Staff only.
export async function getStaffCopySource(actor: Actor, imageId: string): Promise<StaffCopySource> {
  assertStaff(actor);
  return readCopySource(imageId);
}

// What a client copy is built from (FR-34, D-085): the agency fields and date taken, never the position or
// place name. Contact only. `image` is the access decision, as access.getClientImage returned it for this
// contact (images cannot call access, AD-3): the caller turns null into NotFound, and an image the client
// may not download (A2, A5) is NotFound here too, never Forbidden (AD-6).
export async function getClientCopySource(actor: Actor, image: { id: string; canDownload: boolean }): Promise<ClientCopySource> {
  assertContact(actor);
  if (!image.canDownload) throw new NotFound();
  const { fields, ...source } = await readCopySource(image.id);
  const { title, description, altText, keywords, dateTaken, dateTakenOffset } = fields;
  return { ...source, fields: { title, description, altText, keywords, dateTaken, dateTakenOffset } };
}
