/**
 * Error type carrying an HTTP status code (and optional machine-readable code)
 * so services can throw and the Fastify error handler can translate cleanly.
 */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code ?? defaultCodeForStatus(statusCode);
  }
}

export function isHttpError(err: unknown): err is HttpError {
  return (
    err instanceof HttpError ||
    (typeof err === "object" &&
      err !== null &&
      typeof (err as { statusCode?: unknown }).statusCode === "number" &&
      typeof (err as { message?: unknown }).message === "string")
  );
}

function defaultCodeForStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    default:
      return statusCode >= 500 ? "INTERNAL_ERROR" : "ERROR";
  }
}
