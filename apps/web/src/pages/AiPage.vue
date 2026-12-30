<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { searchable } from '@/lib/search';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const session = useSession();
const canManage = computed(() => session.can('ai.manage'));
const { data, error, loading, reload } = useLoad(async () => {
  const [providers, agents] = await Promise.all([api<any[]>('GET', '/ai/providers'), api<any[]>('GET', '/ai/agents')]);
  return { providers, agents };
});
const { busy, error: actionError, act } = useAction();
const run = async (action: () => Promise<unknown>) => { const isDone = await act(action); await reload(); return isDone; };

const tabs = [['all', 'Tất cả nguồn'], ['on', 'Đang bật'], ['off', 'Đang tắt'], ['local', 'Nội bộ']] as const;
const tab = ref<(typeof tabs)[number][0]>('all');
const text = ref('');
const shown = computed(() => (data.value?.providers ?? []).filter((provider) =>
  (tab.value === 'all' || (tab.value === 'local' ? provider.hosting === 'local' : provider.enabled === (tab.value === 'on'))) &&
  searchable(provider.name, provider.vendor, ...provider.models.map((model: any) => model.name)).includes(searchable(text.value))));
const stats = computed(() => {
  const providers = data.value?.providers ?? [];
  return [
    ['layers', String(providers.length), 'Nguồn AI'], ['model', String(providers.reduce((sum, provider) => sum + provider.models.length, 0)), 'Model'],
    ['bolt', String(providers.filter((provider) => provider.enabled).length), 'Nguồn đang bật'], ['coin', 'Chưa có dữ liệu', 'Chi phí tháng này'], ['review', 'Chưa có dữ liệu', 'Độ ổn định kết nối'],
  ] as const;
});
const usable = computed(() => (data.value?.providers ?? []).filter((provider) => provider.enabled).map((provider) => ({ ...provider, models: provider.models.filter((model: any) => model.enabled) })));
const isOff = (model: any) => model && (!model.enabled || !model.provider.enabled);
/** The current model stays in the list even when it is off, so the field never looks empty. */
const offOption = (model: any) => (isOff(model) ? model : null);
const tint = (slug: string) => `hsl(${[...slug].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 360} 22% 34%)`;

