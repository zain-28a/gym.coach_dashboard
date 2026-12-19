export class AppError extends Error {
  constructor(public code: string, message?: string, public data?: unknown) {
    super(message ?? code);
  }
}
export const invalid = (msg: string) => new AppError('invalid_input', msg);
export const notFound = (what: string) => new AppError('not_found', `${what} not found`);
