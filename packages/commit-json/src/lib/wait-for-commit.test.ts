import { waitForCommit } from './wait-for-commit.js';

const URL = 'https://x.test/commit.json';
const NEW = 'abc1234'.padEnd(40, '0');
const OLD = 'def5678'.padEnd(40, '0');
const BUILT = '2026-12-17T09:30:00.000Z';
const LATER = '2026-12-17T09:40:00.000Z';

type Step = { status: number; body: string } | Error;

const file = (commit: string, builtAt?: string): Step => ({
  status: 200,
  body: JSON.stringify(builtAt ? { commit, builtAt } : { commit }),
});

const harness = (steps: Step[]) => {
  let clock = 0;
  const queue = [...steps];
  const fetchText = vi.fn(async () => {
    const step = queue.length > 1 ? queue.shift() : queue[0];
    if (step instanceof Error) throw step;
    return step as { status: number; body: string };
  });
  const sleep = vi.fn(async ({ ms }: { ms: number }) => {
    clock += ms;
  });

  return {
    fetchText,
    sleep,
    wait: (overrides: Partial<Parameters<typeof waitForCommit>[0]> = {}) =>
      waitForCommit({
        url: URL,
        expectedCommit: NEW,
        timeoutMs: 60_000,
        intervalMs: 10_000,
        fetchText,
        sleep,
        now: () => clock,
        nonce: () => '1',
        ...overrides,
      }),
  };
};

describe('when called', () => {
  describe('and the first poll serves the expected commit', () => {
    it('passes without sleeping', async () => {
      const { wait, sleep } = harness([file(NEW, BUILT)]);

      expect(await wait()).toEqual({ ok: true, commit: NEW, builtAt: BUILT });
      expect(sleep).not.toHaveBeenCalled();
    });
  });

  describe('and the site serves the old commit twice, then the new one', () => {
    it('passes after two sleeps of intervalMs', async () => {
      const { wait, sleep } = harness([file(OLD), file(OLD), file(NEW)]);

      expect((await wait()).ok).toBe(true);
      expect(sleep.mock.calls).toEqual([[{ ms: 10_000 }], [{ ms: 10_000 }]]);
    });
  });

  describe('and the site serves a short SHA that prefixes the expected commit', () => {
    it('passes', async () => {
      const { wait } = harness([file('abc1234')]);

      expect((await wait()).ok).toBe(true);
    });
  });

  describe('and previousBuiltAt is set', () => {
    describe('and builtAt still equals it', () => {
      it('keeps waiting', async () => {
        const { wait, fetchText } = harness([
          file(NEW, BUILT),
          file(NEW, LATER),
        ]);

        expect((await wait({ previousBuiltAt: BUILT })).ok).toBe(true);
        expect(fetchText).toHaveBeenCalledTimes(2);
      });
    });

    describe('and builtAt is absent', () => {
      it('keeps waiting', async () => {
        const { wait, fetchText } = harness([file(NEW), file(NEW, LATER)]);

        expect((await wait({ previousBuiltAt: BUILT })).ok).toBe(true);
        expect(fetchText).toHaveBeenCalledTimes(2);
      });
    });

    describe('and builtAt has changed', () => {
      it('passes', async () => {
        const { wait } = harness([file(NEW, LATER)]);

        expect(await wait({ previousBuiltAt: BUILT })).toEqual({
          ok: true,
          commit: NEW,
          builtAt: LATER,
        });
      });
    });
  });

  describe('and requests throw or the page is HTML', () => {
    it('keeps polling until a good response', async () => {
      const { wait, fetchText } = harness([
        new Error('timeout'),
        { status: 200, body: '<html></html>' },
        { status: 502, body: '' },
        file(NEW),
      ]);

      expect((await wait()).ok).toBe(true);
      expect(fetchText).toHaveBeenCalledTimes(4);
    });
  });

  it('requests the cache-busted url', async () => {
    const { wait, fetchText } = harness([file(NEW)]);

    await wait();

    expect(fetchText).toHaveBeenCalledWith({ url: `${URL}?t=1` });
  });

  describe('and the deadline passes', () => {
    it('fails with the last response in the reason', async () => {
      const { wait } = harness([file(OLD)]);

      expect(await wait({ timeoutMs: 300_000 })).toEqual({
        ok: false,
        reason: `Timed out after 300s waiting for ${URL} to serve abc1234. Last: HTTP 200, commit def5678, builtAt none. Body: {"commit":"${OLD}"}`,
      });
    });

    describe('and previousBuiltAt is set', () => {
      it('says which builtAt it was waiting to change from', async () => {
        const { wait } = harness([file(NEW, BUILT)]);

        expect(
          await wait({ timeoutMs: 20_000, previousBuiltAt: BUILT }),
        ).toEqual({
          ok: false,
          reason: `Timed out after 20s waiting for ${URL} to serve abc1234 (builtAt to change from ${BUILT}). Last: HTTP 200, commit abc1234, builtAt ${BUILT}. Body: {"commit":"${NEW}","builtAt":"${BUILT}"}`,
        });
      });
    });

    describe('and the last request threw after an earlier response', () => {
      it('reports only the last attempt', async () => {
        const { wait } = harness([file(OLD, BUILT), new Error('timeout')]);

        expect(await wait({ timeoutMs: 20_000 })).toEqual({
          ok: false,
          reason: `Timed out after 20s waiting for ${URL} to serve abc1234. Last: HTTP none, commit none, builtAt none. Body: none`,
        });
      });
    });

    describe('and no request ever succeeded', () => {
      it('says HTTP none', async () => {
        const { wait } = harness([new Error('timeout')]);

        expect(await wait({ timeoutMs: 20_000 })).toEqual({
          ok: false,
          reason: `Timed out after 20s waiting for ${URL} to serve abc1234. Last: HTTP none, commit none, builtAt none. Body: none`,
        });
      });
    });

    describe('and the last body is long', () => {
      it('includes only its first 500 characters', async () => {
        const { wait } = harness([{ status: 200, body: 'x'.repeat(800) }]);

        const result = await wait({ timeoutMs: 20_000 });

        expect(result.ok).toBe(false);
        expect(
          !result.ok && result.reason.endsWith(`Body: ${'x'.repeat(500)}`),
        ).toBe(true);
      });
    });
  });
});
