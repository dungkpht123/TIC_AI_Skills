<script setup lang="ts">
const page = defineModel<number>({ required: true });
defineProps<{ total: number; size: number }>();
</script>
<template>
  <nav class="mt-4 flex items-center justify-between text-soft" aria-label="Phân trang">
    <span>{{ total }} kết quả</span>
    <span v-if="total > size" class="flex items-center gap-3">
      <button class="btn px-3 py-1" :disabled="page <= 1" @click="page--">Trước</button>
      Trang {{ page }}/{{ Math.ceil(total / size) }}
      <button class="btn px-3 py-1" :disabled="page * size >= total" @click="page++">Sau</button>
    </span>
  </nav>
</template>
