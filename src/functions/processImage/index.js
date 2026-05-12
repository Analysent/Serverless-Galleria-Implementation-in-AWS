'use strict';

const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} = require('@aws-sdk/client-s3');
const {
  DynamoDBClient,
} = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  PutCommand,
} = require('@aws-sdk/lib-dynamodb');
const {
  RekognitionClient,
  DetectLabelsCommand,
} = require('@aws-sdk/client-rekognition');
const crypto = require('crypto');
const sharp = require('sharp');

const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const rekognition = new RekognitionClient({});

const THUMBNAILS_BUCKET = process.env.THUMBNAILS_BUCKET;
const PHOTO_TABLE = process.env.PHOTO_TABLE;
const THUMBNAIL_WIDTH = 480;

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function autoCaption(buffer) {
  try {
    const out = await rekognition.send(
      new DetectLabelsCommand({
        Image: { Bytes: buffer },
        MaxLabels: 8,
        MinConfidence: 75,
      })
    );
    const labels = (out.Labels || [])
      .map((l) => l.Name)
      .filter(Boolean);
    if (!labels.length) return { caption: '', labels: [] };
    const top = labels.slice(0, 3).join(', ');
    return { caption: `A photo featuring ${top}.`, labels };
  } catch (err) {
    console.warn('Rekognition failed, falling back to empty caption', err);
    return { caption: '', labels: [] };
  }
}

exports.handler = async (event) => {
  for (const record of event.Records || []) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));

    const original = await s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    );
    const buffer = await streamToBuffer(original.Body);

    const meta = await sharp(buffer).metadata();
    const thumb = await sharp(buffer)
      .rotate()
      .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();

    const thumbKey = key.replace(/\.[^.]+$/, '') + '.jpg';
    await s3.send(
      new PutObjectCommand({
        Bucket: THUMBNAILS_BUCKET,
        Key: thumbKey,
        Body: thumb,
        ContentType: 'image/jpeg',
        ServerSideEncryption: 'AES256',
      })
    );

    const { caption, labels } = await autoCaption(buffer);

    const photoId = crypto
      .createHash('sha256')
      .update(`${bucket}/${key}`)
      .digest('hex')
      .slice(0, 24);

    await ddb.send(
      new PutCommand({
        TableName: PHOTO_TABLE,
        Item: {
          photoId,
          status: 'published',
          originalKey: key,
          thumbnailKey: thumbKey,
          width: meta.width || null,
          height: meta.height || null,
          format: meta.format || null,
          caption,
          description: '',
          labels,
          uploadedAt: new Date().toISOString(),
          uploadedBy: original.Metadata?.['uploaded-by'] || 'unknown',
        },
      })
    );
  }

  return { ok: true };
};
