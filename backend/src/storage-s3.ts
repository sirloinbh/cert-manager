import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import type { ObjectStorage } from './storage.js';

// #238 The private bucket for certificate files. The bucket name comes from FILE_BUCKET; the region and credentials come
// from the standard AWS environment (AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY). Nothing here makes the
// bucket or changes its access (sirloinbh/shared-aws-infrastructure#136).

function s3Storage(bucket: string, client: S3Client = new S3Client({})): ObjectStorage {
  return {
    async put(key, bytes, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: contentType,
          ServerSideEncryption: 'AES256',
        }),
      );
    },
    async get(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!out.Body) return null;
        return {
          bytes: Buffer.from(await out.Body.transformToByteArray()),
          contentType: out.ContentType ?? 'application/octet-stream',
        };
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

/** The storage from the environment, or undefined when FILE_BUCKET is not set (file calls then answer 503). */
export function storageFromEnv(env: NodeJS.ProcessEnv = process.env): ObjectStorage | undefined {
  const bucket = env['FILE_BUCKET']?.trim();
  return bucket ? s3Storage(bucket) : undefined;
}
