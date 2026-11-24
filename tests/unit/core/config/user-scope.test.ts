import { describe, expect, it } from 'vitest';
import {
  SCOPE_LEVELS,
  UNIT_DESIGNATIONS,
  AREA_DESIGNATIONS,
  HQ_DESIGNATIONS,
  DESIGNATION_SCOPE_MAP,
  inferScopeFromDesignation,
  validateScopeRequirements,
} from '@/core/config/user-scope.config';

describe('user-scope.config', () => {
  it('defines the 3 canonical scope levels', () => {
    expect(SCOPE_LEVELS).toEqual(['UNIT', 'AREA', 'HQ']);
  });

  it('enforces ADR DEC-56: no apex corporate authorities (CMD, Director, Board) in designations', () => {
    const allDesignations = [
      ...UNIT_DESIGNATIONS,
      ...AREA_DESIGNATIONS,
      ...HQ_DESIGNATIONS,
    ];

    const forbiddenTerms = [
      'CMD',
      'Chairman',
      'Director',
      'Board',
      'Ministry',
    ];

    for (const term of forbiddenTerms) {
      for (const desig of allDesignations) {
        expect(desig.toLowerCase()).not.toContain(term.toLowerCase());
      }
    }
  });

  it('contains expected designations per scope level', () => {
    expect(UNIT_DESIGNATIONS).toContain('Surveyor');
    expect(UNIT_DESIGNATIONS).toContain('Unit Surveyor');
    expect(UNIT_DESIGNATIONS).toContain('Colliery Manager');
    expect(UNIT_DESIGNATIONS).toContain('Project Agent');
    expect(UNIT_DESIGNATIONS).toContain('Land Clerk');
    expect(UNIT_DESIGNATIONS).toContain('Revenue Inspector');
    expect(UNIT_DESIGNATIONS).toContain('Dealing Assistant (Unit)');
    expect(UNIT_DESIGNATIONS).toContain('Unit Personnel Officer');
    expect(UNIT_DESIGNATIONS).toContain('Unit DEO');

    expect(AREA_DESIGNATIONS).toContain('Area Land Officer');
    expect(AREA_DESIGNATIONS).toContain('Area Land Cell Member');
    expect(AREA_DESIGNATIONS).toContain('Area General Manager');
    expect(AREA_DESIGNATIONS).toContain('Area Personnel Manager');
    expect(AREA_DESIGNATIONS).toContain('Area Finance Manager');
    expect(AREA_DESIGNATIONS).toContain('Area Revenue Officer');
    expect(AREA_DESIGNATIONS).toContain('Area Survey Officer');
    expect(AREA_DESIGNATIONS).toContain('Area Project Officer');

    expect(HQ_DESIGNATIONS).toContain('Land Officer (L&RE)');
    expect(HQ_DESIGNATIONS).toContain('General Manager (L&RE)');
    expect(HQ_DESIGNATIONS).toContain('Assistant Manager (L&RE)');
    expect(HQ_DESIGNATIONS).toContain('Manager (L&RE)');
    expect(HQ_DESIGNATIONS).toContain('Senior Manager (L&RE)');
    expect(HQ_DESIGNATIONS).toContain('Chief Manager (L&RE)');
  });

  it('correctly maps designations in DESIGNATION_SCOPE_MAP', () => {
    expect(DESIGNATION_SCOPE_MAP['Surveyor']).toBe('UNIT');
    expect(DESIGNATION_SCOPE_MAP['Area Land Officer']).toBe('AREA');
    expect(DESIGNATION_SCOPE_MAP['General Manager (L&RE)']).toBe('HQ');
  });

  it('infers scope from designation with exact and case-insensitive matching', () => {
    expect(inferScopeFromDesignation('Surveyor')).toBe('UNIT');
    expect(inferScopeFromDesignation('surveyor')).toBe('UNIT');
    expect(inferScopeFromDesignation('  Area Land Officer  ')).toBe('AREA');
    expect(inferScopeFromDesignation('general manager (l&re)')).toBe('HQ');
    expect(inferScopeFromDesignation('Chief Manager (L&RE)')).toBe('HQ');
    expect(inferScopeFromDesignation('NonExistentDesignation')).toBeNull();
    expect(inferScopeFromDesignation('')).toBeNull();
  });

  describe('validateScopeRequirements', () => {
    it('validates HQ scope requires neither area nor mine', () => {
      expect(validateScopeRequirements('HQ')).toEqual({ valid: true });
      expect(validateScopeRequirements('HQ', null, null)).toEqual({ valid: true });
      expect(validateScopeRequirements('HQ', '', '')).toEqual({ valid: true });

      const invalidArea = validateScopeRequirements('HQ', '4101', null);
      expect(invalidArea.valid).toBe(false);
      expect(invalidArea.error).toContain('HQ');

      const invalidMine = validateScopeRequirements('HQ', null, 'MINE01');
      expect(invalidMine.valid).toBe(false);
    });

    it('validates AREA scope requires area_cd and rejects mine_cd', () => {
      expect(validateScopeRequirements('AREA', '4101')).toEqual({ valid: true });
      expect(validateScopeRequirements('AREA', '4101', null)).toEqual({ valid: true });

      const missingArea = validateScopeRequirements('AREA', null, null);
      expect(missingArea.valid).toBe(false);
      expect(missingArea.error).toContain('Area code');

      const hasMine = validateScopeRequirements('AREA', '4101', 'MINE01');
      expect(hasMine.valid).toBe(false);
      expect(hasMine.error).toContain('cannot be restricted to a specific Unit/Mine');
    });

    it('validates UNIT scope requires both area_cd and mine_cd', () => {
      expect(validateScopeRequirements('UNIT', '4101', 'MINE01')).toEqual({ valid: true });

      const missingArea = validateScopeRequirements('UNIT', null, 'MINE01');
      expect(missingArea.valid).toBe(false);
      expect(missingArea.error).toContain('Area code');

      const missingMine = validateScopeRequirements('UNIT', '4101', null);
      expect(missingMine.valid).toBe(false);
      expect(missingMine.error).toContain('Mine code');

      const missingBoth = validateScopeRequirements('UNIT', null, null);
      expect(missingBoth.valid).toBe(false);
    });
  });
});
