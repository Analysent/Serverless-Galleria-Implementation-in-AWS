'use strict';

const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  GetCommand,
} = require('@aws-sdk/lib-dynamodb');

const { response, requireApprovedViewer } = require('./auth');

const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const TABLE = process.env.PHOTO_TABLE;
const ORIGINALS = process.env.ORIGINALS_BUCKET;
const THUMBS = process.env.THUMBNAILS_BUCKET;
const TTL = parseInt(process.env.SIGNED_URL_TTL || '300', 10);

exports.handler = async (event) => {
  try {
    requireApprovedViewer(event);

    const photoId = event.pathParameters?.photoId;
    if (!photoId) return response(400, { error: 'photoId required' });

    const got = await ddb.send(
      new GetCommand({ TableName: TABLE, Key: { photoId } })
    );
    const item = got.Item;
    if (!item || item.status !== 'published') {
      return response(404, { error: 'Not found' });
    }

    const [fullUrl, thumbUrl] = await Promise.all([
      getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: ORIGINALS, Key: item.originalKey }),
        { expiresIn: TTL }
      ),
      getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: THUMBS, Key: item.thumbnailKey }),
        { expiresIn: TTL }
      ),
    ]);

    return response(200, {
      photoId: item.photoId,
      caption: item.caption,
      description: item.description,
      labels: item.labels || [],
      width: item.width,
      height: item.height,
      uploadedAt: item.uploadedAt,
      uploadedBy: item.uploadedBy,
      fullUrl,
      thumbnailUrl: thumbUrl,
    });
  } catch (err) {
    console.error(err);
    return response(err.statusCode || 500, { error: err.message });
  }
};
