import { smokeCheck } from './smoke-check.js';
import type { PageResponse } from './smoke-check.js';

const home = { url: 'https://example.org/', text: 'Welcome' };
const about = { url: 'https://example.org/about', text: 'About us' };

const respond =
  (pages: Record<string, PageResponse[]>) =>
  async ({ url }: { url: string }): Promise<PageResponse> => {
    const queue = pages[url];
    const next = queue.length > 1 ? queue.shift() : queue[0];

    if (!next) throw new Error(`no response for ${url}`);

    return next;
  };

describe('when called', () => {
  describe('and every page returns 200 with its text', () => {
    it('passes', async () => {
      const fetchPage = respond({
        [home.url]: [{ status: 200, body: '<h1>Welcome</h1>' }],
        [about.url]: [{ status: 200, body: '<h1>About us</h1>' }],
      });

      expect(
        await smokeCheck({
          targets: [home, about],
          fetchPage,
          attempts: 3,
          waitMs: 0,
        }),
      ).toEqual({ pass: true });
    });
  });

  describe('and a page returns 200 without its text', () => {
    it('fails naming the page and the text', async () => {
      const fetchPage = respond({
        [home.url]: [{ status: 200, body: '<h1>Maintenance</h1>' }],
      });

      expect(
        await smokeCheck({
          targets: [home],
          fetchPage,
          attempts: 3,
          waitMs: 0,
        }),
      ).toEqual({
        pass: false,
        reason:
          'https://example.org/ returned 200 but did not contain "Welcome".',
      });
    });
  });

  describe('and a page returns 503 on every attempt', () => {
    it('fails naming the status', async () => {
      const fetchPage = respond({ [home.url]: [{ status: 503, body: '' }] });

      expect(
        await smokeCheck({
          targets: [home],
          fetchPage,
          attempts: 3,
          waitMs: 0,
        }),
      ).toEqual({ pass: false, reason: 'https://example.org/ returned 503.' });
    });

    it('tries the page the given number of times', async () => {
      const fetchPage = vi.fn(
        respond({ [home.url]: [{ status: 503, body: '' }] }),
      );

      await smokeCheck({ targets: [home], fetchPage, attempts: 3, waitMs: 0 });

      expect(fetchPage).toHaveBeenCalledTimes(3);
    });
  });

  describe('and a page returns 503 then 200 with its text', () => {
    it('passes', async () => {
      const fetchPage = respond({
        [home.url]: [
          { status: 503, body: '' },
          { status: 200, body: 'Welcome' },
        ],
      });

      expect(
        await smokeCheck({
          targets: [home],
          fetchPage,
          attempts: 3,
          waitMs: 0,
        }),
      ).toEqual({ pass: true });
    });
  });

  describe('and a page cannot be fetched on any attempt', () => {
    it('fails with the error message', async () => {
      const fetchPage = async (): Promise<PageResponse> => {
        throw new Error('getaddrinfo ENOTFOUND example.org');
      };

      expect(
        await smokeCheck({
          targets: [home],
          fetchPage,
          attempts: 2,
          waitMs: 0,
        }),
      ).toEqual({
        pass: false,
        reason:
          'https://example.org/ could not be fetched: getaddrinfo ENOTFOUND example.org.',
      });
    });
  });

  describe('and an earlier page fails', () => {
    it('does not check the later pages', async () => {
      const fetchPage = vi.fn(
        respond({
          [home.url]: [{ status: 500, body: '' }],
          [about.url]: [{ status: 200, body: 'About us' }],
        }),
      );

      await smokeCheck({
        targets: [home, about],
        fetchPage,
        attempts: 1,
        waitMs: 0,
      });

      expect(fetchPage).not.toHaveBeenCalledWith({ url: about.url });
    });
  });
});
