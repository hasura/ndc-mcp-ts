# NDC-MCP Connector (TypeScript)

A Native Data Connector (NDC) that bridges Hasura DDN with Model Context Protocol (MCP) servers, exposing MCP resources as collections and tools as functions/procedures.

## Features

- **Dynamic Schema Generation**: Automatically generates NDC schema from MCP server introspection
- **Multiple Transports**: Supports stdio (local processes) and HTTP (remote servers)
- **Multiple Servers**: Connect to multiple MCP servers simultaneously
- **Resource Mapping**: MCP resources → NDC collections
- **Tool Execution**: MCP tools → NDC functions/procedures
- **Naming Convention**: `{server_name}__{resource_or_tool}` pattern
- **Type Safety**: Built with TypeScript for robust type checking
- **Rich Types**: Leverages Zod for runtime validation and type inference

## Quick Start

1. **Clone and build**:

   ```bash
   git clone https://github.com/hasura/ndc-mcp-ts.git
   cd ndc-mcp-ts
   npm install
   npm run build
   ```

2. **Configure servers** in `configuration/configuration.json`:

   ```json
   {
     "servers": {
       "filesystem": {
         "type": "stdio",
         "command": "npx",
         "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/directory"]
       },
       "remote": {
         "type": "http",
         "url": "http://localhost:8080/mcp",
         "headers": {
           "Authorization": "Bearer your-token"
         },
         "timeout_seconds": 30
       }
     },
     "defaultReadOnlyToolCalls": false
   }
   ```

   **Configuration Options:**
   - `servers`: Map of MCP server configurations (required)
   - `defaultReadOnlyToolCalls`: If `true`, all MCP tools are exposed as read-only functions (queries). If `false` (default), tools are classified based on naming conventions:
     - Tools starting with `get`, `list`, `find`, `search`, or `query` → Functions (read-only)
     - Other tools → Procedures (mutations)

3. **Start the connector**:

   ```bash
   just start
   # or: npm start
   ```

4. **Test the schema**:
   ```bash
   curl http://localhost:8080/schema | jq
   ```

## Configuration

The connector uses a single configuration file `configuration/configuration.json` where you define your MCP servers. The connector automatically introspects the servers at startup to discover available resources and tools.

### Transport Types

#### stdio

For local MCP servers (Node.js packages, Python scripts, etc.):

```json
{
  "type": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"],
  "env": {
    "DEBUG": "true",
    "API_KEY": { "fromEnv": "MY_API_KEY" }
  },
  "envFile": ".env"
}
```

#### http

For remote MCP servers using streamable HTTP transport:

```json
{
  "type": "http",
  "url": "http://localhost:8080/mcp",
  "headers": {
    "Authorization": { "fromEnv": "AUTH_TOKEN" }
  },
  "timeoutSeconds": 30
}
```

### Environment Variables

Environment variables can be specified in two ways:

1. **Literal values**: `"DEBUG": "true"`
2. **From environment**: `"API_KEY": { "fromEnv": "MY_API_KEY" }`

You can also load environment variables from a `.env` file using the `envFile` option.

## Using the `_meta` Parameter

