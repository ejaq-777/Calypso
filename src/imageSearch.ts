export type PrivacyFilter = 'all' | 'warnings' | 'clear';
export type SizeFilter = 'all' | 'small' | 'medium' | 'large';
export type ImageSort = 'newest' | 'oldest' | 'name' | 'largest' | 'smallest';

export interface ImageSearchOptions {
  search: string;
  privacy: PrivacyFilter;
  size: SizeFilter;
  sort: ImageSort;
}

export function imageSearchParams(options: ImageSearchOptions): URLSearchParams {
  return new URLSearchParams({
    search: options.search.trim(),
    privacy: options.privacy,
    size: options.size,
    sort: options.sort,
  });
}
