# Petie production update

The committed migrations add health-record attachment URLs, chat media, comment likes,
chat read state, actor/subject fields for like notification deduplication, and rescue QR tags.
Apply all pending migrations before starting the new API build.

On EC2, after pulling the committed branch, run:

```bash
chmod +x deploy/update-s3-low-memory.sh
./deploy/update-s3-low-memory.sh
```

The script now performs `prisma migrate deploy` before building/restarting PM2.
It stops on a migration, build, test, S3, PM2, or health-check failure.
The EC2 IAM role also needs `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` on `medical/*`
for new private medical images. Keep that prefix blocked from public S3 reads.
Older attachments created with the public upload route remain public until migrated.

Rescue QR tags require migration `202612210002_rescue_tags` before the new API starts.
The public finder form posts to `/api/v1/rescue-tags/:code/reports`; owners manage tags
under `/api/v1/pets/:petId/rescue-tag`. The finder is rate limited per visitor IP.
Keep `TRUST_PROXY=loopback` when Nginx proxies to the API on localhost so rate limits
use the visitor IP. Restrict direct access to the Node port.

Before public launch, configure a real HTTPS domain in the server `.env`:

```dotenv
NODE_ENV=production
PUBLIC_URL=https://api.example.com
CORS_ORIGIN=https://app.example.com
CORS_ALLOW_LOCALHOST=false
TRUST_PROXY=loopback
```

Terminate TLS at Nginx or an AWS Application Load Balancer, redirect HTTP to HTTPS,
and keep `.env`, PEM keys, Firebase credentials, and AWS credentials outside Git.
