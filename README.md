# Secure Serverless Galleria

A private, serverless photo gallery on AWS. Inspired by
[evanchiu/serverless-galleria](https://github.com/evanchiu/serverless-galleria),
this implementation adds two things the original does not have:

1. **Automatic captions / descriptions** — every uploaded photo is run through
   Amazon Rekognition; the detected labels are stored alongside the image and
   used to generate a human-readable caption (e.g. _"A photo featuring Beach,
   Sunset, Palm Tree."_). Captions and longer descriptions can be edited by
   administrators.
2. **Approved-users-only access** — the gallery is fronted by Amazon Cognito
   with an admin-approval workflow. Visitors can register, but they cannot see
   a single thumbnail until an administrator moves them into the `viewers`
   group. The S3 buckets are completely private; image bytes are only ever
   delivered through short-lived presigned URLs.

## Architecture

<img width="2752" height="1536" alt="image" src="https://github.com/user-attachments/assets/a182884f-5d9c-4b00-96b5-c75bfe48b8b0" />


```
                    ┌─────────────┐
                    │  Browser    │
                    │ (static SPA)│
                    └──────┬──────┘
                           │ ID token (Cognito)
                           ▼
   ┌───────────────────────────────────────────────┐
   │             API Gateway (REST)                │
   │      Cognito User Pool Authorizer             │
   └───────┬───────────┬───────────┬───────────────┘
           │           │           │
           ▼           ▼           ▼
    ┌──────────┐ ┌──────────┐ ┌──────────────┐
    │ list-    │ │ get-     │ │ get-upload-  │
    │ gallery  │ │ photo    │ │ url (admins) │
    └────┬─────┘ └────┬─────┘ └──────┬───────┘
         │            │              │ presigned PUT
         ▼            ▼              ▼
    ┌──────────────────────┐   ┌─────────────────┐
    │  DynamoDB: photos    │   │  S3: originals  │──┐
    │  (caption, labels,   │   │  (private)      │  │ ObjectCreated
    │   description, …)    │   └─────────────────┘  ▼
    └──────────────────────┘                ┌──────────────────┐
                ▲                           │ process-image λ  │
                │                           │  • sharp resize  │
                │ writes metadata           │  • Rekognition   │
                └───────────────────────────┤    auto-caption  │
                                            └────────┬─────────┘
                                                     ▼
                                          ┌──────────────────┐
                                          │ S3: thumbnails   │
                                          │  (private)       │
                                          └──────────────────┘
```

### Security model

| Layer            | Control                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Identity         | Cognito User Pool, email-as-username, 12-char passwords, optional TOTP MFA               |
| Authorization    | API Gateway uses Cognito JWT authorizer; Lambdas check `cognito:groups` claim            |
| Approval workflow| Sign-ups land in **no group** → API returns 403 until an admin adds them to `viewers`    |
| Admin bootstrap  | First user whose email equals `AdminEmail` is auto-added to `admins` group               |
| Storage          | Both S3 buckets have all public access blocked, SSE-S3 encryption, presigned URLs only   |
| Transport        | API Gateway is HTTPS-only; CSP on the frontend restricts script/connect origins          |
| Data at rest     | DynamoDB SSE + PITR; S3 SSE-AES256                                                       |
| Observability    | X-Ray tracing on API & Lambdas, API access logging                                       |

## Repository layout

```
.
├── template.yaml                 SAM/CloudFormation infra
├── src/functions/
│   ├── preSignUp/                Auto-confirm, but assign NO group
│   ├── postConfirmation/         Bootstrap the admin account
│   ├── processImage/             sharp resize + Rekognition caption + DDB write
│   ├── listGallery/              GET /photos  (viewers + admins)
│   ├── getPhoto/                 GET /photos/{id}
│   ├── getUploadUrl/             POST /uploads (admins only)
│   └── updateCaption/            PUT /photos/{id}/caption (admins only)
├── frontend/                     Static SPA (HTML/CSS/vanilla JS + Cognito JS SDK)
└── docs/architecture.md
```

## Deploy

### Prerequisites

* AWS CLI configured with credentials
* AWS SAM CLI (`brew install aws-sam-cli` or equivalent)
* Node.js 20+

### One-time build

```bash
sam build --use-container
```

`--use-container` is recommended so `sharp` is built for the Lambda arm64
runtime.

### Deploy

```bash
sam deploy --guided \
  --parameter-overrides \
      ProjectName=secure-galleria \
      AdminEmail=you@example.com \
      AllowedOrigin='https://your-gallery-host.example.com'
```

Take note of the stack outputs — `ApiEndpoint`, `UserPoolId`,
`UserPoolClientId` — and paste them into `frontend/js/config.js`.

### First-time admin

1. Open the deployed frontend and click **Sign up**.
2. Register with the same email you passed as `AdminEmail`.
3. The `postConfirmation` trigger places this user in the `admins` group.
4. Sign in — you can now upload photos and approve other users.

### Approving a viewer

A registered but unapproved user receives a 403 from the API and a clear
message in the UI. To approve them:

```bash
aws cognito-idp admin-add-user-to-group \
  --user-pool-id <UserPoolId> \
  --username user@example.com \
  --group-name viewers
```

(or build a small admin page on top of `AdminAddUserToGroup` — left as a
future enhancement.)

### Hosting the frontend

The `frontend/` directory is plain static assets. Host it on:

* S3 + CloudFront (recommended; set `AllowedOrigin` to the CloudFront URL), or
* any static host of your choice.

Make sure `frontend/js/config.js` is updated with stack outputs before
uploading.

## API

All endpoints require `Authorization: <Cognito ID token>`.

| Method | Path                          | Who      | Description                             |
| ------ | ----------------------------- | -------- | --------------------------------------- |
| GET    | `/photos`                     | viewers+ | List published photos with thumb URLs   |
| GET    | `/photos/{photoId}`           | viewers+ | Get a single photo (full + thumb URLs)  |
| POST   | `/uploads`                    | admins   | Get a presigned PUT URL for an original |
| PUT    | `/photos/{photoId}/caption`   | admins   | Update caption + description            |

## Notes & trade-offs

* Captions are seeded automatically by Rekognition. If Rekognition fails or
  returns no labels above 75% confidence, the photo is still published with
  an empty caption that admins can fill in.
* The "approval" workflow is intentionally simple: new sign-ups are confirmed
  immediately so they can sign in, but they are not in any group, so the API
  rejects them. This keeps the gallery contents inaccessible to unapproved
  accounts without requiring any custom front-door logic.
* No public CDN for images — every image fetch goes through a signed URL with
  a 5-minute TTL. If you need broader sharing, switch the thumbnails bucket
  to be fronted by a CloudFront distribution with a signed-URL key group.
