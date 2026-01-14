# Docker Deployment Guide

This guide explains how to build and run the NDC MCP TypeScript connector using Docker.

## Building the Docker Image

```bash
docker build -t ndc-mcp-ts:latest .
```

## Running with Docker

The connector requires configuration files and optionally a `.env` file for environment variables.

### Option 1: Using Environment Variables (Recommended)

Pass environment variables directly using `--env-file` or `-e` flags:

```bash
docker run -d \
  --name mcp-connector \
  -p 8080:8080 \
  --env-file .env \
  -v $(pwd)/configuration:/etc/connector \
  ndc-mcp-ts:latest
```

### Option 2: Mounting .env File

Mount the `.env` file into the container:

```bash
docker run -d \
  --name mcp-connector \
  -p 8080:8080 \
  -v $(pwd)/.env:/app/.env \
  -v $(pwd)/configuration:/etc/connector \
  ndc-mcp-ts:latest
```

### Option 3: Individual Environment Variables

Pass environment variables individually:

```bash
docker run -d \
  --name mcp-connector \
  -p 8080:8080 \
  -e REMOTE_SERVER_URL=https://api.example.com/sse \
  -e REMOTE_OAUTH_TOKEN_URL=https://oauth.example.com/token \
  -e REMOTE_OAUTH_CLIENT_ID=your-client-id \
  -e REMOTE_OAUTH_CLIENT_SECRET=your-client-secret \
  -v $(pwd)/configuration:/etc/connector \
  ndc-mcp-ts:latest
```

## Docker Compose

Create a `docker-compose.yml` file:

```yaml
version: '3.8'

services:
  mcp-connector:
    build: .
    ports:
      - "8080:8080"
    env_file:
      - .env
    volumes:
      - ./configuration:/etc/connector
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost:8080/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
```

Then run:

```bash
docker-compose up -d
```

## Environment Variables

The connector loads environment variables in this order:

1. **System environment variables** (passed via `-e` or `--env-file`)
2. **`.env` file** (if mounted at `/app/.env`)
3. **Fallback to existing environment**

### Required Environment Variables (if using OAuth)

```bash
# Server Configuration
REMOTE_SERVER_URL=https://your-server.com/sse
REMOTE_SERVER_TIMEOUT=30

# OAuth Configuration (optional)
REMOTE_OAUTH_TOKEN_URL=https://oauth-provider.com/token
REMOTE_OAUTH_CLIENT_ID=your-client-id
REMOTE_OAUTH_CLIENT_SECRET=your-client-secret
REMOTE_OAUTH_GRANT_TYPE=client_credentials
```

## Volume Mounts

### Configuration Directory (Required)

Mount your configuration directory to `/etc/connector`:

```bash
-v $(pwd)/configuration:/etc/connector
```

This directory should contain:
- `configuration.json` - Main configuration file

### .env File (Optional)

Mount your `.env` file to `/app/.env`:

```bash
-v $(pwd)/.env:/app/.env
```

## Security Best Practices

1. **Never commit `.env` files** - Add `.env` to `.gitignore`
2. **Use secrets management** - For production, use Docker secrets or Kubernetes secrets
3. **Use `--env-file`** - Preferred over mounting `.env` file
4. **Limit permissions** - The container runs as non-root user `node`

## Docker Secrets (Production)

For production deployments, use Docker secrets:

```bash
# Create secrets
echo "your-client-id" | docker secret create oauth_client_id -
echo "your-client-secret" | docker secret create oauth_client_secret -

# Update docker-compose.yml
services:
  mcp-connector:
    secrets:
      - oauth_client_id
      - oauth_client_secret
    environment:
      REMOTE_OAUTH_CLIENT_ID_FILE: /run/secrets/oauth_client_id
      REMOTE_OAUTH_CLIENT_SECRET_FILE: /run/secrets/oauth_client_secret

secrets:
  oauth_client_id:
    external: true
  oauth_client_secret:
    external: true
```

## Troubleshooting

### Check logs

```bash
docker logs mcp-connector
```

### Verify environment variables

```bash
docker exec mcp-connector env | grep REMOTE
```

### Test connectivity

```bash
curl http://localhost:8080/health
```

### Interactive shell

```bash
docker exec -it mcp-connector sh
```

## Multi-Stage Build

The Dockerfile uses a multi-stage build:

1. **Builder stage** - Compiles TypeScript to JavaScript
2. **Production stage** - Runs the compiled application with minimal dependencies

This results in a smaller, more secure production image.

