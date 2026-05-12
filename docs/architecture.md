# Architecture

## Request flows

### Viewer browses the gallery
1. Browser signs in to Cognito User Pool, receives an ID token.
2. Browser calls `GET /photos` with the token.
3. API Gateway validates the token via the Cognito Authorizer; if invalid, 401.
4. `listGallery` Lambda reads the token's `cognito:groups` claim. If the user
   is not in `viewers` or `admins`, it returns 403.
5. Lambda queries DynamoDB's `status-uploadedAt-index` GSI for published photos,
   newest first.
6. For each item, Lambda generates a 5-minute presigned GET URL against the
   private thumbnails bucket and returns the list to the client.

### Admin uploads a photo
1. Admin's browser calls `POST /uploads` with `{filename, contentType,
   contentLength}`.
2. `getUploadUrl` Lambda verifies the caller is in the `admins` group,
   validates the content-type and size, and returns a presigned PUT URL for
   the originals bucket.
3. Browser PUTs the file directly to S3 — Lambda never touches the bytes.
4. S3 `ObjectCreated:*` triggers `processImage`.
5. `processImage` downloads the original, generates a 480px JPEG thumbnail
   with `sharp`, calls Rekognition `DetectLabels`, writes the metadata row to
   DynamoDB with `status=published` and the auto-generated caption.

### Approving a new user
1. User signs up via Cognito → `preSignUp` auto-confirms them (so they don't
   need to verify e-mail twice) but does **not** add them to any group.
2. User can log in but every API call returns 403 until an admin runs
   `cognito-idp admin-add-user-to-group --group-name viewers ...`.

## Why these choices

- **Private S3 + presigned URLs** rather than CloudFront OAI: simpler to
  reason about per-request authorization; viewers only get URLs that match
  the gallery their account is allowed to see.
- **DynamoDB instead of S3-as-database**: lets us add status, captions,
  labels, and an index by upload date cheaply, and keeps Rekognition output
  queryable.
- **No self-approval**: assigning groups is an admin-only operation in
  Cognito, which means stolen sign-ups cannot escalate themselves.
- **`sharp` + arm64**: smaller cold-start and lower cost than ImageMagick
  layers.