All queries and mutations support an optional `_meta` argument that allows you to pass metadata to the MCP server. This follows the [MCP specification for metadata](https://modelcontextprotocol.io/specification/2025-06-18/basic#_meta).

The `_meta` parameter is automatically added to all functions and procedures as a **String type** and can be used to pass additional context to the MCP server, such as:
- Progress tokens for tracking long-running operations
- Custom metadata specific to your MCP server implementation

### Example Usage

When calling a tool through the NDC connector, you can include the `_meta` parameter as a **JSON string**:

```json
{
  "collection": "myserver__get_data",
  "query": {
    "fields": {
      "content": { "type": "column", "column": "content" }
    }
  },
  "arguments": {
    "id": { "type": "literal", "value": "123" },
    "_meta": {
      "type": "literal",
      "value": "{\"progressToken\": \"my-progress-token\", \"customField\": \"custom-value\"}"
    }
  }
}
```

The connector will automatically parse the JSON string and pass the resulting object to the MCP server's tool call, allowing the server to access this metadata during execution.

**Note:** The `_meta` parameter accepts a JSON string which is automatically parsed before being sent to the MCP server. If the string is not valid JSON, the connector will attempt to fix common issues (like missing braces) before parsing.

### Verifying `_meta` in Schema

After rebuilding and restarting the server, you can verify that `_meta` is present in the schema:

**Using PowerShell:**
```powershell
.\check-meta-in-schema.ps1
```

**Using curl:**
```bash
curl http://localhost:8080/schema | jq '.functions[0].arguments._meta'
```

**Quick restart script:**
```powershell
# PowerShell
.\restart-server.ps1

# Bash
./restart-server.sh
```

## Development

```bash
# Build
just build

# Format code
just format

# Run tests
just test

# Type check
just typecheck

# Start the connector
just start
```

## Prerequisites

- Node.js 20.0.0 or higher
- npm or yarn
- MCP servers to connect to

## Docker

### Building the Docker Image

#### Using Just

```bash
# Build with a specific tag
just docker-build v0.1.0

# Push to registry
just docker-push v0.1.0
```

#### Using Docker directly

```bash
docker build -t ghcr.io/hasura/ndc-mcp-ts:latest .
```

#### Using GitHub Actions

The repository includes a GitHub Actions workflow for building and pushing multi-arch Docker images:

1. Go to **Actions** tab in your GitHub repository
2. Select **Build and Push Multi-arch Docker Image** workflow
3. Click **Run workflow**
4. Enter the version (e.g., `v0.1.0`)
5. The workflow will build for `linux/amd64` and `linux/arm64` platforms

### Running with Docker

```bash
docker run -p 8080:8080 \
  -v $(pwd)/configuration:/etc/connector \
  ghcr.io/hasura/ndc-mcp-ts:latest
```

### Docker Compose

```yaml
version: '3.8'
services:
  mcp-connector:
    image: ghcr.io/hasura/ndc-mcp-ts:latest
    ports:
      - '8080:8080'
    volumes:
      - ./configuration:/etc/connector
    environment:
      - HASURA_CONFIGURATION_DIRECTORY=/etc/connector
```

## Architecture

The connector is organized into several modules:

- **config.ts**: Configuration types and parsing with Zod validation
- **state.ts**: State management for MCP clients
- **transport/**: Transport layer implementations (stdio, HTTP, SSE)
- **schema.ts**: NDC schema generation from MCP introspection
- **connector.ts**: Main connector implementation
- **index.ts**: Entry point

## Testing

The project includes comprehensive tests:

```bash
# Run all tests
npm test

# Run tests with coverage
npm test -- --coverage

# Run specific test file
npm test -- config.test.ts
```

## Connector Packaging

The connector uses `ManagedDockerBuild` packaging, which means Hasura DDN will build a Docker image that extends the base connector image with your configuration and optional runtime dependencies.

To package the connector for deployment:

```bash
# Package the connector definition
just pack-connector
# or: tar -czf connector-definition.tgz -C connector-definition .
```

The `connector-definition` directory contains:
- `configuration.json`: Default configuration (empty servers object)
- `.dockerignore`: Files to exclude from Docker build
- `.hasura-connector/`:
  - `connector-metadata.yaml`: Connector metadata and packaging definition
  - `Dockerfile`: Extends the base image (`ghcr.io/hasura/ndc-mcp-ts:v0.1.0`) with configuration

### Customizing the Connector

The `Dockerfile` in `.hasura-connector/` allows you to:
- Install additional MCP servers (Node.js or Python-based)
- Add custom runtime dependencies
- Pre-configure MCP server installations

See the comments in `connector-definition/.hasura-connector/Dockerfile` for examples.

## Examples

### Example Configuration Files

See the `examples/` directory for sample configurations:

- `config-stdio.json`: stdio transport example
- `config-http.json`: HTTP transport example
- `config-multiple.json`: Multiple servers example

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - see LICENSE file for details.

## Related Projects

- [Model Context Protocol](https://modelcontextprotocol.io) - MCP specification
- [Hasura DDN](https://hasura.io/ddn) - Hasura Data Delivery Network
