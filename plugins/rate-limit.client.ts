/** Shows the single "too many requests" toast for useRateLimit (FE-07). */
export default defineNuxtPlugin(() => {
  const { notify } = useUndoToast()
  setRateLimitNotifier((message) => notify(message, 5000, 'error'))
})