const isAdding = ref(false);
const form = reactive({ slug: '', name: '', vendor: '', description: '', hosting: 'cloud' });
async function add() {
  if (await run(() => api('POST', '/ai/providers', form))) { isAdding.value = false; Object.assign(form, { slug: '', name: '', vendor: '', description: '' }); }
}
const openId = ref('');
const opened = computed(() => data.value?.providers.find((provider) => provider.id === openId.value));
const model = reactive({ name: '', modelIdentifier: '' });
const editingModelId = ref('');
const editingIdentifier = ref('');
async function addModel() {
  if (await run(() => api('POST', `/ai/providers/${openId.value}/models`, model))) Object.assign(model, { name: '', modelIdentifier: '' });
}
const checked = ref('');
const openProvider = (id: string) => { actionError.value = null; checked.value = ''; editingModelId.value = ''; openId.value = id; };
function editIdentifier(item: any) {
  actionError.value = null;
  editingModelId.value = item.id;
  editingIdentifier.value = item.modelIdentifier ?? '';
}
async function saveIdentifier(item: any) {
  if (await run(() => api('PATCH', `/ai/models/${item.id}`, { modelIdentifier: editingIdentifier.value }))) editingModelId.value = '';
}
async function check(item: any) {
  checked.value = '';
  if (await act(() => api('POST', `/ai/models/${item.id}/check`))) checked.value = `${item.name} dùng được.`;
}
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>AI Sources &amp; Models</h1><p class="mt-1 text-soft">Chọn nguồn AI và model được phép dùng, rồi phân công cho từng Agent.</p></div>
    <button v-if="canManage" class="btn-main" @click="actionError = null; isAdding = true"><AppIcon name="plus" />Thêm nguồn AI</button>
  </div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" @retry="reload">
    <div class="grid gap-6 2xl:grid-cols-[1fr_21rem]">
      <div class="min-w-0">
        <ul class="mb-6 flex flex-wrap gap-x-10 gap-y-4 border-b border-line pb-5">
          <li v-for="[icon, value, label] in stats" :key="label" class="flex items-center gap-3"><AppIcon :name="icon" class="text-soft" /><div><b class="block" :class="/^\d/.test(value) ? 'text-xl' : 'text-sm'">{{ value }}</b><span class="text-xs text-soft">{{ label }}</span></div></li>
        </ul>
        <div class="mb-5 flex flex-wrap gap-3">
          <button v-for="[key, label] in tabs" :key="key" :class="tab === key ? 'btn-main' : 'btn'" :aria-pressed="tab === key" @click="tab = key">{{ label }}</button>
          <input v-model="text" type="search" class="field ml-auto sm:max-w-72" placeholder="Tìm model, nhà cung cấp…" aria-label="Tìm model hoặc nhà cung cấp" />
        </div>
        <AppError v-if="!isAdding && !openId" class="mb-4" :error="actionError" />
        <p v-if="!shown.length" class="panel p-8 text-center text-soft">Không có nguồn AI nào phù hợp.</p>
        <ul class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <li v-for="provider in shown" :key="provider.id" class="panel flex flex-col p-5">
            <div class="flex items-start gap-3">
              <span class="grid size-12 shrink-0 place-items-center rounded-lg text-lg font-bold" :style="{ background: tint(provider.slug) }" aria-hidden="true">{{ provider.name[0] }}</span>
              <div class="min-w-0 flex-1"><h2>{{ provider.name }}</h2><span class="text-xs text-soft">{{ provider.vendor }}</span></div>
              <span class="lamp" :class="provider.enabled ? 'text-ok' : 'text-soft'">{{ provider.enabled ? 'Đang bật' : 'Đang tắt' }}</span>
            </div>
            <p class="mt-4 flex-1 text-soft">{{ provider.description }}<span v-if="provider.hosting === 'local'"> Vận hành nội bộ.</span></p>
            <div class="mt-5 flex items-end justify-between gap-3">
              <div class="flex flex-wrap gap-1.5">
                <span v-for="item in provider.models.slice(0, 2)" :key="item.id" class="rounded-md bg-raised px-2 py-1 text-xs font-medium" :class="!item.enabled && 'line-through opacity-60'">{{ item.name }}</span>
                <button class="link px-1 text-xs" :aria-label="`Xem model của ${provider.name}`" @click="openProvider(provider.id)">{{ provider.models.length > 2 ? `+${provider.models.length - 2} model` : 'Chi tiết' }}</button>
              </div>
              <button v-if="canManage" role="switch" :aria-checked="provider.enabled" :aria-label="`Bật ${provider.name}`" :disabled="busy" class="h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors" :class="provider.enabled ? 'bg-brand-2' : 'bg-line'" @click="run(() => api('PATCH', `/ai/providers/${provider.id}`, { enabled: !provider.enabled }))"><span class="block size-5 rounded-full bg-white transition-transform" :class="provider.enabled && 'translate-x-5'" /></button>
            </div>
          </li>
        </ul>
      </div>
      <aside class="space-y-6">
        <section class="panel p-5">
          <h2 class="border-b border-line pb-3">Phân công Agent</h2>
          <div v-for="agent in data!.agents" :key="agent.id" class="border-b border-line/50 py-3 last:border-0 last:pb-0">
            <b class="mb-2 block">{{ agent.name }}</b>
            <template v-if="canManage">
              <label v-for="[key, current, label] in ([['primaryModelId', agent.primaryModel, 'Chính'], ['fallbackModelId', agent.fallbackModel, 'Dự phòng']] as const)" :key="key" class="mb-2 flex items-center gap-2"><span class="w-20 shrink-0 text-xs text-soft">{{ label }}</span>
                <select class="field py-1" :value="current?.id ?? ''" :disabled="busy" :aria-label="`${agent.name}, model ${label.toLowerCase()}`" @change="run(() => api('PATCH', `/ai/agents/${agent.id}`, { [key]: ($event.target as HTMLSelectElement).value }))">
                  <option value="">Chưa phân công</option><option v-if="offOption(current)" :value="current.id">{{ current.name }} (đang tắt)</option>
                  <optgroup v-for="provider in usable" :key="provider.id" :label="provider.name"><option v-for="item in provider.models" :key="item.id" :value="item.id">{{ item.name }}</option></optgroup>
                </select>
              </label>
            </template>
            <span v-else class="text-soft">{{ [agent.primaryModel, agent.fallbackModel].filter(Boolean).map((item) => item.name + (isOff(item) ? ' (đang tắt)' : '')).join(' / ') || 'Chưa phân công' }}</span>
          </div>
        </section>
        <section class="panel p-5"><h2 class="border-b border-line pb-3">Chi phí &amp; sử dụng</h2><p class="pt-4 text-soft">Số token của từng lượt chạy hiện trong Development Studio. Chưa quy đổi thành chi phí.</p></section>
      </aside>
    </div>
  </LoadState>
  <AppModal v-if="isAdding" title="Thêm nguồn AI" @close="isAdding = false">
    <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="add">
      <label><span class="label">Tên hiển thị</span><input v-model="form.name" class="field" maxlength="100" required /></label><label><span class="label">Mã (kebab-case)</span><input v-model="form.slug" class="field font-mono" pattern="[a-z0-9]+(-[a-z0-9]+)*" required /></label>
      <label><span class="label">Nhà cung cấp</span><input v-model="form.vendor" class="field" maxlength="100" required /></label><label><span class="label">Nơi vận hành</span><select v-model="form.hosting" class="field"><option value="cloud">Đám mây</option><option value="local">Nội bộ</option></select></label>
      <label class="sm:col-span-2"><span class="label">Mô tả</span><textarea v-model="form.description" class="field" rows="2" maxlength="500" required /></label>
      <AppError class="sm:col-span-2" :error="actionError" /><button class="btn-main sm:col-span-2" :disabled="busy">Thêm</button>
    </form>
  </AppModal>
  <AppModal v-if="opened" :title="`Model của ${opened.name}`" @close="openId = ''">
    <p v-if="!['anthropic', 'ollama'].includes(opened.slug)" class="mb-4 rounded-lg border border-warn/30 bg-warn/10 p-3 text-sm text-soft">Development Studio hiện chỉ gọi được Claude và Ollama. Điền model ID chưa tự kết nối nhà cung cấp này.</p>
    <ul class="mb-5 divide-y divide-line/50">
      <li v-for="item in opened.models" :key="item.id" class="flex flex-wrap items-center justify-between gap-3 py-2"><div class="min-w-0 flex-1"><b>{{ item.name }}</b><code v-if="editingModelId !== item.id" class="block text-xs text-soft">{{ item.modelIdentifier ?? 'Chưa có model ID' }}</code>
          <div v-else class="mt-2 flex flex-wrap gap-2"><input v-model="editingIdentifier" class="field min-w-48 flex-1 py-1 font-mono" maxlength="200" :aria-label="`Model ID ${item.name}`" /><button class="btn px-3 py-1" :disabled="busy" :aria-label="`Lưu ID ${item.name}`" @click="saveIdentifier(item)">Lưu ID</button><button class="btn px-3 py-1" :disabled="busy" @click="editingModelId = ''">Huỷ</button></div>
        </div>
        <button v-if="canManage && ['anthropic', 'ollama'].includes(opened.slug)" class="btn ml-auto px-3 py-1" :disabled="busy" :aria-label="`Kiểm tra ${item.name}`" @click="check(item)">Kiểm tra</button>
        <button v-if="canManage && editingModelId !== item.id" class="btn px-3 py-1" :disabled="busy" :aria-label="`Sửa ID ${item.name}`" @click="editIdentifier(item)">Sửa ID</button>
        <button v-if="canManage" class="btn px-3 py-1" :disabled="busy" :aria-label="`${item.enabled ? 'Tắt' : 'Bật'} ${item.name}`" @click="run(() => api('PATCH', `/ai/models/${item.id}`, { enabled: !item.enabled }))">{{ item.enabled ? 'Tắt' : 'Bật' }}</button><span v-else class="text-soft">{{ item.enabled ? 'Đang bật' : 'Đang tắt' }}</span></li>
    </ul>
    <form v-if="canManage" class="grid gap-3 border-t border-line pt-5 sm:grid-cols-2" @submit.prevent="addModel">
      <label><span class="label">Tên model</span><input v-model="model.name" class="field" maxlength="100" required /></label><label><span class="label">Model ID của nhà cung cấp</span><input v-model="model.modelIdentifier" class="field font-mono" maxlength="200" /></label><button class="btn sm:col-span-2" :disabled="busy">Thêm model</button>
    </form>
    <p v-if="checked" role="status" class="mt-4 text-ok">{{ checked }}</p>
    <AppError class="mt-4" :error="actionError" />
  </AppModal>
</template>
