<script setup lang="ts">
import type { ApiError } from '@/lib/api';
defineProps<{ error: ApiError | null }>();
</script>
<template>
  <div v-if="error" role="alert" class="rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-bad">
    {{ error.message }}
    <ul v-if="error.reasons.length" class="mt-1 list-disc pl-5"><li v-for="reason in error.reasons" :key="reason">{{ reason }}</li></ul>
  </div>
</template>
