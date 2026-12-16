import { postSlack } from './slack.js';

describe('when called', () => {
  it('posts the text as JSON to the webhook', async () => {
    const fetchFn = vi.fn(async () => new Response('ok', { status: 200 }));

    await postSlack({
      webhookUrl: 'https://hooks.slack.com/services/x',
      text: 'Released',
      fetchFn,
    });

    expect(fetchFn).toHaveBeenCalledWith('https://hooks.slack.com/services/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Released' }),
    });
  });

  describe('and Slack returns an error', () => {
    it('throws with the status', async () => {
      const fetchFn = async () => new Response('no', { status: 500 });

      await expect(
        postSlack({
          webhookUrl: 'https://hooks.slack.com/services/x',
          text: 'Released',
          fetchFn,
        }),
      ).rejects.toThrow('Slack returned 500.');
    });
  });
});
