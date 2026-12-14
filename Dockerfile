FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV NODE_OPTIONS=--experimental-sqlite
ENV PORT=8787
ENV HOST=0.0.0.0
ENV SQLITE_PATH=/data/roster.sqlite
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY public ./public
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "dist/adapters/node.js"]
