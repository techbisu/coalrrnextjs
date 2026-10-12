import { PrismaPossessionRepository } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository';
import { CheckUnlockGateUseCase } from '@/application/use-cases/possession/CheckUnlockGateUseCase';
import { DispatchPossessionUseCase } from '@/application/use-cases/possession/DispatchPossessionUseCase';
import { SyncPossessionOfflineCaptureUseCase } from '@/application/use-cases/possession/SyncPossessionOfflineCaptureUseCase';
import { LockPossessionUseCase } from '@/application/use-cases/possession/LockPossessionUseCase';
import { CapturePossessionUseCase } from '@/application/use-cases/possession/CapturePossessionUseCase';
import { RecordWebFieldInspectionUseCase } from '@/application/use-cases/possession/RecordWebFieldInspectionUseCase';
import { RecordCollectorPaperSignUseCase } from '@/application/use-cases/possession/RecordCollectorPaperSignUseCase';
import { VerifyGeotagUseCase } from '@/application/use-cases/possession/VerifyGeotagUseCase';
import { SupersedePossessionRecordUseCase } from '@/application/use-cases/possession/SupersedePossessionRecordUseCase';
import { transactionManager } from './transaction.di';

const possessionRepository = new PrismaPossessionRepository();

export const checkUnlockGateUseCase = new CheckUnlockGateUseCase(possessionRepository);
export const dispatchPossessionUseCase = new DispatchPossessionUseCase(possessionRepository);
export const syncPossessionOfflineCaptureUseCase = new SyncPossessionOfflineCaptureUseCase(possessionRepository);
export const lockPossessionUseCase = new LockPossessionUseCase(possessionRepository);
export const capturePossessionUseCase = new CapturePossessionUseCase(possessionRepository);
export const recordWebFieldInspectionUseCase = new RecordWebFieldInspectionUseCase(possessionRepository);
export const recordCollectorPaperSignUseCase = new RecordCollectorPaperSignUseCase(possessionRepository);
export const verifyGeotagUseCase = new VerifyGeotagUseCase(possessionRepository);
export const supersedePossessionRecordUseCase = new SupersedePossessionRecordUseCase(possessionRepository, transactionManager);

export { possessionRepository };
