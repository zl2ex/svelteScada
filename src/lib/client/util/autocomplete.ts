/**
 * Filters autocomplete items by a case-insensitive substring match.
 *
 * @param items - candidate items
 * @param query - text to match against each item
 * @param [limit] - optionally return maximum number of results
 * @returns the matching items, capped at `limit` if provided
 */
export function filterAutocompleteItems(items: string[], query: string, limit?: number) {
  const normalized = query.trim().toLowerCase();
  const filtered = items
    .filter((item) => item.toLowerCase().includes(normalized))
    .sort((a, b) => a.length - b.length);

  if (limit) return filtered.slice(0, Math.max(0, limit));
  return filtered;
}

/**
 * Finds an autocomplete item whose value exactly equals the query.
 *
 * @param items - candidate items
 * @param query - exact value to look for
 * @returns the matching item, or null when none matches
 */
export function findExactAutocompleteItem(items: string[], query: string) {
  return items.find((item) => item === query) ?? null;
}
