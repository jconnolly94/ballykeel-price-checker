import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// This local app runs in one process. Restarting it requires a fresh review.
const reviewKey = randomBytes(32);

export function signReview(action: "import" | "undo", session: string | undefined, ...data: unknown[]) {
  return createHmac("sha256", reviewKey)
    .update(JSON.stringify([action, session, ...data]))
    .digest("hex");
}

export function sameReview(expected: string, submitted: unknown) {
  if (typeof submitted !== "string" || submitted.length !== expected.length) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(submitted);
  return a.length === b.length && timingSafeEqual(a, b);
}
