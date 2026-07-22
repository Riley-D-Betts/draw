FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# npm 10's arborist can crash on this dependency tree (see README); fall back
# to a legacy-peer-deps install so the image always builds.
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund --legacy-peer-deps
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000
COPY --from=build /app/.output ./.output
VOLUME /data
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
