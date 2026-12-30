/** Lower case without Vietnamese diacritics, so "kiem dinh" finds "Kiểm định". */
export const searchable = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' ').toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '');
