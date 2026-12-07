import type { Instrumentation } from "next";

// Runs once when the server starts (Node runtime only: it needs pg, argon2 and the file store).
// Always: the upload sweep (AD-11) deletes `uploading` rows untouched for an hour and empties tmp/;
// then every `queued` and every `generating` image fails as "interrupted", whatever its lease (AD-12, DW-19).
// Then it seeds the demo data on an empty database when SEED_ON_START=true (development and tests only).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ getDb }, { failInterruptedGenerations, sweepStaleUploads }, { clearTempFiles }, { log }] = await Promise.all([
    import("./db/client"),
    import("./modules/images"),
    import("./modules/media"),
    import("./modules/shared/log"),
  ]);
  const swept = await sweepStaleUploads(new Date());
  await clearTempFiles();
  log.info({ swept }, "Upload sweep done.");
  const interrupted = await failInterruptedGenerations(getDb(), new Date());
  log.info({ interrupted }, "Interrupted generations marked failed.");
  if (process.env.SEED_ON_START !== "true") return;
  const { seedOnStart } = await import("./db/seed/seed");
  await seedOnStart(getDb());
}

// Every server error Next.js catches (a failed render, Route Handler or Server Action) is logged with its
// stack, its digest and the route pattern (`/setup/[token]`), never the real path: that can hold a setup
// token or a search (UX-DR-48).
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("./modules/shared/log");
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  log.error({ err: error, digest, routePath: context.routePath, routeType: context.routeType }, "Unexpected server error");
};
