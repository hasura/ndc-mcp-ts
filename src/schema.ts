import type {
  SchemaResponse,
  CollectionInfo,
  FunctionInfo,
  ProcedureInfo,
  ObjectType,
  ScalarType,
  Type,
  ArgumentInfo,
} from '@hasura/ndc-sdk-typescript';
import type { Resource, Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ConnectorState } from './state.js';
import type { McpServerName, ConnectorConfig } from './config.js';

/**
 * Check if a tool is read-only based on configuration, annotations, or naming conventions
 */
function isReadOnlyTool(tool: Tool, config: ConnectorConfig): boolean {
  // If defaultReadOnlyToolCalls is enabled, all tools are read-only
  if (config.defaultReadOnlyToolCalls) {
    return true;
  }

  const name = tool.name.toLowerCase();

  // Check naming conventions
  const isReadOnlyByName =
    name.startsWith('get') ||
    name.startsWith('list') ||
    name.startsWith('find') ||
    name.startsWith('search') ||
    name.startsWith('query');

  // Check annotations if available
  const isReadOnlyByAnnotation = tool.annotations?.readOnlyHint === true;

  return isReadOnlyByName || isReadOnlyByAnnotation;
}

/**
 * Map JSON Schema type to NDC type
 */
function mapJsonSchemaToNdcType(schema: any): Type {
  if (!schema) {
    return { type: 'named', name: 'String' };
  }

  // Handle type field
  if (schema.type) {
    if (Array.isArray(schema.type)) {
      // Multiple types - use first non-null type
      const nonNullType = schema.type.find((t: string) => t !== 'null');
      if (nonNullType) {
        return mapJsonSchemaToNdcType({ ...schema, type: nonNullType });
      }
    }

    switch (schema.type) {
      case 'string':
        return { type: 'named', name: 'String' };
      case 'number':
        return { type: 'named', name: 'Float' };
      case 'integer':
        return { type: 'named', name: 'Int' };
      case 'boolean':
        return { type: 'named', name: 'Boolean' };
      case 'array':
        const elementType = schema.items
          ? mapJsonSchemaToNdcType(schema.items)
          : ({ type: 'named', name: 'String' } as const);
        return { type: 'array', element_type: elementType } as const;
      case 'object':
        return { type: 'named', name: 'JSON' };
      case 'null':
        return { type: 'named', name: 'String' };
      default:
        return { type: 'named', name: 'String' };
    }
  }

  // Fallback to String
  return { type: 'named', name: 'String' };
}

/**
 * Convert tool input schema to NDC arguments
 */
function toolArgumentsSchema(inputSchema: any): Record<string, ArgumentInfo> {
  const args: Record<string, ArgumentInfo> = {};

  if (!inputSchema || !inputSchema.properties) {
    // Add _meta argument even if there are no other arguments
    args._meta = {
      description: 'Optional metadata to pass to the MCP server (as a JSON string)',
      type: { type: 'nullable', underlying_type: { type: 'named', name: 'String' } },
    };
    return args;
  }

  const properties = inputSchema.properties;
  const required = inputSchema.required || [];

  for (const [propName, propSchema] of Object.entries(properties)) {
    let argumentType = mapJsonSchemaToNdcType(propSchema);

    // Make nullable if not required
    if (!required.includes(propName)) {
      argumentType = { type: 'nullable', underlying_type: argumentType };
    }

    args[propName] = {
      description: (propSchema as any).description,
      type: argumentType,
    };
  }

  // Add _meta argument to all tools
  args._meta = {
    description: 'Optional metadata to pass to the MCP server (as a JSON string)',
    type: { type: 'nullable', underlying_type: { type: 'named', name: 'String' } },
  };

  return args;
}

/**
 * Map MCP resources to NDC collections
 */
function mapResourcesToCollections(
  serverName: McpServerName,
  resources: Map<string, Resource>
): CollectionInfo[] {
  const collections: CollectionInfo[] = [];

  for (const [resourceName, resource] of resources) {
    const collectionName = `${serverName}__${resourceName}`;

    collections.push({
      name: collectionName,
      description: resource.description || `Resource from ${serverName}`,
      arguments: {},
      type: 'ResourceContent',
      uniqueness_constraints: {},
      foreign_keys: {},
    });
  }

  return collections;
}

