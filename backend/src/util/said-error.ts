// An error with two texts: `message` in English for logs, the CLI and agents, `vi` for the person who reads the app's screen.

/** An error whose Vietnamese text travels with it to the app. */
export function saidError(en: string, vi: string, cause?: unknown): Error & { vi: string } {
  return Object.assign(new Error(en, cause === undefined ? undefined : { cause }), { vi });
}

/** The Vietnamese text of an error, when it carries one. */
export function viOf(error: unknown): string | undefined {
  const vi = (error as { vi?: unknown } | null | undefined)?.vi;
  return typeof vi === "string" && vi ? vi : undefined;
}
