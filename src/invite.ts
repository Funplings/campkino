/**
 * The code from an invite link (campkino.com/#/join/<code>).
 * The browser keeps it while the person signs in, and forgets it when they join.
 */
const KEY = 'film-forum-invite';
export const linkCode = (path: string) => path.match(/^\/join\/([0-9a-f]{32})\/?$/)?.[1];

/** Keeps the code from the address, if the person opened an invite link. */
export function keepInviteCode(code: string | undefined) {
  if (code) localStorage.setItem(KEY, code);
  else localStorage.removeItem(KEY);
}
export const inviteCode = () => localStorage.getItem(KEY) ?? undefined;
export const forgetInviteCode = () => localStorage.removeItem(KEY);
