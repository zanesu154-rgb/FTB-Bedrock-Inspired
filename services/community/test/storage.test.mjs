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

it("reads and writes the private usage object without treating storage failures as empty counts", async () => {
  const { S3Client, GetObjectCommand, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const { vi } = await import("vitest");
  const store = storage({ AWS_S3_BUCKET_NAME: "bucket", AWS_DEFAULT_REGION: "us-east-1" });
  let body;
  const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) => {
    expect(command.input.Key).toBe("stats/uses.json");
    if (command instanceof PutObjectCommand) {
      body = command.input.Body;
      return {};
    }
    expect(command).toBeInstanceOf(GetObjectCommand);
    if (!body) throw Object.assign(Error(), { name: "NoSuchKey" });
    return { Body: { transformToString: async () => body } };
  });
  try {
    expect(await store.readUses()).toBeNull();
    const state = { uses: { a: 42 }, recent: {} };
    await store.writeUses(state);
    expect(await store.readUses()).toEqual(state);
    send.mockRejectedValueOnce(Error("offline"));
    await expect(store.readUses()).rejects.toThrow("offline");
  } finally {
    send.mockRestore();
  }
});
