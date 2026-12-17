#!/usr/bin/env bash
# Dev helper: signs a 10-minute local user JWT with wallet-be's local JWT_SECRET and GETs /tevau-card/<path>.
# Usage: scripts/wallet-get.sh <user ObjectId> <path under /tevau-card/>   e.g. me, orders, 3ds/pending. wallet-be must be running.
set -euo pipefail
WALLET_BE=${WALLET_BE:-$(dirname "$0")/../../tonpass-wallet-be}
USER_ID=$1
PORT=$(grep ^PORT= $WALLET_BE/.env | cut -d= -f2-)
SECRET=$(grep ^JWT_SECRET= $WALLET_BE/.env | cut -d= -f2-)
TOKEN=$(SECRET="$SECRET" SUB="$USER_ID" node -e '
const c=require("crypto");const b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");const now=Math.floor(Date.now()/1000);
const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.env.SUB,iat:now,exp:now+600});
console.log(h+"."+p+"."+c.createHmac("sha256",process.env.SECRET).update(h+"."+p).digest("base64url"))')
curl -s -H "Authorization: Bearer $TOKEN" "localhost:$PORT/tevau-card/$2"
echo
