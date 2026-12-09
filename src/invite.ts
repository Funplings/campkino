/**
 * The code from an invite link (campkino.com/#/join/<code>).
 * The browser keeps it while the person signs in, and forgets it when they join.
 */
const KEY = 'film-forum-invite';
const CODE = /^#\/join\/([0-9a-f]{32})\b/;

/** Keeps the code from the address, if the person opened an invite link. */
export function keepInviteCode() {
  const code = location.hash.match(CODE)?.[1];
  if (code) localStorage.setItem(KEY, code);
}
export const inviteCode = () => localStorage.getItem(KEY) ?? undefined;
export const forgetInviteCode = () => localStorage.removeItem(KEY);
