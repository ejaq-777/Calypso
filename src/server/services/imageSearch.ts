import type { ImageSearchOptions } from '../../imageSearch';

type SearchFilter = Record<string, unknown>;
type Query = Record<string, unknown>;
const MIB = 1024 * 1024;

export class InvalidImageSearch extends Error {}

function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new InvalidImageSearch('Invalid search filter or sort option.');
  }
  return value as T;
}

export function parseImageSearch(query: Query): ImageSearchOptions {
  const search = query.search === undefined ? '' : query.search;
  if (typeof search !== 'string' || search.length > 255) {
    throw new InvalidImageSearch('Filename search must contain at most 255 characters.');
  }
  return {
    search: search.trim(),
    privacy: choice(query.privacy, ['all', 'warnings', 'clear'], query.warningsOnly === 'true' ? 'warnings' : 'all'),
    size: choice(query.size, ['all', 'small', 'medium', 'large'], 'all'),
    sort: choice(query.sort, ['newest', 'oldest', 'name', 'largest', 'smallest'], 'newest'),
  };
}

// Use the existing warning predicate so custom warning preferences still apply.
export function buildImageSearchFilter(options: ImageSearchOptions, warningFilter: SearchFilter): SearchFilter {
  const clauses: SearchFilter[] = [];
  if (options.search) {
    const literal = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clauses.push({ originalName: { $regex: literal, $options: 'i' } });
  }
  if (options.privacy === 'warnings') clauses.push(warningFilter);
  if (options.privacy === 'clear') clauses.push({ $nor: [warningFilter] });
  if (options.size === 'small') clauses.push({ fileSize: { $lt: MIB } });
  if (options.size === 'medium') clauses.push({ fileSize: { $gte: MIB, $lt: 3 * MIB } });
  if (options.size === 'large') clauses.push({ fileSize: { $gte: 3 * MIB } });
  return clauses.length ? { $and: clauses } : {};
}

// A unique tie-breaker keeps pagination stable for equal names, dates or sizes.
export function imageSearchSort(sort: ImageSearchOptions['sort']): Record<string, 1 | -1> {
  switch (sort) {
    case 'oldest': return { createdAt: 1, _id: 1 };
    case 'name': return { originalName: 1, _id: 1 };
    case 'largest': return { fileSize: -1, _id: -1 };
    case 'smallest': return { fileSize: 1, _id: 1 };
    default: return { createdAt: -1, _id: -1 };
  }
}
