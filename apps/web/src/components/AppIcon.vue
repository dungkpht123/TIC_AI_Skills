<script setup lang="ts">
const paths = {
  library: 'M4 5h16v14H4zM4 10h16M9 10v9', source: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  review: 'M9 12l2 2 4-5M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', model: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', audit: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 010 7M22 21c0-3-1-5-4-6', plus: 'M12 5v14M5 12h14', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', coin: 'M5 20V11M12 20V5M19 20v-6',
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template><svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]" /></svg></template>
