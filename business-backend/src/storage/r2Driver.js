/**
 * Cloudflare R2 through its S3 API. Two buckets: the public one has a custom domain, the private one has
 * no address at all and is read only by this server.
 */
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { PUBLIC, PRIVATE, encodeKey } = require('./shared');
const { unavailable, notFound } = require('./errors');

/** Random keys never change their content, so a browser or CDN may keep them. */
const PUBLIC_CACHE = 'public, max-age=31536000, immutable';

const r2ClientOptions = (env) => ({
  region: 'auto',
  endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
  requestHandler: { connectionTimeout: 5000, requestTimeout: 15000, throwOnRequestTimeout: true },
});

function createR2Driver(env = process.env, client = null) {
  const s3 = client || new S3Client(r2ClientOptions(env));
  const buckets = { [PUBLIC]: env.R2_PUBLIC_BUCKET, [PRIVATE]: env.R2_PRIVATE_BUCKET };

  const target = (visibility, key) => {
    if (!Object.hasOwn(buckets, visibility)) throw new Error(`Unknown storage visibility: ${visibility}`);
    return { Bucket: buckets[visibility], Key: key };
  };

  return {
    async put(visibility, key, buffer, contentType) {
      const input = { ...target(visibility, key), Body: buffer, ContentType: contentType };
      if (visibility === PUBLIC) input.CacheControl = PUBLIC_CACHE;
      try {
        await s3.send(new PutObjectCommand(input));
      } catch (error) { throw unavailable(error); }
    },

    async get(visibility, key) {
      const input = target(visibility, key);
      try {
        const answer = await s3.send(new GetObjectCommand(input));
        return Buffer.from(await answer.Body.transformToByteArray());
      } catch (error) {
        if (error.name === 'NoSuchKey') throw notFound();
        throw unavailable(error);
      }
    },

    async remove(visibility, key) {
      const input = target(visibility, key);
      try {
        await s3.send(new DeleteObjectCommand(input));
      } catch (error) { throw unavailable(error); }
    },

    publicUrl(key) {
      return `${String(env.R2_PUBLIC_BASE_URL).replace(/\/+$/, '')}/${encodeKey(key)}`;
    },
  };
}

module.exports = { createR2Driver, r2ClientOptions };
