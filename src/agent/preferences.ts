export function matchPreferences(preferences: readonly string[], evidence: readonly string[]) {
  const unique = [...new Set(preferences)];
  return { matched: unique.filter(tag => evidence.includes(tag)),
    unverified: unique.filter(tag => !evidence.includes(tag)) };
}