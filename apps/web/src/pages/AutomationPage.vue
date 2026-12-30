<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';
import AutomationConnections from '@/components/AutomationConnections.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { zoned } from '@/lib/automation';
import { automationState, executionStatus, operationState, revisionStatus } from '@/lib/labels';
import { searchable } from '@/lib/search';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const session = useSession();
const { data, error, loading, reload } = useLoad(() => api<any[]>('GET', '/automation/workflows'));
const { data: status, reload: reloadStatus } = useLoad(() => api('GET', '/automation/status'));
const { busy, error: actionError, act } = useAction();
const checked = ref<{ ok: boolean; message: string } | null>(null);
const check = () => act(async () => { checked.value = null; checked.value = await api('POST', '/automation/status/check'); await reloadStatus(); });
const isManaging = ref(false);
const text = ref('');
const state = ref('');
const shown = computed(() => (data.value ?? []).filter((item) => (!state.value || item.state === state.value) && searchable(item.name).includes(searchable(text.value))));
const isReady = computed(() => status.value?.main.isAuthorized && status.value?.preview.isAuthorized);
const timer = window.setInterval(() => { if (!loading.value && !document.hidden) void reload(); }, 10_000);
onScopeDispose(() => clearInterval(timer));
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Automation Studio</h1><p class="mt-1 text-soft">Mô tả công việc bằng tiếng Việt, chạy thử với dữ liệu mẫu, rồi duyệt để máy tự chạy.</p></div>
    <div class="flex flex-wrap gap-3"><button v-if="session.can('automation.publish')" class="btn" @click="isManaging = true">Kết nối</button><RouterLink class="btn-main" to="/automation/new"><AppIcon name="plus" />Tạo quy trình</RouterLink></div>
  </div>
  <section v-if="status" class="panel mb-6 p-4" aria-label="Trạng thái dịch vụ">
    <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
      <span v-for="[label, item] in ([['n8n thật', status.main], ['n8n thử', status.preview]] as const)" :key="label"><b :class="item.isAuthorized ? 'text-ok' : 'text-warn'">{{ item.isAuthorized ? 'Sẵn sàng' : 'Chưa sẵn sàng' }}</b> {{ label }}<span v-if="item.message" class="text-soft">: {{ item.message }}</span></span>
      <button v-if="session.can('automation.publish') && status.isEnabled" class="btn ml-auto px-3 py-1" :disabled="busy" @click="check">Kiểm tra môi trường thử</button>
    </div>
    <p v-if="checked" role="status" class="mt-2" :class="checked.ok ? 'text-ok' : 'text-bad'">{{ checked.message }}</p>
    <p v-if="!isReady" class="mt-2 text-xs text-soft">Bạn vẫn soạn và lưu bản nháp được. Chạy thử và bật tự động cần cả hai dịch vụ; cách cấu hình nằm ở mục Automation Studio trong README.</p>
  </section>
  <AppError class="mb-6" :error="actionError" />
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.length === 0 && 'Chưa có quy trình nào. Hãy bấm Tạo quy trình để bắt đầu từ mô tả hoặc từ mẫu.'" @retry="reload">
    <div class="mb-4 flex flex-wrap gap-3"><input v-model="text" type="search" class="field max-w-xs" placeholder="Tìm quy trình…" aria-label="Tìm quy trình" /><select v-model="state" class="field w-auto" aria-label="Trạng thái"><option value="">Mọi trạng thái</option><option v-for="(label, key) in automationState" :key="key" :value="key">{{ label[0] }}</option></select></div>
    <div class="panel overflow-x-auto">
      <table class="table"><thead><tr><th>Quy trình</th><th>Đang vận hành</th><th>Bản mới nhất</th><th>Lần chạy gần nhất</th><th>Lần tiếp theo</th></tr></thead><tbody>
        <tr v-for="item in shown" :key="item.id">
          <td><RouterLink class="link" :to="`/automation/${item.id}`">{{ item.name }}</RouterLink><span v-if="!item.isOwner" class="block text-xs text-soft">Bạn được giao duyệt</span><span v-if="item.notice" class="block max-w-md text-xs text-warn">{{ item.notice }}</span></td>
          <td class="space-x-2 whitespace-nowrap"><AppBadge v-if="item.operation" :of="operationState" :value="item.operation.kind" /><AppBadge v-else :of="automationState" :value="item.state" /><span v-if="item.live">v{{ item.live.number }}</span></td>
          <td class="space-x-2 whitespace-nowrap"><template v-if="item.latest"><span>v{{ item.latest.number }}</span><AppBadge :of="revisionStatus" :value="item.latest.status" /></template><span v-else class="text-soft">Chưa có</span></td>
          <td class="whitespace-nowrap"><template v-if="item.lastExecution"><AppBadge :of="executionStatus" :value="item.lastExecution.status" /> {{ zoned(item.lastExecution.startedAt, item.live?.timezone ?? status?.timezone) }}</template><span v-else class="text-soft">Chưa chạy</span></td>
          <td class="whitespace-nowrap">{{ item.live?.nextRun ? zoned(item.live.nextRun, item.live.timezone) : 'Không có lịch' }}</td>
        </tr>
        <tr v-if="!shown.length"><td colspan="5" class="text-center text-soft">Không có quy trình phù hợp.</td></tr>
      </tbody></table>
    </div>
  </LoadState>
  <AppModal v-if="isManaging" title="Kết nối" @close="isManaging = false"><AutomationConnections /></AppModal>
</template>
