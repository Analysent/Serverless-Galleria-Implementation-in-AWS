'use strict';

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');

const { response, requireGroup } = require('./auth');

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.PHOTO_TABLE;

const MAX_CAPTION = 200;
const MAX_DESCRIPTION = 2000;

exports.handler = async (event) => {
  try {
    requireGroup(event, 'admins');

    const photoId = event.pathParameters?.photoId;
    if (!photoId) return response(400, { error: 'photoId required' });

    const body = JSON.parse(event.body || '{}');
    const caption = (body.caption ?? '').toString().slice(0, MAX_CAPTION);
    const description = (body.description ?? '').toString().slice(0, MAX_DESCRIPTION);

    const out = await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: { photoId },
        ConditionExpression: 'attribute_exists(photoId)',
        UpdateExpression:
          'SET caption = :c, description = :d, updatedAt = :u',
        ExpressionAttributeValues: {
          ':c': caption,
          ':d': description,
          ':u': new Date().toISOString(),
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    return response(200, {
      photoId,
      caption: out.Attributes.caption,
      description: out.Attributes.description,
      updatedAt: out.Attributes.updatedAt,
    });
  } catch (err) {
    console.error(err);
    if (err.name === 'ConditionalCheckFailedException') {
      return response(404, { error: 'Photo not found' });
    }
    return response(err.statusCode || 500, { error: err.message });
  }
};
