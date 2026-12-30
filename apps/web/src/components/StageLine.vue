<script setup lang="ts">
import { onScopeDispose, ref } from 'vue';
import { api, query } from '@/lib/api';
import { lifecycle } from '@/lib/labels';

/** Where every skill stands on its way to release. Choosing a station filters the list. */
const chosen = defineModel<string>({ required: true });
const emit = defineEmits<{ moved: [] }>();
const stages = ['quarantined', 'review', 'approved', 'published'] as const;
const counts = ref<number[] | null>(null);
const moving = ref(new Set<number>());
let stopMoving = 0;

let isReading = false;
async function read() {
  if (isReading) return;
  isReading = true;
  try {
    const next: number[] = await Promise.all(stages.map(async (lifecycleState) => (await api('GET', `/skills?${query({ page: 1, pageSize: 1, lifecycleState })}`)).total));
    const before = counts.value;
    counts.value = next;
    if (!before || next.every((count, index) => count === before[index])) return;
    // The track into a station runs for a moment when a skill arrives there.
    moving.value = new Set(next.flatMap((count, index) => (index && count > before[index]! ? [index - 1] : [])));
    clearTimeout(stopMoving);
    stopMoving = window.setTimeout(() => moving.value.clear(), 4000);
    emit('moved');
  } catch { /* The list below reports a server that does not answer. */ } finally { isReading = false; }
}
void read();
const timer = window.setInterval(() => { if (!document.hidden) void read(); }, 10_000);
onScopeDispose(() => { clearInterval(timer); clearTimeout(stopMoving); });
const lamp = (index: number) => (!counts.value?.[index] ? undefined : index === stages.length - 1 ? 'ok' : 'wait');
</script>
<template>
  <section class="panel line-box mb-6 p-5" aria-label="Dây chuyền kiểm định">
    <ol class="line">
      <li v-for="(stage, index) in stages" :key="stage" :data-lamp="lamp(index)" :data-moving="moving.has(index) || undefined">
        <button class="group flex items-baseline gap-2 rounded text-left" :aria-pressed="chosen === stage" @click="chosen = chosen === stage ? '' : stage">
          <span class="text-2xl font-semibold tabular-nums" :class="!counts?.[index] && 'text-soft'">{{ counts?.[index] ?? '–' }}</span>
          <span class="group-hover:text-ink" :class="chosen === stage ? 'text-brand underline underline-offset-4' : 'text-soft'">{{ lifecycle[stage]![0] }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>
