<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, useTemplateRef, watch } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import type { FlowNode, FlowState } from '@/lib/flow';

/** Steps from left to right. Steps in one column stand side by side; what a step uses hangs below it. */
const props = defineProps<{ columns: FlowNode[][]; selected?: string }>();
const emit = defineEmits<{ pick: [id: string] }>();

const CELL = 136;
const GAP = 24;
const BOX = 72;
const WIDE = 212;
const ROW = 136;
const words: Record<FlowState, string> = { idle: 'chưa chạy', running: 'đang chạy', ok: 'xong', wait: 'cần xem', bad: 'lỗi' };

interface Placed { node: FlowNode; x: number; y: number; width: number; isTool: boolean }
interface Edge { key: string; path: string; ends: [number, number][]; state: 'idle' | 'running' | 'ok'; isTool: boolean }
const isWide = (node: FlowNode) => !!node.uses?.length;
const edgeState = (from: FlowState, to: FlowState): Edge['state'] => (to === 'running' ? 'running' : from === 'ok' && to !== 'idle' ? 'ok' : 'idle');
/** x is the middle of a node, y the middle of its box. */
const plan = computed(() => {
  const nodes: Placed[] = [];
  const edges: Edge[] = [];
  const middle = Math.max(...props.columns.map((column) => (column.length - 1) / 2)) * ROW + BOX / 2;
  let left = 0;
  let before: Placed[] = [];
  for (const column of props.columns) {
    const width = Math.max(...column.map((node) => Math.max(isWide(node) ? WIDE : CELL, (node.uses?.length ?? 0) * CELL)));
    const x = left + width / 2;
    const placed = column.map((node, index): Placed => ({ node, x, y: middle + (index - (column.length - 1) / 2) * ROW, width: isWide(node) ? WIDE : BOX, isTool: false }));
    for (const from of before) for (const to of placed) {
      const [x1, x2] = [from.x + from.width / 2, to.x - to.width / 2];
      const bend = Math.max(24, (x2 - x1) / 2);
      edges.push({ key: `${from.node.id}>${to.node.id}`, path: `M${x1} ${from.y}C${x1 + bend} ${from.y} ${x2 - bend} ${to.y} ${x2} ${to.y}`, ends: [[x1, from.y], [x2, to.y]], state: edgeState(from.node.state, to.node.state), isTool: false });
    }
    for (const parent of placed) {
      nodes.push(parent);
      const tools = parent.node.uses ?? [];
      tools.forEach((node, index) => {
        const tool: Placed = { node, x: x + (index - (tools.length - 1) / 2) * CELL, y: parent.y + ROW, width: BOX, isTool: true };
        const [top, bottom] = [parent.y + BOX / 2, tool.y - BOX / 2];
        const start = x + (index - (tools.length - 1) / 2) * Math.min(48, (WIDE - 48) / tools.length);
        nodes.push(tool);
        edges.push({ key: `${parent.node.id}/${node.id}`, path: `M${start} ${top}C${start} ${top + 32} ${tool.x} ${bottom - 32} ${tool.x} ${bottom}`, ends: [[start, top], [tool.x, bottom]], state: node.state === 'running' ? 'running' : node.state === 'ok' ? 'ok' : 'idle', isTool: true });
      });
    }
    before = placed;
    left += width + GAP;
  }
  return { nodes, edges, width: left - GAP, height: Math.max(...nodes.map(({ y }) => y)) + BOX / 2 + 52 };
});

