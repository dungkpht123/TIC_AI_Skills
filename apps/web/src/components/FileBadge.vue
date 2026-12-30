<script setup lang="ts">
import { computed } from 'vue';
import { extensionOf } from '@/lib/highlight';

const props = defineProps<{ path: string }>();
const marks: Record<string, [string, string]> = {
  js: ['JS', 'text-[#f6d161]'], mjs: ['JS', 'text-[#f6d161]'], jsx: ['JS', 'text-[#f6d161]'], ts: ['TS', 'text-[#74acff]'], tsx: ['TS', 'text-[#74acff]'], vue: ['V', 'text-ok'], css: ['#', 'text-[#74acff]'], scss: ['#', 'text-[#74acff]'],
  html: ['<>', 'text-[#fe8b6c]'], json: ['{}', 'text-[#b2d982]'], md: ['M↓', 'text-[#78acff]'], py: ['PY', 'text-[#74acff]'], cs: ['C#', 'text-[#c599fc]'],
};
const mark = computed(() => marks[extensionOf(props.path)] ?? ['·', 'text-soft']);
</script>
<template><span class="inline-block w-5 shrink-0 text-center font-mono text-[11px] font-bold" :class="mark[1]" aria-hidden="true">{{ mark[0] }}</span></template>
