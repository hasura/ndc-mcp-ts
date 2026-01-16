import { describe, it, expect } from '@jest/globals';
import { generateSchemaFromState } from '../schema';
import type { ConnectorState } from '../state';
import type { ConnectorConfig } from '../config';
import type { Resource, Tool } from '@modelcontextprotocol/sdk/types.js';

// Default test config
const defaultConfig: ConnectorConfig = {
  servers: {},
  defaultReadOnlyToolCalls: false,
};

describe('Schema Generation', () => {
  it('should generate empty schema for empty state', () => {
    const state: ConnectorState = {
      clients: new Map(),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.collections).toHaveLength(0);
    expect(schema.functions).toHaveLength(0);
    expect(schema.procedures).toHaveLength(0);
    expect(schema.object_types).toBeDefined();
    expect(schema.scalar_types).toBeDefined();
  });

  it('should map resources to collections', () => {
    const resource: Resource = {
      uri: 'file:///test.txt',
      name: 'test-resource',
      description: 'A test resource',
      mimeType: 'text/plain',
    };

    const state: ConnectorState = {
      clients: new Map([
        [
          'test-server',
          {
            client: {} as any,
            resources: new Map([['test-resource', resource]]),
            tools: new Map(),
          },
        ],
      ]),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.collections).toHaveLength(1);
    expect(schema.collections[0].name).toBe('test-server__test-resource');
    expect(schema.collections[0].type).toBe('ResourceContent');
  });

  it('should map read-only tools to functions', () => {
    const tool: Tool = {
      name: 'get_data',
      description: 'Get some data',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    };

    const state: ConnectorState = {
      clients: new Map([
        [
          'test-server',
          {
            client: {} as any,
            resources: new Map(),
            tools: new Map([['get_data', tool]]),
          },
        ],
      ]),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.functions).toHaveLength(1);
    expect(schema.functions[0].name).toBe('test-server__get_data');
    expect(schema.functions[0].result_type).toEqual({ type: 'named', name: 'ToolOutput' });

    // Verify _meta argument is included
    expect(schema.functions[0].arguments._meta).toBeDefined();
    expect(schema.functions[0].arguments._meta.description).toBe('Optional metadata to pass to the MCP server (as a JSON string)');
    expect(schema.functions[0].arguments._meta.type).toEqual({
      type: 'nullable',
      underlying_type: { type: 'named', name: 'String' }
    });
  });

  it('should map mutable tools to procedures', () => {
    const tool: Tool = {
      name: 'create_item',
      description: 'Create an item',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    };

    const state: ConnectorState = {
      clients: new Map([
        [
          'test-server',
          {
            client: {} as any,
            resources: new Map(),
            tools: new Map([['create_item', tool]]),
          },
        ],
      ]),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.procedures).toHaveLength(1);
    expect(schema.procedures[0].name).toBe('test-server__create_item');
    expect(schema.procedures[0].result_type).toEqual({ type: 'named', name: 'ToolOutput' });

    // Verify _meta argument is included
    expect(schema.procedures[0].arguments._meta).toBeDefined();
    expect(schema.procedures[0].arguments._meta.description).toBe('Optional metadata to pass to the MCP server (as a JSON string)');
    expect(schema.procedures[0].arguments._meta.type).toEqual({
      type: 'nullable',
      underlying_type: { type: 'named', name: 'String' }
    });
  });

  it('should map all tools to functions when defaultReadOnlyToolCalls is true', () => {
    const config: ConnectorConfig = {
      servers: {},
      defaultReadOnlyToolCalls: true,
    };

    const tool1: Tool = {
      name: 'get_data',
      description: 'Get some data',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    };

    const tool2: Tool = {
      name: 'create_item',
      description: 'Create an item',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    };

    const state: ConnectorState = {
      clients: new Map([
        [
          'test-server',
          {
            client: {} as any,
            resources: new Map(),
            tools: new Map([
              ['get_data', tool1],
              ['create_item', tool2],
            ]),
          },
        ],
      ]),
    };

    const schema = generateSchemaFromState(state, config);

    // Both tools should be functions (read-only)
    expect(schema.functions).toHaveLength(2);
    expect(schema.procedures).toHaveLength(0);
    expect(schema.functions.map(f => f.name)).toContain('test-server__get_data');
    expect(schema.functions.map(f => f.name)).toContain('test-server__create_item');
  });

  it('should include standard object types', () => {
    const state: ConnectorState = {
      clients: new Map(),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.object_types.ResourceContent).toBeDefined();
    expect(schema.object_types.ToolOutput).toBeDefined();
  });

  it('should include standard scalar types', () => {
    const state: ConnectorState = {
      clients: new Map(),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.scalar_types.String).toBeDefined();
    expect(schema.scalar_types.Int).toBeDefined();
    expect(schema.scalar_types.Float).toBeDefined();
    expect(schema.scalar_types.Boolean).toBeDefined();
    expect(schema.scalar_types.JSON).toBeDefined();
  });

  it('should add _meta argument to tools with empty input schema', () => {
    const tool: Tool = {
      name: 'get_status',
      description: 'Get status',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    };

    const state: ConnectorState = {
      clients: new Map([
        [
          'test-server',
          {
            client: {} as any,
            resources: new Map(),
            tools: new Map([['get_status', tool]]),
          },
        ],
      ]),
    };

    const schema = generateSchemaFromState(state, defaultConfig);

    expect(schema.functions).toHaveLength(1);
    expect(schema.functions[0].name).toBe('test-server__get_status');

    // Verify _meta argument is included even with no other arguments
    expect(schema.functions[0].arguments._meta).toBeDefined();
    expect(schema.functions[0].arguments._meta.description).toBe('Optional metadata to pass to the MCP server (as a JSON string)');
    expect(schema.functions[0].arguments._meta.type).toEqual({
      type: 'nullable',
      underlying_type: { type: 'named', name: 'String' }
    });
  });
});
