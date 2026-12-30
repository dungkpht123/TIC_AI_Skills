<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue';
defineProps<{ title: string }>();
defineEmits<{ close: [] }>();
const dialog = useTemplateRef('dialog');
onMounted(() => dialog.value?.showModal());
</script>
<template>
  <dialog ref="dialog" class="m-auto w-[min(40rem,94vw)] rounded-xl border border-line bg-panel p-6 text-ink backdrop:bg-black/60" :aria-label="title" @close="$emit('close')">
    <div class="mb-5 flex items-center justify-between"><h2 class="text-lg">{{ title }}</h2><button class="btn px-3 py-1" @click="dialog?.close()">Đóng</button></div>
    <slot />
  </dialog>
</template>
