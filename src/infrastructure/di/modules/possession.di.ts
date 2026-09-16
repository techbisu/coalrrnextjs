import { PrismaPossessionRepository } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository';
import { CheckUnlockGateUseCase } from '@/application/use-cases/possession/CheckUnlockGateUseCase';
import { DispatchPossessionUseCase } from '@/application/use-cases/possession/DispatchPossessionUseCase';
import { SyncPossessionOfflineCaptureUseCase } from '@/application/use-cases/possession/SyncPossessionOfflineCaptureUseCase';
import { LockPossessionUseCase } from '@/application/use-cases/possession/LockPossessionUseCase';

const possessionRepository = new PrismaPossessionRepository();

export const checkUnlockGateUseCase = new CheckUnlockGateUseCase(possessionRepository);
export const dispatchPossessionUseCase = new DispatchPossessionUseCase(possessionRepository);
export const syncPossessionOfflineCaptureUseCase = new SyncPossessionOfflineCaptureUseCase(possessionRepository);
export const lockPossessionUseCase = new LockPossessionUseCase(possessionRepository);

export { possessionRepository };
