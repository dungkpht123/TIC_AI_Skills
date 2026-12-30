<script setup lang="ts">
import { computed } from 'vue';
import type { Tone } from '@/lib/labels';

const props = defineProps<{ of: Record<string, [string, Tone]>; value: string }>();
const label = computed(() => props.of[props.value] ?? [props.value, 'plain' as Tone]);
const tones: Record<Tone, string> = { ok: 'bg-ok/15 text-ok', warn: 'bg-warn/15 text-warn', bad: 'bg-bad/15 text-bad', info: 'bg-brand-2/20 text-[#a9bfff]', plain: 'bg-raised text-soft' };
</script>
<template><span class="inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap" :class="tones[label[1]]">{{ label[0] }}</span></template>
