# Build context: repository root.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-workspace.yaml package.json .npmrc pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter @resonate/api... \
 && pnpm --filter @resonate/shared build \
 && pnpm --filter @resonate/api exec prisma generate \
 && pnpm --filter @resonate/api build

FROM node:22-alpine AS runtime
# FFmpeg is needed by the media worker (Phase 4), which runs from this same image.
RUN apk add --no-cache ffmpeg
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
