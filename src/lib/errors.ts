export type AppErrorCode =
  | 'not-found'
  | 'rate-limited'
  | 'network'
  | 'server'
  | 'bad-data'
  | 'bad-input'
  | 'variant'
  | 'unfinished'
  | 'engine'

/** An error whose message is written for the user and safe to show as is. */
export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function messageOf(error: unknown): string {
  if (error instanceof AppError) return error.message
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'This device is out of storage space for the app.'
  return 'Something went wrong. Please try again.'
}
