interface ActionInputs {
  url: string;
  checkout: boolean;
}

interface readInputsParams {
  get: (name: string) => string;
}

const readInputs = ({ get }: readInputsParams): ActionInputs => {
  const url = get('url').trim();
  if (!url) throw new Error('url is required.');
  if (!/^https?:\/\//.test(url)) throw new Error('url must be an http(s) URL.');

  return { url, checkout: get('checkout').trim() !== 'false' };
};

export { readInputs, type ActionInputs };
