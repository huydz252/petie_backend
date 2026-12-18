#!/usr/bin/env bash
set -eu
cd /home/ubuntu/petie_backend
# Bound Node heap on a small EC2 instance; skip audit and install hooks during installation.
export NODE_OPTIONS='--max-old-space-size=192'
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/prisma/build/index.js generate
# Apply committed database migrations before booting the new API version.
node node_modules/prisma/build/index.js migrate deploy
NODE_OPTIONS='--max-old-space-size=512' npm run build
node --test dist/tests/geolocation.test.js dist/tests/cors-policy.test.js dist/tests/s3.test.js dist/tests/api.test.js
node dist/scripts/check-s3.js --write
pm2 restart petie-backend --update-env
curl --fail --silent http://127.0.0.1:5000/health
