export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function badRequest(message: string): HttpError {
  return new HttpError(400, message);
}

export function notFound(message = 'Not found'): HttpError {
  return new HttpError(404, message);
}

export function asString(value: unknown, field: string, opts: { max?: number; required?: boolean } = {}): string {
  const { max = 500, required = false } = opts;
  if (value === null || value === undefined) {
    if (required) throw badRequest(`${field} is required.`);
    return '';
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be text.`);
  const trimmed = value.trim();
  if (required && trimmed.length === 0) throw badRequest(`${field} is required.`);
  if (trimmed.length > max) throw badRequest(`${field} must be ${max} characters or fewer.`);
  return trimmed;
}

export function asPositiveInt(value: unknown, field: string): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${field} must be a positive whole number.`);
  return n;
}

export function parseId(value: unknown, field = 'id'): number {
  return asPositiveInt(value, field);
}
