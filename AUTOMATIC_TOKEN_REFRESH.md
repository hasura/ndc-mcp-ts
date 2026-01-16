# Automatic OAuth Token Refresh

## Overview

The NDC MCP TypeScript connector now includes **automatic OAuth token refresh** to prevent 401 Unauthorized errors when tokens expire. This feature is enabled by default for all servers configured with OAuth.

## Problem Solved

Previously, OAuth tokens would expire after ~59 minutes (typically 1 hour), causing:
- 401 Unauthorized errors
- Connection failures
- Need to manually restart the server

The only workaround was to restart the server periodically, which was not ideal for production environments.

## Solution

The connector now automatically:
1. **Monitors token expiration** - Checks every 2 minutes
2. **Refreshes tokens proactively** - Fetches new tokens 5 minutes before expiration
3. **Reconnects clients** - Automatically reconnects MCP clients with fresh tokens
4. **Re-fetches metadata** - Updates resources and tools after reconnection

## How It Works

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Connector Initialization                  │
│  1. Fetch initial OAuth token                               │
│  2. Create MCP client with token                            │
│  3. Setup automatic token refresh scheduler                 │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│              Background Token Refresh Scheduler              │
│  • Runs every 2 minutes                                     │
│  • Checks token expiration time                             │
│  • Triggers refresh when < 5 minutes remaining              │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    Token Refresh Process                     │
│  1. Fetch new token from OAuth server                       │
│  2. Close old MCP client connection                         │
│  3. Create new MCP client with fresh token                  │
│  4. Re-fetch resources and tools                            │
│  5. Update state with new client                            │
└─────────────────────────────────────────────────────────────┘
```

### Key Components

#### 1. **oauth.ts** - Token Management
- `getOAuthToken()` - Fetches and caches tokens
- `scheduleTokenRefresh()` - Sets up background refresh scheduler
- `getCachedToken()` - Retrieves cached token info

#### 2. **refresh.ts** - Client Reconnection
- `setupTokenRefresh()` - Initializes automatic refresh for a client
- `reconnectClient()` - Handles client reconnection with new token
- `getTokenExpirationInfo()` - Provides token status for debugging

#### 3. **state.ts** - State Management
- Extended `McpClient` interface to include:
  - `config` - Server configuration for reconnection
  - `serverName` - Server identifier
  - `refreshTimerId` - Timer ID for cleanup

#### 4. **connector.ts** - Integration
- Calls `setupTokenRefresh()` after client initialization
- Logs token expiration info on startup

## Configuration

**No configuration needed!** If you have OAuth configured, automatic refresh is enabled by default.

Example configuration (unchanged):
```json
{
  "servers": {
    "my-server": {
      "type": "sse",
      "url": { "fromEnv": "SERVER_URL" },
      "oauth": {
        "tokenUrl": { "fromEnv": "OAUTH_TOKEN_URL" },
        "clientId": { "fromEnv": "OAUTH_CLIENT_ID" },
        "clientSecret": { "fromEnv": "OAUTH_CLIENT_SECRET" },
        "grantType": { "fromEnv": "OAUTH_GRANT_TYPE" }
      }
    }
  }
}
```

## Monitoring

### Logs to Watch

**Successful token refresh:**
```
[OAuth] Scheduled token refresh for remote (checking every 2 minutes)
[OAuth] Token for remote still valid (54m 23s remaining)
[OAuth] Token for remote expiring soon (4m 30s remaining), refreshing...
[OAuth] Token fetched successfully, expires in 3600 seconds
[Refresh] Token refreshed for remote, reconnecting client...
[Refresh] Closed old client for remote
[Refresh] Created new client for remote
[Refresh] Refreshed 5 resources for remote
[Refresh] Refreshed 12 tools for remote
[Refresh] Successfully reconnected client for remote
```

**Token refresh failure:**
```
[OAuth] Failed to refresh token for remote: <error details>
```

### Health Monitoring

You can monitor token health by checking the logs for:
- Token expiration times
- Refresh success/failure
- Reconnection status

## Benefits

✅ **No manual intervention** - Tokens refresh automatically
✅ **Continuous uptime** - Connections stay alive indefinitely
✅ **Production-ready** - No need for periodic restarts
✅ **Transparent** - Works with existing OAuth configurations
✅ **Resilient** - Handles refresh failures gracefully

## Troubleshooting

### Token refresh fails

**Check:**
1. OAuth server is reachable
2. Credentials are still valid
3. Network connectivity is stable

**Logs:**
```
[OAuth] Failed to refresh token for remote: <error>
```

### Client reconnection fails

**Check:**
1. MCP server is still running
2. Server accepts new connections
3. Network path is available

**Logs:**
```
[Refresh] Failed to reconnect client for remote: <error>
```

## Technical Details

- **Refresh interval**: Every 2 minutes
- **Refresh threshold**: 5 minutes before expiration
- **Token cache**: In-memory, per-server
- **Reconnection**: Full client recreation with new token
- **Cleanup**: Timers are cleared when clients are closed

## Future Enhancements

Potential improvements:
- Configurable refresh interval and threshold
- Exponential backoff for failed refreshes
- Metrics/telemetry for token refresh events
- Health check endpoint for token status