// Moving around
const PAD = 28;
const box = useTemplateRef('box');
const size = reactive({ width: 0, height: 0 });
const at = reactive({ x: 0, y: 0, scale: 1 });
let isMoved = false;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** All of it when that stays readable. Otherwise the part where something happens. */
function fit() {
  if (!size.width) return;
  isMoved = false;
  const { width, height, nodes } = plan.value;
  at.scale = clamp(Math.min((size.width - PAD * 2) / width, (size.height - PAD * 2) / height), 0.6, 1.1);
  const focus = nodes.find(({ node }) => ['running', 'wait', 'bad'].includes(node.state)) ?? nodes[0]!;
  const place = (room: number, length: number, middle: number) => (length * at.scale + PAD * 2 <= room ? (room - length * at.scale) / 2 : clamp(room / 2 - middle * at.scale, room - PAD - length * at.scale, PAD));
  at.x = place(size.width, width, focus.x);
  at.y = place(size.height, height, focus.y);
}
function zoom(factor: number, x = size.width / 2, y = size.height / 2) {
  isMoved = true;
  const scale = clamp(at.scale * factor, 0.3, 2);
  at.x = x - ((x - at.x) * scale) / at.scale;
  at.y = y - ((y - at.y) * scale) / at.scale;
  at.scale = scale;
}
function wheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  const { left, top } = box.value!.getBoundingClientRect();
  zoom(Math.exp(-event.deltaY / 400), event.clientX - left, event.clientY - top);
}
const isDragging = ref(false);
function grab(event: PointerEvent) {
  if (event.button || (event.target as Element).closest('button')) return;
  box.value!.setPointerCapture(event.pointerId);
  isDragging.value = true;
}
function drag(event: PointerEvent) {
  if (!isDragging.value) return;
  isMoved = true;
  at.x += event.movementX;
  at.y += event.movementY;
}
const observer = new ResizeObserver(([entry]) => { Object.assign(size, { width: entry!.contentRect.width, height: entry!.contentRect.height }); if (!isMoved) fit(); });
onMounted(() => observer.observe(box.value!));
onScopeDispose(() => observer.disconnect());
watch(() => props.columns.flat().map(({ id, state, uses }) => `${id} ${state} ${uses?.length}`).join(), () => { if (!isMoved) fit(); });
/** Tab can reach a node outside the view. The browser would scroll the box, so the view moves instead. */
function reveal({ x, y }: Placed) {
  box.value!.scrollTo(0, 0);
  const [left, top] = [at.x + x * at.scale, at.y + y * at.scale];
  if (left < 40 || left > size.width - 40) at.x += size.width / 2 - left;
  if (top < 40 || top > size.height - 40) at.y += size.height / 2 - top;
}
const MAP = 132;
const hasMap = computed(() => size.width >= 720 && size.height >= 260);
</script>
<template>
  <div ref="box" class="canvas" :class="isDragging && 'cursor-grabbing'" :style="{ backgroundPosition: `${at.x}px ${at.y}px`, backgroundSize: `${22 * at.scale}px ${22 * at.scale}px` }" @wheel="wheel" @pointerdown="grab" @pointermove="drag" @pointerup="isDragging = false" @pointercancel="isDragging = false">
    <div class="absolute top-0 left-0 origin-top-left" :style="{ width: `${plan.width}px`, height: `${plan.height}px`, transform: `translate(${at.x}px, ${at.y}px) scale(${at.scale})` }">
      <svg class="absolute inset-0 overflow-visible" :width="plan.width" :height="plan.height" aria-hidden="true">
        <g v-for="edge in plan.edges" :key="edge.key" class="edge" :data-state="edge.state">
          <path :d="edge.path" :stroke-dasharray="edge.isTool && edge.state !== 'running' ? '4 5' : undefined" /><circle v-for="([x, y], index) in edge.ends" :key="index" :cx="x" :cy="y" r="4" />
        </g>
      </svg>
      <ol>
        <li v-for="place in plan.nodes" :key="place.node.id" class="absolute" :style="{ left: `${place.x - (place.isTool || place.width === BOX ? CELL : place.width) / 2}px`, top: `${place.y - BOX / 2}px`, width: `${place.isTool || place.width === BOX ? CELL : place.width}px` }">
          <component :is="place.node.canPick ? 'button' : 'div'" :type="place.node.canPick ? 'button' : undefined" class="node" :class="[place.width > BOX && 'node-wide', place.isTool && 'node-tool', selected === place.node.id && 'node-on']" :data-state="place.node.state" :aria-pressed="place.node.canPick && selected !== undefined ? selected === place.node.id : undefined" :title="[place.node.title, place.node.detail].filter(Boolean).join('\n')" @click="place.node.canPick && emit('pick', place.node.id)" @focus="reveal(place)">
            <span class="node-box"><AppIcon :name="place.node.icon" class="!size-7" />
              <span v-if="place.width > BOX" class="min-w-0 flex-1 text-left"><b class="block truncate">{{ place.node.title }}</b><span v-if="place.node.detail" class="block truncate text-[13px] text-soft">{{ place.node.detail }}</span><span v-if="place.node.mark" class="block text-xs text-warn">{{ place.node.mark }}</span></span>
              <span v-if="place.node.state !== 'idle'" class="badge" aria-hidden="true"><AppIcon v-if="place.node.state === 'ok'" name="check" class="!size-3" /><AppIcon v-else-if="place.node.state === 'bad'" name="close" class="!size-3" /><AppIcon v-else-if="place.node.state === 'running'" name="play" class="!size-2.5" /><template v-else>!</template></span>
            </span>
            <span v-if="place.width === BOX" class="mt-1.5 block w-full text-center"><b class="block truncate">{{ place.node.title }}</b><span v-if="place.node.detail" class="block truncate text-[13px] text-soft">{{ place.node.detail }}</span></span>
            <span v-if="place.node.mark && place.width === BOX" class="block text-center text-xs text-warn">{{ place.node.mark }}</span><span class="sr-only">({{ words[place.node.state] }})</span>
          </component>
        </li>
      </ol>
    </div>
    <div class="absolute bottom-3 left-3 flex gap-1">
      <button type="button" class="control" aria-label="Xem vừa sơ đồ" title="Xem vừa sơ đồ" @click="fit"><AppIcon name="expand" class="!size-4" /></button>
      <button type="button" class="control" aria-label="Phóng to sơ đồ" title="Phóng to (Ctrl + lăn chuột)" @click="zoom(1.25)"><AppIcon name="plus" class="!size-4" /></button>
      <button type="button" class="control" aria-label="Thu nhỏ sơ đồ" title="Thu nhỏ (Ctrl + lăn chuột)" @click="zoom(0.8)"><AppIcon name="minus" class="!size-4" /></button>
    </div>
    <svg v-if="hasMap" class="pointer-events-none absolute right-3 bottom-3 rounded-md border border-line bg-panel/90" :width="MAP" height="72" :viewBox="`-40 -40 ${plan.width + 80} ${plan.height + 80}`" aria-hidden="true">
      <rect v-for="{ node, x, y, width } in plan.nodes" :key="node.id" class="mini" :data-state="node.state" :x="x - width / 2" :y="y - BOX / 2" :width="width" :height="BOX" rx="14" />
      <rect :x="-at.x / at.scale" :y="-at.y / at.scale" :width="size.width / at.scale" :height="size.height / at.scale" fill="none" stroke="var(--color-soft)" stroke-width="6" />
    </svg>
  </div>
