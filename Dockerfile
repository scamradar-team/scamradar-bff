FROM node:24.11.0-alpine AS validation
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY contracts ./contracts
COPY scripts ./scripts
COPY tests ./tests
COPY docs ./docs
RUN npm run validate
