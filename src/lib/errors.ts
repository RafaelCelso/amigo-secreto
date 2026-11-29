/** An error whose message is meant for the person using the app (safe to show in a toast). */
export class UserError extends Error {}

/**
 * Message to send back to the browser: only our own user-facing errors pass through.
 * Anything else (database, storage, bugs) is logged on the server and replaced by a generic text,
 * so internal details never reach the page.
 */
export function publicMessage(e: unknown): string {
  if (e instanceof UserError) return e.message;
  console.error("[action]", e);
  return "Algo deu errado. Tente de novo em instantes.";
}
