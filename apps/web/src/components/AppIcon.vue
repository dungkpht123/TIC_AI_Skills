<script setup lang="ts">
const paths = {
  library: 'M4 5h16v14H4zM4 10h16M9 10v9', source: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  review: 'M9 12l2 2 4-5M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', model: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', audit: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 010 7M22 21c0-3-1-5-4-6', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', chat: 'M4 4h16v12H10l-5 4v-4H4zM8 8.5h8M8 12h5', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', coin: 'M5 20V11M12 20V5M19 20v-6',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', down: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6', search: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 5 6', play: 'M6 4.5q0-2 2-1L20 11q1 1 0 2L8 20.5q-2 1-2-1Z',
  leftPanel: 'M3 4h18v16H3zM9 4v16', bottomPanel: 'M3 4h18v16H3zM3 14h18', rightPanel: 'M3 4h18v16H3zM15 4v16', files: 'M8 3h8l5 5v13H8zM16 3v6h5M5 17H3V6h2', diff: 'M4 4h16v16H4ZM12 4v16M6 12h4m-2-2v4m6-2h4',
  stars: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9Zm8-2v6m-3-3h6', collapse: 'M7 3l5 5 5-5M7 21l5-5 5 5M5 12h14', copy: 'M8 8h12v13H8zM4 16V3h12', expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5', monitor: 'M3 4h18v13H3zM8 21h8m-4 0v-4',
  activity: 'M2 12h5l3-8 4 16 3-8h5', refresh: 'M20 11a8 8 0 1 0-2 7M20 4v7h-7', close: 'M6 6l12 12M6 18 18 6', clip: 'M20 11 11 20a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l9-9', up: 'M12 20V4m-7 7 7-7 7 7', check: 'M5 12l5 5L20 7', stop: 'M6 6h12v12H6z',
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template><svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]" /></svg></template>
