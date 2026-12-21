# Jester's Gambit: one container serves the web app and the WebSocket game server on one port.
#   docker build -t jesters-gambit .
#   docker run -p 8080:8080 -v jg-data:/data jesters-gambit      → http://localhost:8080
# Rooms are saved to /data/rooms.json (H01): mount a volume there so games survive redeploys.
# Hosts that pick the port themselves (Render sets PORT=10000) override PORT at run time; the server
# reads PORT and HOST from the environment. Without a disk (Render free), set ROOMS_FILE=/tmp/rooms.json.

# ---- build: install everything and build the web app ----------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/game-engine/package.json packages/game-engine/
COPY packages/shared-types/package.json packages/shared-types/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npm run build:web

# ---- run: production dependencies, the TypeScript sources (Node runs them directly) and the built web app
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 ROOMS_FILE=/data/rooms.json
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/game-engine/package.json packages/game-engine/
COPY packages/shared-types/package.json packages/shared-types/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev && npm cache clean --force
COPY packages/game-engine/src packages/game-engine/src
COPY packages/shared-types/src packages/shared-types/src
COPY apps/server/src apps/server/src
COPY --from=build /app/apps/web/dist apps/web/dist
VOLUME /data
EXPOSE 8080
# Runs as root so it can write to a freshly mounted volume. Node handles SIGTERM: it saves the rooms and exits.
CMD ["node", "apps/server/src/index.ts"]
