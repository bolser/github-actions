interface ActionInputs {
  path: string;
  commit: string | undefined;
}

interface readInputsParams {
  get: (name: string) => string;
}

const readInputs = ({ get }: readInputsParams): ActionInputs => {
  const path = get('path').trim();
  if (!path) throw new Error('path is required.');

  return { path, commit: get('commit').trim() || undefined };
};

export { readInputs, type ActionInputs };
