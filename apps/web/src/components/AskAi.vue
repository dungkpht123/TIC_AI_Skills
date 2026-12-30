<script setup lang="ts">
import { computed, ref } from 'vue';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use';

/** `cloudAllowed` belongs to one workflow: its descriptions may go to a model outside this machine. */
const props = defineProps<{ busy: boolean; cloudAllowed: boolean; submitLabel: string; placeholder: string }>();
const emit = defineEmits<{ send: [value: { agentId: string; request: string }]; consent: [value: boolean] }>();
const text = defineModel<string>({ required: true });
const { data: agents, error } = useLoad(() => api<any[]>('GET', '/ai/agents'));
const agentId = ref('');
const provider = computed(() => agents.value?.find((item) => item.id === agentId.value)?.primaryModel?.provider);
const needsConsent = computed(() => provider.value && provider.value.slug !== 'ollama' && !props.cloudAllowed);
</script>
<template>
  <form class="space-y-3" @submit.prevent="emit('send', { agentId, request: text })">
    <label class="block"><span class="label">Yêu cầu</span><textarea v-model="text" class="field" rows="4" maxlength="4000" required :placeholder="placeholder" /></label>
    <label class="block"><span class="label">Agent</span><select v-model="agentId" class="field" required><option value="" disabled>Chọn Agent</option><option v-for="item in agents" :key="item.id" :value="item.id" :disabled="!item.primaryModel">{{ item.name }} ({{ item.primaryModel?.name ?? 'chưa có model' }})</option></select></label>
    <p v-if="error" class="text-xs text-bad">{{ error.message }}</p>
    <p v-else-if="agents && !agents.some((item) => item.primaryModel)" class="text-xs text-warn">Chưa Agent nào có model, nên chưa nhờ AI soạn được. Bạn vẫn dùng được mẫu và biểu mẫu. Quản trị viên phân công model ở trang <RouterLink class="link" to="/ai">AI Sources</RouterLink>.</p>
    <div v-if="needsConsent" class="rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn">{{ provider.name }} chạy ngoài máy bạn. Mô tả, kế hoạch và tên các kết nối của quy trình này sẽ được gửi tới nhà cung cấp. Khoá, địa chỉ, ID nhóm và dữ liệu đơn không được gửi.<button type="button" class="btn mt-2 w-full" :disabled="busy" @click="emit('consent', true)">Cho phép với quy trình này</button></div>
    <p v-else-if="cloudAllowed" class="text-xs text-soft">Quy trình được phép gửi mô tả tới model đám mây. <button type="button" class="link" :disabled="busy" @click="emit('consent', false)">Thu hồi</button></p>
    <button class="btn-main w-full" :disabled="busy || needsConsent || !agentId">{{ submitLabel }}</button>
  </form>
</template>
