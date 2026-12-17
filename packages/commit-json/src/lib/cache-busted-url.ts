interface cacheBustedUrlParams {
  url: string;
  nonce: string;
}

const cacheBustedUrl = ({ url, nonce }: cacheBustedUrlParams): string =>
  `${url}${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(nonce)}`;

export { cacheBustedUrl };
