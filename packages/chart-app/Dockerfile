FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json vite.config.ts mcp-app.html portfolio-app.html ./
COPY src ./src
RUN INPUT=mcp-app.html npx vite build && INPUT=portfolio-app.html npx vite build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json server.ts ./
COPY src ./src
EXPOSE 3001
CMD ["npx", "tsx", "server.ts"]
