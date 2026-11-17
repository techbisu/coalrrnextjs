import { user_org_scope } from '@/lib/generated/prisma/client';
import { db } from '@/lib/db';
import { IUserOrgScopeRepository } from '@/domain/interfaces/IUserOrgScopeRepository';

export class PrismaUserOrgScopeRepository implements IUserOrgScopeRepository {

  async createScope(data: Omit<user_org_scope, 'id' | 'created_at'>): Promise<user_org_scope> {
    const sanitizedData = {
      ...data,
      area_cd: data.area_cd && data.area_cd.trim() !== '' ? data.area_cd.trim() : null,
      mine_cd: data.mine_cd && data.mine_cd.trim() !== '' ? data.mine_cd.trim() : null,
      entry_ts: data.entry_ts ?? BigInt(Math.floor(Date.now() / 1000)),
      updt_ts: data.updt_ts ?? BigInt(Math.floor(Date.now() / 1000)),
    };
    try {
      return await db.user_org_scope.create({
        data: sanitizedData,
      });
    } catch (err: any) {
      if (err.message && (err.message.includes('mine_master') || err.message.includes('area_master') || err.message.includes('42P01'))) {
        try {
          // 1. Drop existing stale constraint(s) individually
          await db.$executeRawUnsafe(`ALTER TABLE public.user_org_scope DROP CONSTRAINT IF EXISTS user_org_scope_mine_cd_fkey`);
          await db.$executeRawUnsafe(`ALTER TABLE public.user_org_scope DROP CONSTRAINT IF EXISTS fk_user_org_scope_mine`);
          
          // 2. Query and drop ANY other foreign key on user_org_scope that points to mine_master
          try {
            const fkRows: any = await db.$queryRawUnsafe(`
              SELECT conname FROM pg_constraint 
              WHERE conrelid = 'public.user_org_scope'::regclass AND contype = 'f'
            `);
            if (Array.isArray(fkRows)) {
              for (const row of fkRows) {
                if (row?.conname && (String(row.conname).includes('mine') || String(row.conname).includes('master'))) {
                  await db.$executeRawUnsafe(`ALTER TABLE public.user_org_scope DROP CONSTRAINT IF EXISTS "${row.conname}"`);
                }
              }
            }
          } catch (_) {}

          // 3. Ensure master.mine compatibility view exists
          try {
            await db.$executeRawUnsafe(`CREATE OR REPLACE VIEW master.mine_master AS SELECT * FROM master.mine`);
          } catch (_) {}

          // 4. Add clean constraint pointing directly to master.mine
          try {
            await db.$executeRawUnsafe(`ALTER TABLE public.user_org_scope ADD CONSTRAINT user_org_scope_mine_cd_fkey FOREIGN KEY (mine_cd) REFERENCES master.mine(mine_cd) ON UPDATE CASCADE ON DELETE SET NULL`);
          } catch (_) {}

          return await db.user_org_scope.create({
            data: sanitizedData,
          });
        } catch (repairErr) {
          console.error('[PrismaUserOrgScopeRepository] Auto-repair constraint failed:', repairErr);
        }
      }
      throw err;
    }
  }

  async closeScope(scopeId: string, effectiveTo: Date): Promise<user_org_scope> {
    return db.user_org_scope.update({
      where: { id: scopeId },
      data: { effective_to: effectiveTo },
    });
  }

  async getActiveScopeByUserId(userId: string): Promise<user_org_scope | null> {
    const numericId = parseInt(userId, 10);
    if (isNaN(numericId)) return null;
    const scope = await db.user_org_scope.findFirst({
      where: {
        user_id: numericId,
        effective_to: null,
      },
      include: {
        area: { select: { area_cd: true, area_en: true } },
        mine: { select: { mine_cd: true, mine_en: true, area_cd: true } },
      },
    });
    if (!scope) return null;

    let area = scope.area;
    if (!area && scope.area_cd) {
      const areaRow = await db.area.findFirst({
        where: { OR: [{ area_cd: scope.area_cd }, { area_en: { equals: scope.area_cd, mode: 'insensitive' } }] },
        select: { area_cd: true, area_en: true },
      }).catch(() => null);
      if (areaRow) area = areaRow as any;
    }

    let mine = scope.mine;
    if (!mine && scope.mine_cd) {
      const mineRow = await db.mine.findFirst({
        where: { OR: [{ mine_cd: scope.mine_cd }, { mine_en: { equals: scope.mine_cd, mode: 'insensitive' } }] },
        select: { mine_cd: true, mine_en: true, area_cd: true },
      }).catch(() => null);
      if (mineRow) mine = mineRow as any;
    }

    return { ...scope, area, mine } as any;
  }

  async getActiveScopesByUserId(userId: string): Promise<user_org_scope[]> {
    const numericId = parseInt(userId, 10);
    if (isNaN(numericId)) return [];
    const scopes = await db.user_org_scope.findMany({
      where: {
        user_id: numericId,
        effective_to: null,
      },
      include: {
        area: { select: { area_cd: true, area_en: true } },
        mine: { select: { mine_cd: true, mine_en: true, area_cd: true } },
      },
    });

    const missingAreaCds = scopes.filter(s => s.area_cd && !s.area?.area_en).map(s => s.area_cd!);
    const missingMineCds = scopes.filter(s => s.mine_cd && !s.mine?.mine_en).map(s => s.mine_cd!);

    let areaMap: Record<string, { area_cd: string; area_en: string }> = {};
    if (missingAreaCds.length > 0) {
      const areaRows = await db.area.findMany({
        where: { area_cd: { in: missingAreaCds } },
        select: { area_cd: true, area_en: true },
      }).catch(() => []);
      for (const a of areaRows) {
        areaMap[a.area_cd] = a;
      }
    }

    let mineMap: Record<string, { mine_cd: string; mine_en: string; area_cd: string | null }> = {};
    if (missingMineCds.length > 0) {
      const mineRows = await db.mine.findMany({
        where: { mine_cd: { in: missingMineCds } },
        select: { mine_cd: true, mine_en: true, area_cd: true },
      }).catch(() => []);
      for (const m of mineRows) {
        mineMap[m.mine_cd] = m;
      }
    }

    return scopes.map(s => ({
      ...s,
      area: s.area || (s.area_cd && areaMap[s.area_cd] ? areaMap[s.area_cd] : null),
      mine: s.mine || (s.mine_cd && mineMap[s.mine_cd] ? mineMap[s.mine_cd] : null),
    })) as any;
  }

  async getScopeHistory(userId: string): Promise<user_org_scope[]> {
    const numericId = parseInt(userId, 10);
    if (isNaN(numericId)) return [];
    return db.user_org_scope.findMany({
      where: { user_id: numericId },
      orderBy: { effective_from: 'desc' },
    });
  }
}
