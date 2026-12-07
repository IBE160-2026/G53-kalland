import { getPool } from "@/db/client";

// Runs `run` while an open transaction of the test holds the client's advisory lock (AD-19), as a running
// copy, ZIP or checkout of that client would. The lock is released when the transaction rolls back.
export async function withClientLockHeld<T>(clientId: string, run: () => Promise<T>): Promise<T> {
  const holder = await getPool().connect();
  try {
    await holder.query("begin");
    await holder.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [clientId]);
    return await run();
  } finally {
    let rollbackError: Error | undefined;
    try {
      await holder.query("rollback");
    } catch (error) {
      rollbackError = error as Error;
    } finally {
      // A client whose rollback failed is discarded rather than returned to the pool.
      holder.release(rollbackError);
    }
  }
}
