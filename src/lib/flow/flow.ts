// Onboarding helpers. Pure, so they're easy to test. (The screen order lives in
// `App.svelte`'s `Screen` type, the single source of truth.)

/** Default year: the current one, else the newest year that has messages. */
export function defaultYear(years: number[], currentYear: number): number | null {
  if (years.includes(currentYear)) return currentYear
  return years.length ? Math.max(...years) : null
}
