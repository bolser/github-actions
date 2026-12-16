interface postSlackParams {
  webhookUrl: string;
  text: string;
  fetchFn: typeof fetch;
}

const postSlack = async ({
  webhookUrl,
  text,
  fetchFn,
}: postSlackParams): Promise<void> => {
  const response = await fetchFn(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) throw new Error(`Slack returned ${response.status}.`);
};

export { postSlack };
