/**
 * Is the visitor probably on a Mac? Only used to add a hint; nothing is ever
 * blocked. iPads say "Macintosh" too, but they have a touch screen.
 */
export function isMac(userAgent: string, maxTouchPoints: number): boolean {
  return /Macintosh/.test(userAgent) && maxTouchPoints <= 1
}
