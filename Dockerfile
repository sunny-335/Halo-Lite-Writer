# 构建阶段固定使用宿主机构建平台，避免 arm64 在 QEMU 模拟下执行 npm ci 卡死。
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run test && npm run build

FROM node:24-alpine
WORKDIR /app

ENV NODE_ENV=production \
    PORT=80 \
    DATA_DIR=/app/data

COPY --from=build /app/dist ./dist
COPY server ./server

RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1

CMD ["node", "server/index.mjs"]
