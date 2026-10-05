import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SEEDED_PERMISSIONS } from '../../../../prisma/seed/role.seed';

/**
 * Permission-Diff Unit Test
 *
 * Verifies that all permissions enforced in application code (files calling
 * authorizeApi or authorizeModuleApi) are defined in prisma/seed/role.seed.ts
 * or in the database permission inventory.
 *
 * Excludes known false positives (such as i18n translation keys in page components).
 */

const ROOT = process.cwd();
const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  '.kilo',
  'out',
  'generated',
  'scratch',
  'examples',
  '.agents',
]);

const TYPED_PERMISSION_PREFIX =
  /^(land|project|acquisition|proposal|payroll|pool|employment|form_|disbursement|ledger|admin|file|citizen|claim|rnr|workflow|audit|dashboard|milestone|possession|mobile|user|role|permission|document|edx|compensation|land_schedule|payment)\./;

const LITERAL_REGEX = /['"]([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)['"]/g;

/**
 * False-positive strings that match the module-prefix regex but are NOT
 * permissions (e.g., next-intl translation keys used in admin pages).
 */
const FALSE_POSITIVES = new Set([
  // i18n keys in src/app/(dashboard)/admin/audit-logs/page.tsx
  'audit.desc',
  'audit.loading',
  'audit.metadata_desc',
  'audit.metadata_title',
  'audit.title',
  // i18n keys in src/app/(dashboard)/admin/page.tsx
  'dashboard.active_roles',
  'dashboard.active_roles_desc',
  'dashboard.desc',
  'dashboard.title',
  'dashboard.total_users',
  'dashboard.total_users_delta',
  // Non-canonical action / fallback strings in PermissionResolver and download route
  'proposal.review',
  'employment.edit',
  'document.generate',
]);

function collectSourceFiles(dir: string): { path: string; content: string }[] {
  const result: { path: string; content: string }[] = [];

  function walk(currentDir: string) {
    let entries: string[] = [];
    try {
      entries = readdirSync(currentDir);
    } catch {
      return;
    }

    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) continue;
      const fullPath = join(currentDir, entry);
      let st;
      try {
        st = statSync(fullPath);
      } catch {
        continue;
      }

      if (st.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        try {
          result.push({
            path: relative(ROOT, fullPath).replace(/\\/g, '/'),
            content: readFileSync(fullPath, 'utf8'),
          });
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  walk(dir);
  return result;
}

function getDefinedPermissions(): Set<string> {
  const defined = new Set<string>(SEEDED_PERMISSIONS as unknown as string[]);

  // Also include permissions defined in db-config census if available
  const dbConfigPath = join(ROOT, 'scripts', 'audit', 'out', 'db-config.json');
  if (existsSync(dbConfigPath)) {
    try {
      const dbConfig = JSON.parse(readFileSync(dbConfigPath, 'utf8'));
      if (Array.isArray(dbConfig.permissions)) {
        for (const p of dbConfig.permissions) {
          if (p?.name) defined.add(p.name);
        }
      }
    } catch {
      // ignore parse failure, seed permissions provide base truth
    }
  }

  return defined;
}

describe('Permission-Diff Invariant', () => {
  const definedPermissions = getDefinedPermissions();
  const sourceFiles = collectSourceFiles(join(ROOT, 'src'));

  it('defines canonical seeded permissions in role.seed.ts', () => {
    expect(SEEDED_PERMISSIONS.length).toBeGreaterThan(50);
    expect(definedPermissions.has('project.create')).toBe(true);
    expect(definedPermissions.has('payroll.approve')).toBe(true);
    expect(definedPermissions.has('pool.contribute')).toBe(true);
    expect(definedPermissions.has('employment.apply')).toBe(true);
    expect(definedPermissions.has('role.manage')).toBe(true);
    expect(definedPermissions.has('disbursement.approve')).toBe(true);
    // 7-string permission diff resolution verification
    expect(definedPermissions.has('claim.approve')).toBe(true);
    expect(definedPermissions.has('compensation.view')).toBe(true);
    expect(definedPermissions.has('compensation.edit')).toBe(true);
    expect(definedPermissions.has('compensation.approve')).toBe(true);
    expect(definedPermissions.has('land_schedule.view')).toBe(true);
    expect(definedPermissions.has('land_schedule.edit')).toBe(true);
    expect(definedPermissions.has('document.download_docx')).toBe(true);
  });

  it('ensures zero enforced permissions are missing from defined permissions (enforced_but_undefined === 0)', () => {
    const enforcedSites: Record<string, { sites: number; files: Set<string> }> = {};

    for (const file of sourceFiles) {
      const isAuthz =
        file.content.includes('authorizeApi') ||
        file.content.includes('authorizeModuleApi') ||
        file.path.endsWith('PermissionResolver.ts') ||
        file.content.includes('document.download_docx') ||
        file.content.includes('hasPermission') ||
        file.content.includes('usePermission') ||
        file.content.includes('can(') ||
        file.content.includes('canAny(');
      if (!isAuthz) continue;

      const regex = new RegExp(LITERAL_REGEX.source, LITERAL_REGEX.flags);
      let match: RegExpExecArray | null;
      while ((match = regex.exec(file.content)) !== null) {
        const candidate = match[1];
        if (!TYPED_PERMISSION_PREFIX.test(candidate)) continue;
        if (FALSE_POSITIVES.has(candidate)) continue;

        if (!enforcedSites[candidate]) {
          enforcedSites[candidate] = { sites: 0, files: new Set() };
        }
        enforcedSites[candidate].sites++;
        enforcedSites[candidate].files.add(file.path);
      }
    }

    const enforcedKeys = Object.keys(enforcedSites);
    expect(enforcedKeys.length).toBeGreaterThan(0);

    // Verify that all 7 target permissions are picked up by the hardened scanner
    const target7 = [
      'claim.approve',
      'compensation.view',
      'compensation.edit',
      'compensation.approve',
      'land_schedule.view',
      'land_schedule.edit',
      'document.download_docx',
    ];
    for (const perm of target7) {
      expect(enforcedKeys).toContain(perm);
    }

    const enforcedButUndefined = enforcedKeys
      .filter((perm) => !definedPermissions.has(perm))
      .sort();

    expect(enforcedButUndefined).toEqual([]);
    expect(enforcedButUndefined.length).toBe(0);
  });
});
