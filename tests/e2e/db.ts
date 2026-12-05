import pg from "pg";

// Direct writes to the e2e test database (DATABASE_URL, set on the e2e service), for states no page can
// make yet. Only for that: every rule is still checked through the real pages.

// Sets the price stored on every cart line of the image, as if the licence price changed after the contact
// added it (no page changes a licence price before Epic 6's Settings).
export async function setCartLinePrice(imageId: string, priceMinor: number) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("update cart_items set price_minor = $1 where image_id = $2", [priceMinor, imageId]);
  } finally {
    await client.end();
  }
}
