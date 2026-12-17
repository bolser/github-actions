import { createFetchText } from './fetch-text.js';

describe('when called', () => {
  it('returns the status and body', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response('hi', { status: 503 }));
    const fetchText = createFetchText({ timeoutMs: 10_000, fetchImpl });

    expect(await fetchText({ url: 'https://x.test/a' })).toEqual({
      status: 503,
      body: 'hi',
    });
  });

  it('asks for an uncached response and follows redirects', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(''));
    const fetchText = createFetchText({ timeoutMs: 10_000, fetchImpl });

    await fetchText({ url: 'https://x.test/a' });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://x.test/a',
      expect.objectContaining({
        headers: { 'Cache-Control': 'no-cache' },
        redirect: 'follow',
      }),
    );
  });
});
