#### DEPENDENCIES ####

FROM node:22-alpine AS dependencies

RUN mkdir /app
WORKDIR /app

COPY prisma ./prisma
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn

RUN corepack enable && yarn install --immutable


#### BUILDER ####
FROM node:22-alpine AS builder

WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .

RUN corepack enable && yarn prisma generate --schema ./prisma/schema.prisma
RUN corepack enable && yarn build


#### RUNNER ####
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/next.config.mjs ./
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma

USER nextjs

ENV PORT=3000
EXPOSE 3000
CMD ["npx", "next", "start"]
