<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue';
import { highlighter } from '@/lib/highlight';

const props = defineProps<{ path: string; content: string }>();
const line = defineModel<number>('line', { required: true });
/** Colours cost more than text, so a very long file goes without them. */
const COLOURED = 3000;
const rows = computed(() => {
  const lines = props.content.split(/\r?\n/);
  const paint = lines.length > COLOURED ? (text: string) => [{ text, color: '' }] : highlighter(props.path);
  return lines.map(paint);
});
const box = useTemplateRef('box');
watch(() => [props.path, props.content, line.value], async () => {
  await nextTick();
  box.value?.querySelector('[data-current]')?.scrollIntoView({ block: 'nearest' });
}, { immediate: true });
</script>
<template>
  <div ref="box" class="overflow-auto pb-4 font-mono leading-[1.62]" tabindex="0">
    <div class="w-max min-w-full">
      <div v-for="(tokens, index) in rows" :key="index" class="min-h-[1.62em] pr-5 whitespace-pre" :class="line === index + 1 && 'bg-raised'" :data-current="line === index + 1 || undefined" @click="line = index + 1"><span class="mr-5 inline-block w-[3.5em] text-right text-[.93em] text-soft/70 select-none" aria-hidden="true">{{ index + 1 }}</span><span v-for="(token, at) in tokens" :key="at" :class="token.color">{{ token.text }}</span></div>
    </div>
  </div>
</template>
