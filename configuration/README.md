# MCP Server Configuration Guide

This directory contains configuration files for the NDC MCP TypeScript connector.

## Configuration Files

- **`configuration.json`** - Main configuration file (currently configured with OAuth)
- **`configuration.example.json`** - Original example configuration
- **`configuration.example-no-oauth.json`** - Example without OAuth (static tokens only)
- **`configuration.example-mixed.json`** - Example with mixed OAuth and non-OAuth servers

## OAuth Configuration (Optional)

OAuth is **completely optional**. You can configure servers in three ways:

### 1. With OAuth (Dynamic Token Fetching)

Use this when your server requires OAuth client credentials flow:

```json
{
  "servers": {
    "my-oauth-server": {
      "type": "http",
      "url": {
        "fromEnv": "SERVER_URL"
      },
      "headers": {},
      "timeoutSeconds": 30,
      "oauth": {
        "tokenUrl": {
          "fromEnv": "OAUTH_TOKEN_URL"
        },
        "clientId": {
          "fromEnv": "OAUTH_CLIENT_ID"
        },
        "clientSecret": {
          "fromEnv": "OAUTH_CLIENT_SECRET"
        },
        "grantType": {
          "fromEnv": "OAUTH_GRANT_TYPE"
        }
      }
    }
  }
}
```

### 2. With Static Tokens (No OAuth)

Use this when you have a static bearer token or API key:

```json
{
  "servers": {
    "my-simple-server": {
      "type": "http",
      "url": "https://api.example.com/mcp",
      "headers": {
        "Authorization": "Bearer your-static-token",
        "X-API-KEY": "your-api-key"
      },
      "timeoutSeconds": 30
    }
  }
}
```

### 3. With Environment Variables (No OAuth)

Use this to keep tokens in `.env` file without OAuth:

```json
{
  "servers": {
    "my-env-server": {
      "type": "http",
      "url": {
        "fromEnv": "SERVER_URL"
      },
      "headers": {
        "Authorization": {
          "fromEnv": "SERVER_TOKEN"
        }
      },
      "timeoutSeconds": 30
    }
  }
}
```

Then in your `.env` file:
```bash
SERVER_URL=https://api.example.com/mcp
SERVER_TOKEN=Bearer your-token-here
```

## Mixed Configuration

You can mix and match! Some servers can use OAuth while others use static tokens:

```json
{
  "servers": {
    "oauth-server": {
      "type": "http",
      "url": "https://oauth-api.example.com/mcp",
      "oauth": { ... }
    },
    "static-server": {
      "type": "http",
      "url": "https://simple-api.example.com/mcp",
      "headers": {
        "Authorization": "Bearer static-token"
      }
    }
  }
}
```

## Environment Variables

Create a `.env` file in the root directory (copy from `.env.example`):

```bash
cp .env.example .env
```

Then edit `.env` with your actual credentials.

**Important:** The `.env` file should be added to `.gitignore` to prevent committing secrets.

## Server Types

- **`sse`** - Server-Sent Events transport
- **`http`** - Streamable HTTP transport

Both types support OAuth and static authentication.

## OAuth Token Management

When OAuth is configured:
- **Automatic Token Refresh**: Tokens are automatically refreshed 5 minutes before expiration
- **Background Monitoring**: Token expiration is checked every 2 minutes
- **Automatic Reconnection**: When a token is refreshed, the MCP client automatically reconnects with the new token
- **Token Caching**: Tokens are cached per server to avoid unnecessary requests
- **Logging**: All token refresh events are logged for monitoring

**How it works:**
1. Initial token is fetched when the server starts
2. A background scheduler monitors token expiration
3. When a token is about to expire (5 minutes before), it:
   - Fetches a new token from the OAuth server
   - Reconnects the MCP client with the fresh token
   - Re-fetches resources and tools from the server
4. The process repeats automatically, keeping connections alive indefinitely

**No manual intervention required** - the connector handles token refresh automatically!

## Examples

See the example configuration files in this directory:
- `configuration.example-no-oauth.json` - Servers without OAuth
- `configuration.example-mixed.json` - Mixed OAuth and non-OAuth servers

