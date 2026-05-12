'use strict';

const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const crypto = require('crypto');

const { response, requireGroup, userSub } = require('./auth');

const s3 = new S3Client({});

const ORIGINALS = process.env.ORIGINALS_BUCKET;
const TTL = parseInt(process.env.SIGNED_URL_TTL || '300', 10);

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
]);
const MAX_BYTES = 25 * 1024 * 1024;

exports.handler = async (event) => {
  try {
    // Only admins may upload new photos.
    requireGroup(event, 'admins');

    const body = JSON.parse(event.body || '{}');
    const { filename, contentType, contentLength } = body;

    if (!filename || !contentType) {
      return response(400, { error: 'filename and contentType are required' });
    }
    if (!ALLOWED_TYPES.has(contentType)) {
      return response(415, { error: `Unsupported contentType: ${contentType}` });
    }
    if (contentLength && contentLength > MAX_BYTES) {
      return response(413, { error: `File exceeds ${MAX_BYTES} bytes` });
    }

    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const key = `${new Date().toISOString().slice(0, 10)}/${crypto
      .randomUUID()}-${safeName}`;

    const cmd = new PutObjectCommand({
      Bucket: ORIGINALS,
      Key: key,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
      Metadata: { 'uploaded-by': userSub(event) },
    });

    const uploadUrl = await getSignedUrl(s3, cmd, { expiresIn: TTL });

    return response(200, { uploadUrl, key, expiresIn: TTL });
  } catch (err) {
    console.error(err);
    return response(err.statusCode || 500, { error: err.message });
  }
};
