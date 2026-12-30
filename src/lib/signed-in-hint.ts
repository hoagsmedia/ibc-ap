/**
 * Static public pages are the same file for everyone, so they can't know who is signed in. This
 * cookie lets the menu link to the dashboard instead of the login page. It holds no identity and
 * grants nothing: the server only trusts the session cookie.
 */
export const SIGNED_IN_HINT_COOKIE = "ibc-signed-in";

export function hasSignedInHint(cookies: string): boolean {
	return cookies.split("; ").includes(`${SIGNED_IN_HINT_COOKIE}=1`);
}
