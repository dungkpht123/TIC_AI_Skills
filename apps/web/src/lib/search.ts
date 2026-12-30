/** Same rule as the API: lower case without Vietnamese diacritics. */
export const searchable = (...parts: string[]) => parts.join(' ').toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '');
