import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Resource, Tool } from '@modelcontextprotocol/sdk/types.js';
import type { McpServerName, McpServerConfig } from './config.js';

/**
 * Represents a connected MCP client with its resources and tools
 */
export interface McpClient {
  /**
   * The MCP client instance
   */
  client: Client;

  /**
   * Resources provided by this server (keyed by resource name/URI)
   */
  resources: Map<string, Resource>;

  /**
   * Tools provided by this server (keyed by tool name)
   */
  tools: Map<string, Tool>;

  /**
   * Server configuration (needed for reconnection)
   */
  config: McpServerConfig;

  /**
   * Server name (needed for reconnection)
   */
  serverName: string;

  /**
   * Token refresh timer ID (if OAuth is configured)
   */
  refreshTimerId?: NodeJS.Timeout;
}

/**
 * The state of the connector containing all connected MCP clients
 */
export interface ConnectorState {
  /**
   * Connected MCP clients (keyed by server name)
   */
  clients: Map<McpServerName, McpClient>;
}

/**
 * Create an empty connector state
 */
export function createEmptyState(): ConnectorState {
  return {
    clients: new Map(),
  };
}

/**
 * Add a client to the connector state
 */
export function addClient(
  state: ConnectorState,
  serverName: McpServerName,
  client: McpClient
): void {
  state.clients.set(serverName, client);
}

/**
 * Get a client from the connector state
 */
export function getClient(
  state: ConnectorState,
  serverName: McpServerName
): McpClient | undefined {
  return state.clients.get(serverName);
}

/**
 * Check if a server exists in the state
 */
export function hasServer(state: ConnectorState, serverName: McpServerName): boolean {
  return state.clients.has(serverName);
}

/**
 * Get all server names from the state
 */
export function getServerNames(state: ConnectorState): McpServerName[] {
  return Array.from(state.clients.keys());
}

/**
 * Close all MCP clients in the state
 */
export async function closeAllClients(state: ConnectorState): Promise<void> {
  const closePromises: Promise<void>[] = [];

  for (const mcpClient of state.clients.values()) {
    // Clear refresh timer if it exists
    if (mcpClient.refreshTimerId) {
      clearInterval(mcpClient.refreshTimerId);
    }
    closePromises.push(mcpClient.client.close());
  }

  await Promise.all(closePromises);
  state.clients.clear();
}

