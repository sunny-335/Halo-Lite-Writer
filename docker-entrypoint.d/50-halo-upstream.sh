#!/bin/sh
# 按 HALO_UPSTREAM 生成 /halo-api 反向代理配置。
# 未设置该变量时，保持 nginx.conf 中的 502 兜底配置。
set -eu

TEMPLATE=/etc/nginx/halo/nginx.conf.template
OUTPUT=/etc/nginx/conf.d/default.conf
UPSTREAM="${HALO_UPSTREAM:-}"
UPSTREAM="${UPSTREAM%/}"

if [ ! -f "$TEMPLATE" ]; then
  echo "[halo] 模板不存在：$TEMPLATE" >&2
  exit 1
fi

BLOCK="$(mktemp)"

if [ -n "$UPSTREAM" ]; then
  HOST="$(printf '%s' "$UPSTREAM" | sed -e 's#^[A-Za-z][A-Za-z0-9+.-]*://##' -e 's#/.*##')"
  cat >"$BLOCK" <<'EOF'
  location ^~ /halo-api/ {
    proxy_pass __UPSTREAM__/;
    proxy_set_header Host __HOST__;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_ssl_server_name on;
    proxy_connect_timeout 15s;
    proxy_read_timeout 120s;
    proxy_request_buffering off;
    client_max_body_size 100m;
  }
EOF
  sed -i "s#__UPSTREAM__#${UPSTREAM}#g; s#__HOST__#${HOST}#g" "$BLOCK"
  echo "[halo] /halo-api -> ${UPSTREAM}"
else
  cat >"$BLOCK" <<'EOF'
  location ^~ /halo-api/ {
    default_type application/json;
    return 502 '{"detail":"Halo reverse proxy is not configured"}';
  }
EOF
  echo "[halo] 未设置 HALO_UPSTREAM，/halo-api 保持 502"
fi

awk -v block="$BLOCK" '
  /# >>> halo-api/ { skip = 1; while ((getline line < block) > 0) print line; close(block); next }
  /# <<< halo-api/ { skip = 0; next }
  skip != 1 { print }
' "$TEMPLATE" >"$OUTPUT"

rm -f "$BLOCK"

nginx -t
