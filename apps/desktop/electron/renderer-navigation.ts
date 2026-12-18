const sameProtocolAndHost = (left: URL, right: URL) =>
  left.protocol === right.protocol && left.host === right.host;

export const isAllowedRendererNavigation = (url: string, allowedOrigins: ReadonlyArray<string>) => {
  const requested = URL.parse(url);
  if (!requested?.host) return false;
  return allowedOrigins.some((origin) => {
    const allowed = origin ? URL.parse(origin) : null;
    return allowed !== null && sameProtocolAndHost(requested, allowed);
  });
};
