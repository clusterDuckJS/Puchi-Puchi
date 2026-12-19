export const withRequestTimeout = (promise, timeoutMs = 12000) => {
  let timeoutId

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = globalThis.setTimeout(() => reject(new Error("Request timed out")), timeoutMs)
    }),
  ]).finally(() => {
    if (timeoutId !== undefined) {
      globalThis.clearTimeout(timeoutId)
    }
  })
}

export const isTimeoutError = (error) => error?.message === "Request timed out"
