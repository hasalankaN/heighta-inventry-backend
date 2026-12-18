FROM node:22-alpine AS builder
WORKDIR /usr/src/app
RUN corepack enable
COPY package.json yarn.lock* .yarnrc.yml ./
RUN yarn install
COPY . .
RUN yarn build

FROM node:22-alpine
WORKDIR /usr/src/app
ENV NODE_ENV=production
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/package.json ./package.json
EXPOSE 3000
CMD ["node", "--max-old-space-size=512", "dist/main.js"]
