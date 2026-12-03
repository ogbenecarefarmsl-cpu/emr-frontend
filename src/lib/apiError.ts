/**
 * Turn an API error into a sentence a person can act on.
 * NestJS validation errors arrive as `message: string[]`; other errors as `message: string`.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: { message?: unknown } } })?.response?.data;
  const message = data?.message;
  if (Array.isArray(message) && message.length > 0) {
    return message.map((m) => String(m)).join('. ');
  }
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

/** HTTP status of an API error, if there is one. */
export function apiErrorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status;
}
