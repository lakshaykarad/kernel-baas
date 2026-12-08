# Builder -> build application, Runner -> Run application
FROM node:22-slim AS builder

WORKDIR /app

RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY . .

# install dependencies -> Express, Prisma, TypeScript, KafkaJS, Redis, Nodemailer, TSX
RUN npm ci
# Generate Prisma Client 
RUN npx prisma generate --schema=apps/backend/prisma/schema.prisma
# Compile TypeScript into JavaScript
RUN npm run build -w backend

# Remove unnecessary downloaded packages
RUN cp -r /app/node_modules/.prisma /tmp/.prisma \
    && npm prune --omit=dev \
    && rm -rf /app/node_modules/.prisma \
    && mv /tmp/.prisma /app/node_modules/.prisma \
    && mkdir -p /app/apps/backend/node_modules


# Stage 2 -> Production Runtime
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package.json ./
COPY --from=builder /app/apps/backend/package.json ./apps/backend/
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder /app/apps/backend/prisma ./apps/backend/prisma

USER node

EXPOSE 8000

CMD ["node", "apps/backend/dist/apps/backend/src/index.js"]