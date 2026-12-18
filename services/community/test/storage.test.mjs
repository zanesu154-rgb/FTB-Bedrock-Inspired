import { expect, it } from "vitest";
import { storage } from "../storage.mjs";

it("signs a private path-style GET locally for 15 minutes", async () => {
  const store = storage({
    AWS_DEFAULT_REGION: "us-east-1",
    AWS_ENDPOINT_URL: "https://s3.example.test",
    AWS_S3_BUCKET_NAME: "private",
    AWS_ACCESS_KEY_ID: "fake",
    AWS_SECRET_ACCESS_KEY: "fake",
  });
  const url = new URL(await store.sign("abc", "backup.json"));
  const review = new URL(await store.sign("abc", "backup.json", 72 * 3600));
  expect(review.searchParams.get("X-Amz-Expires")).toBe("259200");
  expect(url.pathname).toBe("/private/submissions/abc/backup.json");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
});
