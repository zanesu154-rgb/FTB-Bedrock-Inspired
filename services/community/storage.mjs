import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const prefix = "submissions/";
export function storage(env) {
  const client = new S3Client({
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
    region: env.AWS_DEFAULT_REGION,
    endpoint: env.AWS_ENDPOINT_URL,
    forcePathStyle: true,
  });
  const Bucket = env.AWS_S3_BUCKET_NAME;
  const object = (id, name) => ({ Bucket, Key: prefix + id + "/" + name });
  return {
    async readUses() {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket, Key: "stats/uses.json" }));
        return JSON.parse(await res.Body.transformToString());
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    writeUses: (data) =>
      client.send(new PutObjectCommand({ Bucket, Key: "stats/uses.json", Body: JSON.stringify(data) })),
    putFile: (Key, Body) =>
      client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "application/json" })),
    deleteFile: (Key) => client.send(new DeleteObjectCommand({ Bucket, Key })),
    async getFile(Key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket, Key }));
        return Buffer.from(await res.Body.transformToByteArray());
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    put: (id, name, Body) => client.send(new PutObjectCommand({ ...object(id, name), Body })),
    delete: (id, name) => client.send(new DeleteObjectCommand(object(id, name))),
    sign: (id, name, expiresIn = 900) =>
      getSignedUrl(client, new GetObjectCommand(object(id, name)), { expiresIn }),
    async record(id) {
      try {
        const res = await client.send(new GetObjectCommand(object(id, "record.json")));
        return JSON.parse(await res.Body.transformToString());
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    async *old(cutoff) {
      let ContinuationToken;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken }),
        );
        for (const row of page.Contents ?? []) {
          const match = /^submissions\/([a-f0-9]{32})\/record\.json$/.exec(row.Key);
          if (match && row.LastModified < cutoff) yield match[1];
        }
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
    },
  };
}

export async function cleanup(store, api, now = Date.now()) {
  for await (const id of store.old(now - 30 * 86400000)) {
    try {
      const record = await store.record(id);
      if (!record?.files.length) continue;
      const issue = await api("issues/" + record.issueNumber);
      if (issue.state !== "closed" && !issue.labels.some((l) => ["rejected", "removed"].includes(l.name)))
        continue;
      for (const name of record.files) await store.delete(id, name);
      // Keep only the Issue pointer for status queries after file expiry.
      await store.put(id, "record.json", JSON.stringify({ issueNumber: record.issueNumber, files: [] }));
    } catch {
      console.warn("Cleanup deferred", id);
    }
  }
}
