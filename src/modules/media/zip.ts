import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { ZipFile } from "yazl";
import type { BuiltCopy } from "./copy-metadata";
import { getFileStore } from "./file-store";

// Writes finished copies into one ZIP in tmp/ (FR-37, AD-17): one stored entry per copy, never compressed,
// since JPEG and PNG are compressed already. The ZIP is complete before it is returned, so nothing partial
// is ever streamed. On any error the ZIP's temp file is deleted and the error is thrown; the entries' copies
// stay with the caller. Once the ZIP is written, the entries' copies are deleted. The caller streams the
// ZIP, then calls cleanup. Entry names must already be distinct and safe (downloads' zipEntryNames).
export async function buildZip(entries: { name: string; copy: BuiltCopy }[]): Promise<BuiltCopy> {
  const store = getFileStore();
  const tmpKey = `tmp/${randomUUID()}`;
  const cleanup = () => store.delete(tmpKey);
  try {
    const zip = new ZipFile();
    const output = zip.outputStream as Readable;
    // yazl reports a wrong entry size on the ZipFile and ignores a failed entry stream; both end the output
    // with the error, which makes the write below fail instead of waiting forever.
    const fail = (error: Error) => output.destroy(error);
    zip.on("error", fail);
    for (const { name, copy } of entries) {
      copy.stream.on("error", fail);
      zip.addReadStream(copy.stream, name, { compress: false, size: copy.size });
    }
    zip.end();
    await store.put(tmpKey, output);
    const { size } = await stat(await store.localPath(tmpKey));
    await Promise.all(entries.map(({ copy }) => copy.cleanup()));
    return { stream: await store.get(tmpKey), size, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
