#!/usr/bin/env bash
# Dev helper: signs a 10-minute local admin JWT with admin-be's local JWT_SECRET and calls the refunds routes.
# Usage: scripts/admin-get.sh [path-query under /admin/onecard/]   (default: refunds?status=to_send). admin-be must be running.
set -euo pipefail
ADMIN_BE=${ADMIN_BE:-$(dirname "$0")/../../tonpass-wallet-admin-be}
PORT=$(grep ^PORT= $ADMIN_BE/.env | cut -d= -f2-)
SECRET=$(grep ^JWT_SECRET= $ADMIN_BE/.env | cut -d= -f2-)
URI=$(grep ^MONGO_URI= $ADMIN_BE/.env | cut -d= -f2-)
ADMIN=$(mongosh "$URI" --quiet --eval 'const a=db.admins.findOne({isActive:true},{username:1}); print(String(a._id)+" "+a.username)')
TOKEN=$(SECRET="$SECRET" ADMIN="$ADMIN" node -e '
const c=require("crypto");const [sub,username]=process.env.ADMIN.split(" ");
const b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");const now=Math.floor(Date.now()/1000);
const h=b({alg:"HS256",typ:"JWT"}),p=b({sub,type:"admin",username,iat:now,exp:now+600});
console.log(h+"."+p+"."+c.createHmac("sha256",process.env.SECRET).update(h+"."+p).digest("base64url"))')
curl -s -H "Authorization: Bearer $TOKEN" "localhost:$PORT/admin/onecard/${1:-refunds?status=to_send}"
echo
