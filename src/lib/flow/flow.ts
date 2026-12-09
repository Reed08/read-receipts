// Onboarding order and the year choice. Pure, so it's easy to test.

export type Step = 'welcome' | 'access' | 'contacts' | 'setup' | 'crunching' | 'people' | 'ready'

/** Default year: the current one, else the newest year that has messages. */
export function defaultYear(years: number[], currentYear: number): number | null {
  if (years.includes(currentYear)) return currentYear
  return years.length ? Math.max(...years) : null
}
