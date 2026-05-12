'use strict';

const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  QueryCommand,
} = require('@aws-sdk/lib-dynamodb');

const { response, requireApprovedViewer } = require('./auth');

const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const TABLE = process.env.PHOTO_TABLE;
const THUMBS = process.env.THUMBNAILS_BUCKET;
const TTL = parseInt(process.env.SIGNED_URL_TTL || '300', 10);

exports.handler = async (event) => {
  try {
    requireApprovedViewer(event);

    const limit = Math.min(
      parseInt(event.queryStringParameters?.limit || '50', 10),
      100
    );

    const out = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        IndexName: 'status-uploadedAt-index',
        KeyConditionExpression: '#s = :s',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': 'published' },
        ScanIndexForward: false,
        Limit: limit,
      })
    );

    const items = await Promise.all(
      (out.Items || []).map(async (item) => ({
        photoId: item.photoId,
        caption: item.caption,
        description: item.description,
        labels: item.labels || [],
        width: item.width,
        height: item.height,
        uploadedAt: item.uploadedAt,
        thumbnailUrl: await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: THUMBS, Key: item.thumbnailKey }),
          { expiresIn: TTL }
        ),
      }))
    );

    return response(200, { items, count: items.length });
  } catch (err) {
    console.error(err);
    return response(err.statusCode || 500, { error: err.message });
  }
};
