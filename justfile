# NDC MCP Connector (TypeScript) Justfile

# Install dependencies
install:
    npm install

# Build the project
build:
    npm run build

# Run in development mode
dev:
    npm run dev

# Start the connector
start:
    npm start

# Format code
format:
    npm run format

# Run tests
test:
    npm test

# Run tests in watch mode
test-watch:
    npm run test:watch

# Type check
typecheck:
    npm run typecheck

# Clean build artifacts
clean:
    rm -rf dist
    rm -rf coverage
    rm -rf node_modules

# Build Docker image with specified tag
docker-build TAG:
    docker build -t ghcr.io/hasura/ndc-mcp-ts:{{TAG}} .

# Push Docker image to ghcr.io repository
docker-push TAG:
    docker push ghcr.io/hasura/ndc-mcp-ts:{{TAG}}

# Run Docker container locally
docker-run TAG:
    docker run -p 8080:8080 \
        -v $(pwd)/configuration:/etc/connector \
        ghcr.io/hasura/ndc-mcp-ts:{{TAG}}

# Package connector definition into a tarball
pack-connector:
    tar -czf connector-definition.tgz -C connector-definition .

# Run all checks (format, typecheck, test)
check: format typecheck test

# Prepare for release (clean, install, build, test)
prepare-release: clean install build test