/**
 * Map read-only MCP tools to NDC functions
 */
function mapToolsToFunctions(
  serverName: McpServerName,
  tools: Map<string, Tool>,
  config: ConnectorConfig
): FunctionInfo[] {
  const functions: FunctionInfo[] = [];

  for (const [toolName, tool] of tools) {
    // Only include read-only tools as functions
    if (isReadOnlyTool(tool, config)) {
      const functionName = `${serverName}__${toolName}`;
      const args = toolArgumentsSchema(tool.inputSchema);

      functions.push({
        name: functionName,
        description: tool.description,
        arguments: args,
        result_type: { type: 'named', name: 'ToolOutput' },
      });
    }
  }

  return functions;
}

/**
 * Map mutable MCP tools to NDC procedures
 */
function mapToolsToProcedures(
  serverName: McpServerName,
  tools: Map<string, Tool>,
  config: ConnectorConfig
): ProcedureInfo[] {
  const procedures: ProcedureInfo[] = [];

  for (const [toolName, tool] of tools) {
    // Only include mutable tools as procedures
    if (!isReadOnlyTool(tool, config)) {
      const procedureName = `${serverName}__${toolName}`;
      const args = toolArgumentsSchema(tool.inputSchema);

      procedures.push({
        name: procedureName,
        description: tool.description,
        arguments: args,
        result_type: { type: 'named', name: 'ToolOutput' },
      });
    }
  }

  return procedures;
}

/**
 * Create standard object types for the schema
 */
function createObjectTypes(): Record<string, ObjectType> {
  return {
    ResourceContent: {
      description: 'Content from an MCP resource',
      fields: {
        content: {
          type: { type: 'named', name: 'JSON' },
          description: 'The resource content',
        },
      },
    },
    ToolOutput: {
      description: 'Output from an MCP tool',
      fields: {
        content: {
          type: { type: 'array', element_type: { type: 'named', name: 'JSON' } },
          description: 'Tool output content',
        },
        structured_content: {
          type: { type: 'nullable', underlying_type: { type: 'named', name: 'String' } },
          description: 'Structured content as JSON string',
        },
      },
    },
  };
}

/**
 * Create standard scalar types for the schema
 */
function createScalarTypes(): Record<string, ScalarType> {
  return {
    String: {
      representation: { type: 'string' },
      aggregate_functions: {},
      comparison_operators: {
        _eq: { type: 'equal' },
      },
    },
    Int: {
      representation: { type: 'int32' },
      aggregate_functions: {},
      comparison_operators: {
        _eq: { type: 'equal' },
      },
    },
    Float: {
      representation: { type: 'float64' },
      aggregate_functions: {},
      comparison_operators: {
        _eq: { type: 'equal' },
      },
    },
    Boolean: {
      representation: { type: 'boolean' },
      aggregate_functions: {},
      comparison_operators: {
        _eq: { type: 'equal' },
      },
    },
    JSON: {
      representation: { type: 'json' },
      aggregate_functions: {},
      comparison_operators: {},
    },
  };
}

/**
 * Generate the NDC schema from the connector state
 */
export function generateSchemaFromState(
  state: ConnectorState,
  config: ConnectorConfig
): SchemaResponse {
  const collections: CollectionInfo[] = [];
  const functions: FunctionInfo[] = [];
  const procedures: ProcedureInfo[] = [];

  // Process each MCP server from state
  for (const [serverName, mcpClient] of state.clients) {
    // Map resources to collections
    collections.push(...mapResourcesToCollections(serverName, mcpClient.resources));

    // Map tools to functions and procedures
    functions.push(...mapToolsToFunctions(serverName, mcpClient.tools, config));
    procedures.push(...mapToolsToProcedures(serverName, mcpClient.tools, config));
  }

  return {
    collections,
    functions,
    procedures,
    object_types: createObjectTypes(),
    scalar_types: createScalarTypes(),
  };
}
