FROM node:24.16.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY contracts ./contracts
RUN npm run build

FROM build AS validation
COPY tests ./tests
COPY docs ./docs
RUN npm run validate

FROM build AS production-dependencies
RUN npm prune --omit=dev --ignore-scripts

FROM node:24.16.0-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node contracts ./contracts
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/server/main.js"]
