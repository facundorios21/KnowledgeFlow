import { NotFoundException } from '@nestjs/common';
import { mkdtemp, readdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { LocalStorageProvider } from './local-storage.provider';
import { CustomLoggerService } from '../../common/logger/custom-logger.service';

describe('LocalStorageProvider', () => {
  const logger = { log: jest.fn(), error: jest.fn() } as unknown as CustomLoggerService;
  let folder: string;
  let storage: LocalStorageProvider;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kf-storage-'));
    jest.spyOn(process, 'cwd').mockReturnValue(folder);
    storage = new LocalStorageProvider(logger);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(folder, { recursive: true, force: true });
  });

  const save = (originalname: string) =>
    storage.saveFile({ originalname, buffer: Buffer.from('hola') } as Express.Multer.File);

  it('saves, reads and deletes a file', async () => {
    const { fileUrl } = await save('Informe.TXT');
    expect(fileUrl).toMatch(/^\/uploads\/documents\/[\w-]{36}\.txt$/);
    await expect(storage.getFileBuffer(fileUrl)).resolves.toEqual(Buffer.from('hola'));
    await storage.deleteFile(fileUrl);
    await expect(storage.getFileBuffer(fileUrl)).rejects.toThrow(NotFoundException);
    await expect(storage.deleteFile(fileUrl)).resolves.toBeUndefined();
  });

  it('never uses the name the user gave', async () => {
    await save('../../fuera.txt');
    const [name] = await readdir(join(folder, 'uploads', 'documents'));
    expect(name).not.toContain('fuera');
  });

  it('does not leave its folder', async () => {
    await save('a.txt'); // creates the folder
    await writeFile(join(folder, 'clave.txt'), 'secreto');
    await expect(storage.getFileBuffer('/uploads/documents/../../clave.txt')).rejects.toThrow(
      NotFoundException,
    );
    await storage.deleteFile('../../clave.txt');
    expect(await readdir(folder)).toContain('clave.txt');
  });
});
