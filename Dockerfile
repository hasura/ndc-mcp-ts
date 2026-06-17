# Multi-stage build for TypeScript-based MCP connector for Hasura DDN Engine

FROM us-docker.pkg.dev/hasura-container-images/external-images/docker.io/library/node:20-alpine-stable AS builder

# Install build dependencies
RUN apk add --no-cache bash

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies with cache mount
RUN --mount=type=cache,target=/root/.npm npm ci

# Copy source code
COPY tsconfig.json ./
COPY src/ ./src/

# Build the application
RUN npm run build

# Production stage
FROM us-docker.pkg.dev/hasura-container-images/external-images/docker.io/library/node:20-alpine-stable

# Install runtime dependencies
RUN apk add --no-cache bash ca-certificates

# Update npm to latest version
RUN npm update -g npm

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install production dependencies only
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

# Copy built application from builder
COPY --from=builder /app/dist ./dist

# Install the binary globally
RUN npm install -g .

# Create configuration directory
RUN mkdir -p /etc/connector && \
    chown -R node:node /etc/connector

# Switch to non-root user
USER node

# Set environment variable for configuration directory
ENV HASURA_CONFIGURATION_DIRECTORY=/etc/connector

# Note: .env file should be mounted at runtime or environment variables should be passed
# Example: docker run -v $(pwd)/.env:/app/.env ...
# Or: docker run --env-file .env ...

# Expose the default port
EXPOSE 8080

# Set default command
CMD ["mcp-connector", "serve", "--configuration", "/etc/connector"]

