import type {
  Connector,
  QueryRequest,
  QueryResponse,
  MutationRequest,
  MutationResponse,
  ExplainResponse,
  SchemaResponse,
} from '@hasura/ndc-sdk-typescript';
import { resolve } from 'path';
import type { ConnectorConfig } from './config.js';
import { loadConfigFromFile, validateEnvVariables } from './config.js';
import type { ConnectorState, McpClient } from './state.js';
import { createEmptyState, addClient, getClient } from './state.js';
import { createMcpClient } from './transport/index.js';
import { generateSchemaFromState } from './schema.js';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';

/**
 * Check if an error is a method not found error
 */
function isMethodNotFoundError(error: unknown): boolean {
  if (error instanceof McpError) {
    return error.code === ErrorCode.MethodNotFound;
  }
  return false;
}

/**
 * Initialize MCP clients from configuration
 */
async function initializeMcpClients(config: ConnectorConfig): Promise<ConnectorState> {
  const state = createEmptyState();

  // Connect to each MCP server
  for (const [serverName, serverConfig] of Object.entries(config.servers)) {
    try {
      // Create the MCP client
      const client = await createMcpClient(serverConfig, serverName);

      // List resources
      const resources = new Map();
      try {
        const resourcesResult = await client.listResources();
        for (const resource of resourcesResult.resources || []) {
          resources.set(resource.name || resource.uri, resource);
        }
      } catch (error) {
        const errMessage = `Failed to list resources for server ${serverName}: ${error instanceof Error ? error.message : String(error)}`;
        if (!isMethodNotFoundError(error)) {
          throw new Error(errMessage);
        }
        // If method not found, just log and continue with empty resources
        console.info(`Server ${serverName} does not support resources`);
      }

      // List tools
      const tools = new Map();
      try {
        console.log(`[${serverName}] Requesting tools list...`);
        const toolsResult = await client.listTools();

        console.log(`[${serverName}] Received ${toolsResult.tools?.length || 0} tools`);

        for (const tool of toolsResult.tools || []) {
          console.log(`[${serverName}] Tool: ${tool.name}`);
          console.log(`[${serverName}] Tool schema:`, JSON.stringify(tool, null, 2));

          // Sanitize tool inputSchema to fix common server-side issues
          if (tool.inputSchema) {
            // Fix: Convert string 'required' field to array
            if (typeof tool.inputSchema.required === 'string') {
              console.warn(`[${serverName}] Tool '${tool.name}' has invalid 'required' field (string instead of array), fixing...`);
              tool.inputSchema.required = [tool.inputSchema.required];
            }
            // Fix: Ensure required is an array if it exists
            if (tool.inputSchema.required && !Array.isArray(tool.inputSchema.required)) {
              console.warn(`[${serverName}] Tool '${tool.name}' has invalid 'required' field, converting to array...`);
              tool.inputSchema.required = [];
            }
          }
          tools.set(tool.name, tool);
        }
      } catch (error) {
        // Check if this is a Zod validation error
        if (error && typeof error === 'object' && 'issues' in error) {
          console.error(`[${serverName}] Tool schema validation error from server. The server is returning invalid tool schemas.`);
          console.error(`[${serverName}] Validation errors:`, JSON.stringify((error as any).issues, null, 2));

          // Try to extract the raw data from the error if available
          if ((error as any).data) {
            console.error(`[${serverName}] Raw data that failed validation:`, JSON.stringify((error as any).data, null, 2));
          }

          console.warn(`[${serverName}] Skipping tools due to invalid schemas. Please contact the server administrator to fix the tool schemas.`);
          // Continue with empty tools instead of failing
        } else {
          const errMessage = `Failed to list tools for server ${serverName}: ${error instanceof Error ? error.message : String(error)}`;
          if (!isMethodNotFoundError(error)) {
            throw new Error(errMessage);
          }
          // If method not found, just log and continue with empty tools
          console.info(`Server ${serverName} does not support tools`);
        }
      }

      // Add to state
      const mcpClient: McpClient = {
        client,
        resources,
        tools,
      };

      addClient(state, serverName, mcpClient);
    } catch (error) {
      throw new Error(
        `Failed to initialize MCP server '${serverName}': ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return state;
}

/**
 * Parse collection/function name to extract server name and resource/tool name
 */
function parseQualifiedName(name: string): { serverName: string; itemName: string } | null {
  const parts = name.split('__');
  if (parts.length !== 2) {
    return null;
  }
  return {
    serverName: parts[0],
    itemName: parts[1],
  };
}

/**
 * NDC MCP Connector implementation
 */
export class McpConnector implements Connector<ConnectorConfig, ConnectorState> {
  /**
   * Parse configuration from a directory
   */
  async parseConfiguration(configurationDir: string): Promise<ConnectorConfig> {
    const configPath = resolve(configurationDir, 'configuration.json');

    try {
      const config = await loadConfigFromFile(configPath);

      // Validate environment variables
      for (const [serverName, serverConfig] of Object.entries(config.servers)) {
        if (serverConfig.type === 'stdio') {
          const validation = validateEnvVariables(serverConfig.env);
          if (!validation.valid) {
            throw new Error(
              `Invalid environment variables for server '${serverName}': ${validation.errors.join(', ')}`
            );
          }
        } else if (serverConfig.type === 'http' || serverConfig.type === 'sse') {
          const validation = validateEnvVariables(serverConfig.headers);
          if (!validation.valid) {
            throw new Error(
              `Invalid environment variables in headers for server '${serverName}': ${validation.errors.join(', ')}`
            );
          }
        }
      }

      return config;
    } catch (error) {
      throw new Error(
        `Failed to parse configuration: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Initialize connector state
   */
  async tryInitState(
    configuration: ConnectorConfig,
    _registry: unknown
  ): Promise<ConnectorState> {
    return initializeMcpClients(configuration);
  }

  /**
   * Get connector capabilities
   */
  getCapabilities(_configuration: ConnectorConfig) {
    return {
      query: {
        variables: {},
        nestedFields: {},
      },
      mutation: {},
      relationships: {},
    };
  }

  /**
   * Get the schema
   */
  async getSchema(configuration: ConnectorConfig): Promise<SchemaResponse> {
    // Initialize temporary state to introspect MCP servers
    const state = await initializeMcpClients(configuration);

    // Generate schema from the introspected state
    return generateSchemaFromState(state, configuration);
  }

  /**
   * Fetch metrics (not implemented)
   */
  async fetchMetrics(_configuration: ConnectorConfig, _state: ConnectorState): Promise<undefined> {
    return undefined;
  }

  /**
   * Health check (always returns healthy)
   */
  async healthCheck(
    _configuration: ConnectorConfig,
    _state: ConnectorState
  ): Promise<undefined> {
    return undefined;
  }

  /**
   * Execute a query
   */
  async query(
    _configuration: ConnectorConfig,
    state: ConnectorState,
    request: QueryRequest
  ): Promise<QueryResponse> {
    const collectionName = request.collection;

    // Parse the collection or function name
    const parsed = parseQualifiedName(collectionName);
    if (!parsed) {
      throw new Error(`Invalid collection or function name: ${collectionName}`);
    }

    const { serverName, itemName } = parsed;

    // Find the client for this server
    const mcpClient = getClient(state, serverName);
    if (!mcpClient) {
      throw new Error(`Server not found: ${serverName}`);
    }

    // Check if this is a resource (collection) or a tool (function)
    const resource = mcpClient.resources.get(itemName);
    if (resource) {
      // This is a resource - read it
      const result = await mcpClient.client.readResource({ uri: resource.uri });

      // Convert content to a row
      const row = {
        content: result.contents,
      };

      return [
        {
          rows: [{__value : row}],
        },
      ];
    }

    // Check if this is a tool
    const tool = mcpClient.tools.get(itemName);
    if (tool) {
      // Extract arguments
      const args: Record<string, unknown> = {};
      for (const [argName, argValue] of Object.entries(request.arguments)) {
        if (argValue.type === 'literal') {
          args[argName] = argValue.value;
        }
      }

      // Execute the tool
      const result = await mcpClient.client.callTool({
        name: tool.name,
        arguments: args,
      });

      // Filter text content
      const textContents = (result.content as any[]).filter((c: any) => c.type === 'text');

      // Get structured content if available
      const structuredContent = result.structuredContent
        ? JSON.stringify(result.structuredContent)
        : null;

      const row = {
        content: textContents,
        structured_content: structuredContent,
      };

      return [
        {
          rows: [{__value : row}],
        },
      ];
    }

    throw new Error(`Resource or tool not found: ${itemName}`);
  }

  /**
   * Explain a query (not implemented)
   */
  async queryExplain(
    _configuration: ConnectorConfig,
    _state: ConnectorState,
    _request: QueryRequest
  ): Promise<ExplainResponse> {
    throw new Error('Query explain not supported');
  }

  /**
   * Execute a mutation
   */
  async mutation(
    _configuration: ConnectorConfig,
    state: ConnectorState,
    request: MutationRequest
  ): Promise<MutationResponse> {
    const operationResults = [];

    for (const operation of request.operations) {
      if (operation.type === 'procedure') {
        const procedureName = operation.name;

        // Parse the procedure name
        const parsed = parseQualifiedName(procedureName);
        if (!parsed) {
          throw new Error(`Invalid procedure name: ${procedureName}`);
        }

        const { serverName, itemName: toolName } = parsed;

        // Find the client for this server
        const mcpClient = getClient(state, serverName);
        if (!mcpClient) {
          throw new Error(`Server not found: ${serverName}`);
        }

        // Check if the tool exists
        const tool = mcpClient.tools.get(toolName);
        if (!tool) {
          throw new Error(`Tool not found: ${toolName}`);
        }

        // Extract arguments
        const args: Record<string, unknown> = {};
        for (const [argName, argValue] of Object.entries(operation.arguments)) {
          args[argName] = argValue;
        }

        // Execute the tool
        const result = await mcpClient.client.callTool({
          name: tool.name,
          arguments: args,
        });

        // Convert result
        const content = (result.content as any[]).map((c: any) => c);

        operationResults.push({
          type: 'procedure' as const,
          result: {
            content,
          },
        });
      }
    }

    return {
      operation_results: operationResults,
    };
  }

  /**
   * Explain a mutation (not implemented)
   */
  async mutationExplain(
    _configuration: ConnectorConfig,
    _state: ConnectorState,
    _request: MutationRequest
  ): Promise<ExplainResponse> {
    throw new Error('Mutation explain not supported');
  }
}
