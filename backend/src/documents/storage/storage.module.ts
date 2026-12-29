import { Module } from '@nestjs/common';

import { STORAGE_PROVIDER } from './storage-provider.interface';
import { LocalStorageProvider } from './local-storage.provider';
import { CustomLoggerService } from '../../common/logger/custom-logger.service';

/** Shared by the documents API (writes files) and the queue worker (reads them). */
@Module({
  providers: [
    { provide: STORAGE_PROVIDER, useClass: LocalStorageProvider },
    CustomLoggerService,
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
