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
import { setupTokenRefresh, getTokenExpirationInfo } from './refresh.js';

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
        config: serverConfig,
        serverName,
      };

      addClient(state, serverName, mcpClient);

      // Setup automatic token refresh for OAuth-enabled servers
      setupTokenRefresh(mcpClient);

      // Log token expiration info if available
      const expirationInfo = getTokenExpirationInfo(serverName);
      if (expirationInfo) {
        console.log(`[${serverName}] ${expirationInfo}`);
      }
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

    console.log('=== [QUERY] Starting query request ===');
    console.log('[QUERY] Collection:', collectionName);
    console.log('[QUERY] Arguments:', JSON.stringify(request.arguments, null, 2));
    console.log('[QUERY] Query fields:', JSON.stringify(request.query?.fields, null, 2));

    // Parse the collection or function name
    const parsed = parseQualifiedName(collectionName);
    if (!parsed) {
      console.error('[QUERY] ERROR: Invalid collection/function name:', collectionName);
      throw new Error(`Invalid collection or function name: ${collectionName}`);
    }

    const { serverName, itemName } = parsed;
    console.log('[QUERY] Parsed - Server:', serverName, 'Item:', itemName);

    // Find the client for this server
    const mcpClient = getClient(state, serverName);
    if (!mcpClient) {
      console.error('[QUERY] ERROR: Server not found:', serverName);
      console.error('[QUERY] Available servers:', Array.from(state.clients.keys()));
      throw new Error(`Server not found: ${serverName}`);
    }

    console.log('[QUERY] MCP client found for server:', serverName);

    // Log token expiration info for debugging
    const tokenInfo = getTokenExpirationInfo(serverName);
    if (tokenInfo) {
      console.log(`[QUERY] ${tokenInfo}`);
    }

    // Check if this is a resource (collection) or a tool (function)
    const resource = mcpClient.resources.get(itemName);
    if (resource) {
      console.log('[QUERY] Item type: RESOURCE');
      console.log('[QUERY] Resource URI:', resource.uri);

      try {
        // This is a resource - read it
        const result = await mcpClient.client.readResource({ uri: resource.uri });
        console.log('[QUERY] Resource read successfully');

        // Convert content to a row
        const row = {
          content: result.contents,
        };

        return [
          {
            rows: [{__value : row}],
          },
        ];
      } catch (error) {
        console.error('[QUERY] ERROR reading resource:', error);
        if (error instanceof Error) {
          console.error('[QUERY] Error message:', error.message);
          console.error('[QUERY] Error stack:', error.stack);
        }
        throw error;
      }
    }

    // Check if this is a tool
    const tool = mcpClient.tools.get(itemName);
    if (tool) {
      console.log('[QUERY] Item type: TOOL');
      console.log('[QUERY] Tool name:', tool.name);
      console.log('[QUERY] Tool description:', tool.description);
      console.log('[QUERY] Tool input schema:', JSON.stringify(tool.inputSchema, null, 2));

      // Extract arguments and _meta
      const args: Record<string, unknown> = {};
      let meta: Record<string, unknown> | undefined;

      for (const [argName, argValue] of Object.entries(request.arguments)) {
        if (argValue.type === 'literal') {
          if (argName === '_meta') {
            // Extract _meta separately
            let metaValue = argValue.value;

            // If _meta is a string, try to parse it as JSON
            if (typeof metaValue === 'string') {
              console.log('[QUERY] _meta is a string, attempting to parse as JSON...');
              try {
                // Handle case where the string might be a partial JSON (missing braces)
                let jsonString = metaValue.trim();
                if (!jsonString.startsWith('{')) {
                  jsonString = '{' + jsonString + '}';
                }
                metaValue = JSON.parse(jsonString);
                console.log('[QUERY] Successfully parsed _meta from string');
              } catch (error) {
                console.warn('[QUERY] Failed to parse _meta as JSON, using as-is:', error);
                console.warn('[QUERY] Original _meta value:', metaValue);
              }
            }

            meta = metaValue as Record<string, unknown>;
            console.log('[QUERY] Extracted _meta:', JSON.stringify(meta, null, 2));
          } else {
            args[argName] = argValue.value;
            console.log(`[QUERY] Extracted argument "${argName}":`, JSON.stringify(argValue.value));
          }
        }
      }

      console.log('[QUERY] Final tool arguments:', JSON.stringify(args, null, 2));
      console.log('[QUERY] Final _meta:', meta ? JSON.stringify(meta, null, 2) : 'undefined');
      console.log('[QUERY] Calling MCP tool...');

      try {
        // Execute the tool with _meta if provided
        const result = await mcpClient.client.callTool({
          name: tool.name,
          arguments: args,
          _meta: meta,
        });

        console.log('[QUERY] Tool call successful');
        console.log('[QUERY] Result isError:', result.isError);
        console.log('[QUERY] Result content length:', Array.isArray(result.content) ? result.content.length : 0);

        // Filter text content
        const textContents = (result.content as any[]).filter((c: any) => c.type === 'text');

        // Extract structured content from the content array
        // The MCP server may return structured data in the text field as a Python dict or JSON string
        let structuredContent: string | null = null;

        for (const contentItem of result.content as any[]) {
          if (contentItem.type === 'text' && contentItem.text) {
            const text = contentItem.text;

            // Check if this looks like structured data (starts with { or [)
            if (text.startsWith('{') || text.startsWith('[')) {
              console.log('[QUERY] Found structured data, length:', text.length);

              // Try to parse as JSON first
              try {
                JSON.parse(text);
                structuredContent = text;
                console.log('[QUERY] Valid JSON found');
                break;
              } catch {
                // Not valid JSON, might be Python dict - store as-is
                // The client can handle the Python dict string format
                console.log('[QUERY] Not valid JSON, storing as-is (might be Python dict)');
                structuredContent = text;
                break;
              }
            }
          }
        }

        const row = {
          content: textContents,
          structured_content: structuredContent,
        };

        console.log('[QUERY] Final structured_content:', structuredContent ? `present (${structuredContent.length} chars)` : 'null');

        return [
          {
            rows: [{__value : row}],
          },
        ];
      } catch (error) {
        console.error('[QUERY] ERROR calling tool:', error);
        if (error instanceof Error) {
          console.error('[QUERY] Error message:', error.message);
          console.error('[QUERY] Error stack:', error.stack);
        }
        // Log the full error object for debugging
        console.error('[QUERY] Full error object:', JSON.stringify(error, null, 2));
        throw error;
      }
    }

    console.error('[QUERY] ERROR: Resource or tool not found:', itemName);
    console.error('[QUERY] Available resources:', Array.from(mcpClient.resources.keys()));
    console.error('[QUERY] Available tools:', Array.from(mcpClient.tools.keys()));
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
    console.log('=== [MUTATION] Starting mutation request ===');
    console.log('[MUTATION] Number of operations:', request.operations.length);

    const operationResults = [];

    for (let i = 0; i < request.operations.length; i++) {
      const operation = request.operations[i];
      console.log(`[MUTATION] Processing operation ${i + 1}/${request.operations.length}`);
      console.log('[MUTATION] Operation type:', operation.type);

      if (operation.type === 'procedure') {
        const procedureName = operation.name;
        console.log('[MUTATION] Procedure name:', procedureName);
        console.log('[MUTATION] Arguments:', JSON.stringify(operation.arguments, null, 2));

        // Parse the procedure name
        const parsed = parseQualifiedName(procedureName);
        if (!parsed) {
          console.error('[MUTATION] ERROR: Invalid procedure name:', procedureName);
          throw new Error(`Invalid procedure name: ${procedureName}`);
        }

        const { serverName, itemName: toolName } = parsed;
        console.log('[MUTATION] Parsed - Server:', serverName, 'Tool:', toolName);

        // Find the client for this server
        const mcpClient = getClient(state, serverName);
        if (!mcpClient) {
          console.error('[MUTATION] ERROR: Server not found:', serverName);
          console.error('[MUTATION] Available servers:', Array.from(state.clients.keys()));
          throw new Error(`Server not found: ${serverName}`);
        }

        console.log('[MUTATION] MCP client found for server:', serverName);

        // Check if the tool exists
        const tool = mcpClient.tools.get(toolName);
        if (!tool) {
          console.error('[MUTATION] ERROR: Tool not found:', toolName);
          console.error('[MUTATION] Available tools:', Array.from(mcpClient.tools.keys()));
          throw new Error(`Tool not found: ${toolName}`);
        }

        console.log('[MUTATION] Tool found:', tool.name);
        console.log('[MUTATION] Tool description:', tool.description);

        // Extract arguments and _meta
        const args: Record<string, unknown> = {};
        let meta: Record<string, unknown> | undefined;

        for (const [argName, argValue] of Object.entries(operation.arguments)) {
          if (argName === '_meta') {
            // Extract _meta separately
            let metaValue = argValue;

            // If _meta is a string, try to parse it as JSON
            if (typeof metaValue === 'string') {
              console.log('[MUTATION] _meta is a string, attempting to parse as JSON...');
              try {
                // Handle case where the string might be a partial JSON (missing braces)
                let jsonString = metaValue.trim();
                if (!jsonString.startsWith('{')) {
                  jsonString = '{' + jsonString + '}';
                }
                metaValue = JSON.parse(jsonString);
                console.log('[MUTATION] Successfully parsed _meta from string');
              } catch (error) {
                console.warn('[MUTATION] Failed to parse _meta as JSON, using as-is:', error);
                console.warn('[MUTATION] Original _meta value:', metaValue);
              }
            }

            meta = metaValue as Record<string, unknown>;
            console.log('[MUTATION] Extracted _meta:', JSON.stringify(meta, null, 2));
          } else {
            args[argName] = argValue;
            console.log(`[MUTATION] Extracted argument "${argName}":`, JSON.stringify(argValue));
          }
        }

        console.log('[MUTATION] Final tool arguments:', JSON.stringify(args, null, 2));
        console.log('[MUTATION] Final _meta:', meta ? JSON.stringify(meta, null, 2) : 'undefined');
        console.log('[MUTATION] Calling MCP tool...');

        try {
          // Execute the tool with _meta if provided
          const result = await mcpClient.client.callTool({
            name: tool.name,
            arguments: args,
            _meta: meta,
          });

          console.log('[MUTATION] Tool call successful');
          console.log('[MUTATION] Result isError:', result.isError);
          console.log('[MUTATION] Result content length:', Array.isArray(result.content) ? result.content.length : 0);

          // Convert result
          const content = (result.content as any[]).map((c: any) => c);

          operationResults.push({
            type: 'procedure' as const,
            result: {
              content,
            },
          });

          console.log(`[MUTATION] Operation ${i + 1} completed successfully`);
        } catch (error) {
          console.error(`[MUTATION] ERROR in operation ${i + 1}:`, error);
          if (error instanceof Error) {
            console.error('[MUTATION] Error message:', error.message);
            console.error('[MUTATION] Error stack:', error.stack);
          }
          // Log the full error object for debugging
          console.error('[MUTATION] Full error object:', JSON.stringify(error, null, 2));
          throw error;
        }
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
