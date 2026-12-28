export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function isHttpError(value: unknown): value is HttpError {
  return value instanceof HttpError;
}
