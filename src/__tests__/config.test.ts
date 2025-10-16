import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  resolveEnvValue,
  validateEnvVariables,
  resolveEnvVariables,
  ConnectorConfigSchema,
} from '../config';

describe('Config Module', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    // Reset environment
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('resolveEnvValue', () => {
    it('should return literal string values', () => {
      expect(resolveEnvValue('literal-value')).toBe('literal-value');
    });

    it('should resolve environment variable references', () => {
      process.env.TEST_VAR = 'test-value';
      expect(resolveEnvValue({ fromEnv: 'TEST_VAR' })).toBe('test-value');
    });

    it('should throw error for missing environment variables', () => {
      expect(() => resolveEnvValue({ fromEnv: 'MISSING_VAR' })).toThrow(
        'Environment variable MISSING_VAR not found'
      );
    });
  });

  describe('validateEnvVariables', () => {
    it('should validate all literal values', () => {
      const env = {
        VAR1: 'value1',
        VAR2: 'value2',
      };
      const result = validateEnvVariables(env);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should validate existing environment variables', () => {
      process.env.EXISTING_VAR = 'exists';
      const env = {
        VAR1: { fromEnv: 'EXISTING_VAR' },
      };
      const result = validateEnvVariables(env);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should report missing environment variables', () => {
      const env = {
        VAR1: { fromEnv: 'MISSING_VAR' },
      };
      const result = validateEnvVariables(env);
      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('MISSING_VAR');
    });
  });

  describe('resolveEnvVariables', () => {
    it('should resolve all environment variables', () => {
      process.env.TEST_VAR = 'test-value';
      const env = {
        LITERAL: 'literal-value',
        FROM_ENV: { fromEnv: 'TEST_VAR' },
      };
      const resolved = resolveEnvVariables(env);
      expect(resolved).toEqual({
        LITERAL: 'literal-value',
        FROM_ENV: 'test-value',
      });
    });
  });

  describe('ConnectorConfigSchema', () => {
    it('should parse valid stdio configuration', () => {
      const config = {
        servers: {
          'test-server': {
            type: 'stdio',
            command: 'node',
            args: ['server.js'],
            env: {},
          },
        },
      };
      const result = ConnectorConfigSchema.parse(config);
      expect(result.servers['test-server'].type).toBe('stdio');
    });

    it('should parse valid http configuration', () => {
      const config = {
        servers: {
          'test-server': {
            type: 'http',
            url: 'http://localhost:3000/mcp',
            headers: {},
            timeoutSeconds: 30,
          },
        },
      };
      const result = ConnectorConfigSchema.parse(config);
      expect(result.servers['test-server'].type).toBe('http');
    });

    it('should apply default values', () => {
      const config = {
        servers: {
          'test-server': {
            type: 'stdio',
            command: 'node',
          },
        },
      };
      const result = ConnectorConfigSchema.parse(config);
      const server = result.servers['test-server'];
      if (server.type === 'stdio') {
        expect(server.args).toEqual([]);
        expect(server.env).toEqual({});
      }
    });

    it('should reject invalid configuration', () => {
      const config = {
        servers: {
          'test-server': {
            type: 'invalid',
          },
        },
      };
      expect(() => ConnectorConfigSchema.parse(config)).toThrow();
    });
  });
});

