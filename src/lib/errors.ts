/** An error whose message is written for the user, so the page shows it as it is. */
export class ReadableError extends Error {}

/** Shows our own messages, but never the text of a library. */
export function explainError(error: unknown): string {
  if (error instanceof ReadableError) return error.message;

  // The original text is for developers, so it only goes to the console
  console.warn('Unexplained error:', error);
  return 'Something went wrong. Try again in a moment, or reload the page.';
}
