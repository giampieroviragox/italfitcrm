import { createHmac, timingSafeEqual } from "node:crypto";

/** WooCommerce signs the raw body: base64(HMAC-SHA256(body, secret)). */
export function validShopSignature(
  body: string,
  signature: string | null,
  secret: string,
) {
  if (!secret || !signature) return false;
  const expected = Buffer.from(
    createHmac("sha256", secret).update(body, "utf8").digest("base64"),
  );
  const supplied = Buffer.from(signature);
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}
