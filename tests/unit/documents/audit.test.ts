import { describe, it, expect } from 'vitest';
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry';
import { FormVIIResolver } from '@/modules/document-engine/application/resolvers/FormVIIResolver';
import { FormXVIResolver } from '@/modules/document-engine/application/resolvers/FormXVIResolver';

describe('Document Engine Resolver Audit', () => {
  const registry = new ResolverRegistry();

  describe('Active Templates Wiring', () => {
    it('should have FormVIIResolver correctly wired for FORM_VII', () => {
      const resolver = registry.getResolver('FORM_VII');
      expect(resolver).toBeDefined();
      expect(resolver).toBeInstanceOf(FormVIIResolver);
    });

    it('should have FormXVIResolver correctly wired for FORM_XVI', () => {
      const resolver = registry.getResolver('FORM_XVI');
      expect(resolver).toBeDefined();
      expect(resolver).toBeInstanceOf(FormXVIResolver);
    });
  });

  describe('Registry Error Handling', () => {
    it('should throw an error for unregistered or dead templates', () => {
      expect(() => registry.getResolver('UNREGISTERED_FORM')).toThrow('Resolver not found for template code: UNREGISTERED_FORM');
    });
  });
});
