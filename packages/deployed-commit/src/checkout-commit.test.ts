import { checkoutCommit } from './checkout-commit.js';

const FULL = 'abc1234'.padEnd(40, '0');

const fakeGit = (shallow: string) =>
  vi.fn(async ({ args }: { args: string[] }) =>
    args[0] === 'rev-parse' ? `${shallow}\n` : '',
  );

const calls = (git: ReturnType<typeof fakeGit>) =>
  git.mock.calls.map(([{ args }]) => args);

describe('when called', () => {
  describe('and the commit is a full SHA', () => {
    it('fetches just that commit, then checks it out', async () => {
      const git = fakeGit('true');

      await checkoutCommit({ commit: FULL, git });

      expect(calls(git)).toEqual([
        ['fetch', '--no-tags', '--depth=1', 'origin', FULL],
        ['checkout', '--detach', FULL],
      ]);
    });
  });

  describe('and the commit is short', () => {
    describe('and the clone is shallow', () => {
      it('unshallows, then checks out', async () => {
        const git = fakeGit('true');

        await checkoutCommit({ commit: 'abc1234', git });

        expect(calls(git)).toEqual([
          ['rev-parse', '--is-shallow-repository'],
          ['fetch', '--no-tags', '--unshallow', 'origin'],
          ['checkout', '--detach', 'abc1234'],
        ]);
      });
    });

    describe('and the clone is full', () => {
      it('fetches, then checks out', async () => {
        const git = fakeGit('false');

        await checkoutCommit({ commit: 'abc1234', git });

        expect(calls(git)).toEqual([
          ['rev-parse', '--is-shallow-repository'],
          ['fetch', '--no-tags', 'origin'],
          ['checkout', '--detach', 'abc1234'],
        ]);
      });
    });
  });

  describe('and git fails', () => {
    it('lets the error through', async () => {
      await expect(
        checkoutCommit({
          commit: FULL,
          git: vi.fn().mockRejectedValue(new Error('fatal: bad object')),
        }),
      ).rejects.toThrow('fatal: bad object');
    });
  });
});
