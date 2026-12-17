import { readDeployedCommit } from './read-deployed-commit.js';

const URL = 'https://x.test/commit.json';
const nonce = () => '1';

const respond = (status: number, body: string) =>
  vi.fn().mockResolvedValue({ status, body });

describe('when called', () => {
  it('requests the cache-busted url', async () => {
    const fetchText = respond(200, '{"commit":"abc1234"}');

    await readDeployedCommit({ url: URL, fetchText, nonce });

    expect(fetchText).toHaveBeenCalledWith({ url: `${URL}?t=1` });
  });

  describe('and the site serves a valid file', () => {
    it('returns the commit and builtAt', async () => {
      const fetchText = respond(
        200,
        '{"commit":"abc1234","builtAt":"2026-12-17T09:30:00.000Z"}',
      );

      expect(await readDeployedCommit({ url: URL, fetchText, nonce })).toEqual({
        commit: 'abc1234',
        builtAt: '2026-12-17T09:30:00.000Z',
      });
    });
  });

  describe('and the site answers 404', () => {
    it('throws that the environment has never been deployed', async () => {
      await expect(
        readDeployedCommit({ url: URL, fetchText: respond(404, ''), nonce }),
      ).rejects.toThrow(
        'https://x.test/commit.json returned 404: the environment has never been deployed.',
      );
    });
  });

  describe('and the site answers another error status', () => {
    it('throws with the status', async () => {
      await expect(
        readDeployedCommit({ url: URL, fetchText: respond(503, ''), nonce }),
      ).rejects.toThrow('https://x.test/commit.json returned 503.');
    });
  });

  describe('and the body is not usable', () => {
    it('throws with the parse reason', async () => {
      await expect(
        readDeployedCommit({
          url: URL,
          fetchText: respond(200, '<html></html>'),
          nonce,
        }),
      ).rejects.toThrow('https://x.test/commit.json is not JSON.');
    });
  });

  describe('and the request itself fails', () => {
    it('throws naming the url', async () => {
      await expect(
        readDeployedCommit({
          url: URL,
          fetchText: vi.fn().mockRejectedValue(new Error('boom')),
          nonce,
        }),
      ).rejects.toThrow('Could not read https://x.test/commit.json: boom');
    });
  });
});
