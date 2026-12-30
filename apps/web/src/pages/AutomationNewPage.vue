<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import AskAi from '@/components/AskAi.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { type Plan, stepLabels, triggerText } from '@/lib/automation';
import { useAction, useLoad } from '@/lib/use';

const router = useRouter();
const { data, error, loading, reload } = useLoad(() => api<{ templates: { key: string; plan: Plan }[] }>('GET', '/automation/catalog'));
const { busy, error: actionError, act } = useAction();
// One key for this form: sending it again after a lost answer opens the workflow that already exists.
const requestKey = crypto.randomUUID();
const text = ref('');
const cloudAllowed = ref(false);
const create = (body: object) => act(async () => { const { id } = await api('POST', '/automation/workflows', { requestKey, ...body }); await router.push(`/automation/${id}`); });
const about: Record<string, string> = { 'code-task': 'Giao việc bằng nút bấm, webhook hoặc commit mới. Cần một dự án trong Development Studio và một Agent có model.', 'daily-sales': 'Cần nguồn đơn hàng và nhóm Telegram để bật thật. Chạy thử được ngay với dữ liệu mẫu.', 'webhook-sales': 'Chạy trọn vẹn trên máy này, không cần tài khoản bên ngoài.' };
</script>
<template>
  <div class="mb-6"><RouterLink class="link text-xs" to="/automation">Automation Studio</RouterLink><h1>Tạo quy trình</h1></div>
  <AppError class="mb-6" :error="actionError" />
  <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
    <section class="panel p-5" aria-label="Mô tả công việc"><h2 class="mb-4">Mô tả công việc</h2>
      <AskAi v-model="text" :busy="busy" :cloud-allowed="cloudAllowed" submit-label="Nhờ AI soạn" placeholder="Ví dụ: Khi tôi giao việc, để Code Agent sửa dự án Quản lý kho, chạy npm test, hỏng thì cho sửa lại tối đa 3 lần rồi chờ tôi duyệt." @consent="cloudAllowed = $event" @send="create({ ...$event, cloudAllowed })" />
    </section>
    <section class="space-y-4" aria-label="Mẫu dùng thử"><h2>Hoặc bắt đầu từ mẫu</h2>
      <LoadState :loading="loading" :error="error" :has-data="!!data" @retry="reload">
        <article v-for="{ key, plan } in data!.templates" :key="key" class="panel p-5"><h3 class="font-semibold">{{ plan.name }}</h3><p class="mt-1 text-soft">{{ [triggerText(plan), ...plan.steps.map((step) => stepLabels[step.kind])].join(' → ') }}</p><p class="mt-2 text-xs text-soft">{{ about[key] }}</p><button class="btn mt-4" :disabled="busy" :aria-label="`Dùng mẫu ${plan.name}`" @click="create({ template: key })">Dùng mẫu này</button></article>
      </LoadState>
    </section>
  </div>
</template>
