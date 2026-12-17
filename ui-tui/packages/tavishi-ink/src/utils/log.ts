export function logError(error: unknown): void {
  if (!process.env.TAVISHI_INK_DEBUG_ERRORS) {
    return
  }

  console.error(error)
}
