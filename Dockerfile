FROM node:24-alpine AS build
WORKDIR /app
# 国内服务器可传入 --build-arg NPM_REGISTRY=https://registry.npmmirror.com/ 加速依赖安装
ARG NPM_REGISTRY=https://registry.npmjs.org/
RUN npm install -g pnpm@11 --registry=$NPM_REGISTRY
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm config set registry "$NPM_REGISTRY" && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && node --test scripts/integration.test.mjs

FROM docker:cli AS cli
FROM node:24-alpine AS runner
RUN apk add --no-cache su-exec python3
COPY --from=cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN docker compose version && python3 -c "import sqlite3"
COPY deploy/updater.py docker-compose.yml /app/
WORKDIR /app
ARG BUILD_SHA
ARG BUILD_DATE
ENV BUILD_SHA=$BUILD_SHA BUILD_DATE=$BUILD_DATE
ENV NODE_ENV=production
ENV PORT=8787
ENV DATA_DIR=/app/data
ENV TZ=Asia/Shanghai
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/scripts ./scripts
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /app/data/backups
EXPOSE 8787
VOLUME ["/app/data"]
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/server/server/index.js"]
