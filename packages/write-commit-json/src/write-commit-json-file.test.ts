import { writeCommitJsonFile } from './write-commit-json-file.js';

const SHA = 'a'.repeat(40);
const BUILT = '2026-12-17T09:30:00.000Z';

const ports = () => ({
  makeDirectory: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
});

describe('when called', () => {
  it('creates the directory, then writes commit.json inside it', async () => {
    const { makeDirectory, writeFile } = ports();

    await writeCommitJsonFile({
      directory: 'dist/app',
      commit: SHA,
      builtAt: BUILT,
      makeDirectory,
      writeFile,
    });

    expect(makeDirectory).toHaveBeenCalledWith({ path: 'dist/app' });
    expect(writeFile).toHaveBeenCalledWith({
      path: 'dist/app/commit.json',
      content: `{"commit":"${SHA}","builtAt":"${BUILT}"}\n`,
    });
  });

  it('returns the commit and builtAt written', async () => {
    expect(
      await writeCommitJsonFile({
        directory: 'dist',
        commit: SHA,
        builtAt: BUILT,
        ...ports(),
      }),
    ).toEqual({ commit: SHA, builtAt: BUILT });
  });

  describe('and the commit is not a full SHA', () => {
    it('throws before writing anything', async () => {
      const { makeDirectory, writeFile } = ports();

      await expect(
        writeCommitJsonFile({
          directory: 'dist',
          commit: 'abc1234',
          builtAt: BUILT,
          makeDirectory,
          writeFile,
        }),
      ).rejects.toThrow('commit must be a 40-character SHA, got "abc1234".');
      expect(makeDirectory).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
    });
  });

  describe('and the write fails', () => {
    it('throws rather than succeeding silently', async () => {
      await expect(
        writeCommitJsonFile({
          directory: 'dist',
          commit: SHA,
          builtAt: BUILT,
          makeDirectory: vi.fn(async () => undefined),
          writeFile: vi.fn().mockRejectedValue(new Error('EACCES')),
        }),
      ).rejects.toThrow('EACCES');
    });
  });
});
