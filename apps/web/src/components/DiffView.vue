<script setup lang="ts">
import { structuredPatch } from 'diff';
import { computed } from 'vue';

const props = defineProps<{ before: string | null; after: string | null }>();
const plain = (text: string | null) => (text ?? '').replaceAll('\r\n', '\n');
const rows = computed(() => {
  // Stops after two seconds on very different large files and shows the new text instead.
  const patch = structuredPatch('', '', plain(props.before), plain(props.after), '', '', { context: 3, timeout: 2000 });
  if (!patch) return plain(props.after).split('\n').map((text, index) => ({ sign: '+', text, old: null as number | null, new: index + 1 as number | null }));
  return patch.hunks.flatMap((hunk) => {
    let left = hunk.oldStart;
    let right = hunk.newStart;
    return [{ sign: '@', text: `Từ dòng ${hunk.newStart}`, old: null, new: null }, ...hunk.lines.filter((line) => !line.startsWith('\\')).map((line) => ({
      sign: line[0]!, text: line.slice(1), old: line[0] === '+' ? null : left++, new: line[0] === '-' ? null : right++,
    }))];
  });
});
const colors: Record<string, string> = { '+': 'bg-ok/10 text-ok', '-': 'bg-bad/10 text-bad', '@': 'bg-raised text-soft' };
</script>
<template>
  <div class="overflow-auto font-mono text-xs leading-5">
    <table class="w-full border-collapse"><tbody>
      <tr v-for="(row, index) in rows" :key="index" :class="colors[row.sign]">
        <td class="w-12 px-2 text-right text-soft select-none">{{ row.old }}</td><td class="w-12 px-2 text-right text-soft select-none">{{ row.new }}</td>
        <td class="px-2 whitespace-pre">{{ row.sign === '@' ? '' : row.sign }}{{ row.text }}</td>
      </tr>
    </tbody></table>
    <p v-if="!rows.length" class="p-4 text-soft">File trống.</p>
  </div>
</template>
