<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { api } from '@/lib/api';
import { useAction, useLoad } from '@/lib/use';
import AppError from './AppError.vue';

const emit = defineEmits<{ changed: [] }>();
const { data, error, reload } = useLoad(async () => {
  const [connections, people] = await Promise.all([api<any[]>('GET', '/automation/connections'), api<any[]>('GET', '/automation/people')]);
  return { connections: connections.filter((item) => item.isMine), people };
});
const { data: credentials, error: credentialsError } = useLoad(() => api<any[]>('GET', '/automation/credentials'));
const { busy, error: actionError, act } = useAction();
const editing = ref<string | null>(null);
const blank = { alias: '', kind: 'orders_http', label: '', credentialId: '', enabled: true, sharedWith: [] as string[], url: '', listField: '', statusField: 'status', paidValue: 'paid', amountField: 'amountVnd', paidAtField: 'paidAt', fromParam: '', toParam: '', chatId: '' };
const form = reactive({ ...blank });
const kinds: Record<string, string> = { orders_http: 'Nguồn đơn hàng (HTTP)', telegram: 'Nhóm Telegram' };
const choices = computed(() => (credentials.value ?? []).filter((item) => item.kind === form.kind));
const orderFields = { statusField: 'Trường trạng thái', paidValue: 'Giá trị "đã thanh toán"', amountField: 'Trường số tiền (VND nguyên)', paidAtField: 'Trường thời điểm thanh toán', listField: 'Trường chứa danh sách (nếu có)', fromParam: 'Tham số từ lúc (nếu có)', toParam: 'Tham số đến lúc (nếu có)' } as const;
function open(item?: any) {
  actionError.value = null;
  Object.assign(form, { ...blank, sharedWith: [] }, item && { ...item, ...Object.fromEntries(Object.entries(item.config).map(([key, value]) => [key, value ?? ''])) });
  editing.value = item?.id ?? 'new';
}
async function save() {
  const { alias, kind, label, credentialId, sharedWith, enabled, chatId, url } = form;
  const config = kind === 'telegram' ? { chatId } : { url, ...Object.fromEntries(Object.keys(orderFields).map((key) => [key, form[key as keyof typeof orderFields]])) };
  const isNew = editing.value === 'new';
  if (await act(() => (isNew ? api('POST', '/automation/connections', { alias, kind, label, config, credentialId, sharedWith }) : api('PATCH', `/automation/connections/${editing.value}`, { label, config, credentialId, sharedWith, enabled })))) {
    editing.value = null;
    await reload();
    emit('changed');
  }
}
</script>
<template>
  <div class="space-y-4">
    <p class="text-soft">Khoá và token nằm trong n8n. TIC AI chỉ giữ tên, địa chỉ và tham chiếu. Sửa kết nối làm các lượt thử cũ hết hiệu lực; quy trình đang chạy vẫn dùng cấu hình đã duyệt.</p>
    <AppError :error="error ?? credentialsError" />
    <template v-if="!editing">
      <ul v-if="data?.connections.length" class="rounded-lg border border-line">
        <li v-for="item in data.connections" :key="item.id" class="flex flex-wrap items-center gap-3 border-b border-line/50 px-4 py-3 last:border-0"><div class="mr-auto"><b>{{ item.label }}</b><span class="block text-xs text-soft">{{ kinds[item.kind] }}, <code>{{ item.alias }}</code>{{ item.enabled ? '' : ', đang tắt' }}</span></div><button class="btn px-3 py-1" :aria-label="`Sửa ${item.label}`" @click="open(item)">Sửa</button></li>
      </ul>
      <p v-else-if="data" class="text-soft">Bạn chưa đăng ký kết nối nào.</p>
      <button class="btn-main" :disabled="!credentials" @click="open()">Thêm kết nối</button>
    </template>
    <form v-else class="space-y-4" @submit.prevent="save">
      <div class="grid gap-4 sm:grid-cols-2">
        <label><span class="label">Loại</span><select v-model="form.kind" class="field" :disabled="editing !== 'new'"><option v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</option></select></label>
        <label><span class="label">Bí danh</span><input v-model.trim="form.alias" class="field font-mono" placeholder="orders_read" required :disabled="editing !== 'new'" /></label>
        <label><span class="label">Tên hiển thị</span><input v-model="form.label" class="field" required maxlength="100" /></label>
        <label><span class="label">Thông tin xác thực trong n8n</span><select v-model="form.credentialId" class="field" required><option value="" disabled>Chọn</option><option v-for="item in choices" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label v-if="form.kind === 'telegram'"><span class="label">ID nhóm</span><input v-model.trim="form.chatId" class="field font-mono" placeholder="-1001234567890" required /></label>
        <template v-else>
          <label class="sm:col-span-2"><span class="label">Địa chỉ API (GET)</span><input v-model.trim="form.url" type="url" class="field font-mono" placeholder="https://" required /></label>
          <label v-for="(label, key) in orderFields" :key="key"><span class="label">{{ label }}</span><input v-model.trim="form[key]" class="field font-mono" /></label>
        </template>
      </div>
      <p v-if="!choices.length" class="text-xs text-warn">n8n chưa có thông tin xác thực loại này. Hãy tạo {{ form.kind === 'telegram' ? 'Telegram API' : 'Header Auth' }} trong n8n thật rồi mở lại bảng này.</p>
      <fieldset v-if="data!.people.length"><legend class="label">Người khác được dùng</legend><div class="flex flex-wrap gap-4"><label v-for="person in data!.people" :key="person.id" class="flex items-center gap-2"><input v-model="form.sharedWith" type="checkbox" :value="person.id" />{{ person.fullName }}</label></div></fieldset>
      <label v-if="editing !== 'new'" class="flex items-center gap-2"><input v-model="form.enabled" type="checkbox" />Cho phép quy trình mới dùng kết nối này</label>
      <AppError :error="actionError" />
      <div class="flex gap-3"><button class="btn-main" :disabled="busy">Lưu kết nối</button><button type="button" class="btn" @click="editing = null">Huỷ</button></div>
    </form>
  </div>
</template>
