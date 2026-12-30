<script setup lang="ts">
import { computed } from 'vue';
import type { Tone } from '@/lib/labels';

const props = defineProps<{ of: Record<string, [string, Tone]>; value: string }>();
const label = computed(() => props.of[props.value] ?? [props.value, 'plain' as Tone]);
const tones: Record<Tone, string> = { ok: 'text-ok', warn: 'text-warn', bad: 'text-bad', info: 'text-ink', plain: 'text-soft' };
</script>
<template><span class="lamp" :class="tones[label[1]]">{{ label[0] }}</span></template>
