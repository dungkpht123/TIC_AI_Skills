<script setup lang="ts">
import type { ApiError } from '@/lib/api';
import AppError from './AppError.vue';
defineProps<{ loading: boolean; error: ApiError | null; hasData: boolean; empty?: string | false }>();
defineEmits<{ retry: [] }>();
</script>
<template>
  <div v-if="error" class="space-y-3"><AppError :error="error" /><button class="btn" @click="$emit('retry')">Thử lại</button></div>
  <p v-else-if="loading && !hasData" role="status" class="panel p-8 text-center text-soft">Đang tải…</p>
  <p v-else-if="empty" class="panel p-8 text-center text-soft">{{ empty }}</p>
  <slot v-else />
</template>
