export const oauthCallbackRedirectUri = (scheme: string) => `${scheme}://auth/callback`;

export const isOAuthCallbackUrl = (candidate: string, scheme: string) => {
  const url = URL.parse(candidate);
  return (
    url !== null &&
    url.protocol === `${scheme}:` &&
    url.hostname === "auth" &&
    url.pathname === "/callback"
  );
};