</template>
<style scoped>
@reference '../style.css';
.canvas { @apply relative cursor-grab overflow-hidden bg-page select-none; touch-action: pan-y; background-image: radial-gradient(var(--color-line) 1.2px, transparent 1.2px); }
.node { --tone: var(--color-line); @apply block w-full px-1; }
.node[data-state='running'] { --tone: var(--color-brand-2); }
.node[data-state='ok'] { --tone: var(--color-ok); }
.node[data-state='wait'] { --tone: var(--color-warn); }
.node[data-state='bad'] { --tone: var(--color-bad); }
.node-box { @apply relative mx-auto grid size-18 place-items-center rounded-2xl border-2 bg-panel text-ink; border-color: var(--tone); }
.node[data-state='idle'] .node-box { @apply text-soft; }
.node-wide { @apply px-0; }
.node-wide .node-box { @apply flex w-full items-center gap-3 px-4; }
.node-tool .node-box { @apply rounded-full text-brand; }
button.node:hover .node-box { @apply bg-raised; }
.node-on .node-box { @apply bg-chosen; box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-brand) 30%, transparent); }
.node[data-state='running'] .node-box { animation: breathe 1.6s ease-in-out infinite; }
.badge { @apply absolute -right-2 -bottom-2 grid size-5 place-items-center rounded-full text-xs font-semibold text-page; background: var(--tone); }
.node-tool .badge { @apply right-0 -bottom-1; }
.control { @apply grid size-8 place-items-center rounded-md border border-line bg-panel text-soft hover:border-brand hover:text-ink; }
.edge { --tone: var(--color-line); }
.edge[data-state='ok'] { --tone: var(--color-ok); }
.edge[data-state='running'] { --tone: var(--color-brand); }
.edge path { fill: none; stroke: var(--tone); stroke-width: 2; }
.edge circle { fill: var(--color-page); stroke: var(--tone); stroke-width: 2; }
.edge[data-state='running'] path { stroke-dasharray: 8 8; animation: flow 0.6s linear infinite; }
.mini { fill: var(--color-line); }
.mini[data-state='ok'] { fill: var(--color-ok); }
.mini[data-state='running'] { fill: var(--color-brand-2); }
.mini[data-state='wait'] { fill: var(--color-warn); }
.mini[data-state='bad'] { fill: var(--color-bad); }
@keyframes flow { to { stroke-dashoffset: -16; } }
@keyframes breathe { 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--color-brand-2) 28%, transparent); } }
</style>
