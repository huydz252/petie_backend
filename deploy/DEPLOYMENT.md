# Petie production update

This release adds one Prisma migration:

- health-record attachment URLs;
- optional image URLs for chat messages.

On EC2, after pulling the committed branch, run:

```bash
chmod +x deploy/update-s3-low-memory.sh
./deploy/update-s3-low-memory.sh
```

The script now performs `prisma migrate deploy` before building/restarting PM2.
It stops on a migration, build, test, S3, PM2, or health-check failure.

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
