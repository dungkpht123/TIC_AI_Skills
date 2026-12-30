<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api, query } from '@/lib/api';
import { importStatus, lifecycle, time } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const session = useSession();
const size = 20;
const page = ref(1);
const { data, error, loading, reload } = useLoad(() => api('GET', `/imports?page=${page.value}&pageSize=${size}`), [page]);
const { data: options, error: optionsError } = useLoad(async () => {
  const [{ adapters }, sources, domains] = await Promise.all([api<{ adapters: string[] }>('GET', '/imports/options'), api('GET', '/sources?pageSize=100'), api<any[]>('GET', '/catalog/domains')]);
  return { ways: [...adapters, 'zip'], domains, sources: sources.data.filter((source: any) => source.enabled && source.sourceType !== 'internal' && source.verificationStatus !== 'blocked') as any[] };
});
const names: Record<string, string> = { github: 'GitHub', zip: 'File ZIP', mock: 'Gói mẫu (mock)' };
const way = ref('github');
const form = reactive({ sourceId: '', ref: 'HEAD', path: '', domain: '' });
const sources = computed(() => options.value?.sources.filter((source) => way.value !== 'github' || source.canonicalUrl.startsWith('https://github.com/')) ?? []);
const file = shallowRef<File | null>(null);
const { busy, error: formError, act } = useAction();

/** What the source offers. A choice belongs to one source, ref and way, so it goes away when they change. */
const found = shallowRef<{ commitSha: string | null; skills: { path: string; label: string }[] } | null>(null);
watch(() => [way.value, form.sourceId, form.ref], () => { found.value = null; form.path = ''; formError.value = null; });
const discover = () => act(async () => {
  const wanted = `${way.value} ${form.sourceId} ${form.ref}`;
  const result = await api('GET', `/imports/discover?${query({ adapter: way.value, sourceId: form.sourceId, ref: form.ref })}`);
  if (wanted === `${way.value} ${form.sourceId} ${form.ref}`) found.value = result;
});

// The same key is sent until a request succeeds, so a retry after a lost answer does not import twice.
let key = crypto.randomUUID();
watch([form, way, file], () => { key = crypto.randomUUID(); });
async function submit() {
  const { sourceId, domain, path } = form;
  const send = () => way.value === 'zip'
    ? api('POST', `/imports/zip?${query({ sourceId, domain, fileName: file.value!.name })}`, file.value, { 'Idempotency-Key': key })
    // The commit that was shown is the one that is imported, even when the branch has moved since.
    : api('POST', '/imports', { adapter: way.value, sourceId, domain, path, ref: found.value!.commitSha ?? form.ref }, { 'Idempotency-Key': key });
  if (await act(send)) { key = crypto.randomUUID(); page.value = 1; await reload(); }
}
</script>
<template>
  <h1>Import Center</h1><p class="mt-1 mb-6 text-soft">Mọi gói đều vào vùng cách ly. Không script nào được chạy.</p>
  <AppError :error="optionsError" />
  <section v-if="session.can('import.create') && options" class="panel mb-6 p-6">
    <div class="mb-5 flex flex-wrap gap-3"><button v-for="name in options.ways" :key="name" :class="way === name ? 'btn-main' : 'btn'" :aria-pressed="way === name" @click="way = name">{{ names[name] }}</button></div>
    <p v-if="way === 'mock'" class="mb-5 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-warn">Gói mẫu là dữ liệu tổng hợp để tập dượt. Nội dung không lấy từ nguồn đã chọn và không thể phát hành.</p>
    <p v-else-if="way === 'zip'" class="mb-5 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-warn">File ZIP không chứng minh được commit gốc, nên chỉ để xem xét. Muốn phát hành, hãy import cùng skill từ GitHub.</p>
    <form class="grid gap-4 md:grid-cols-2" @submit.prevent="way === 'zip' || found ? submit() : discover()">
      <label><span class="label">Nguồn</span><select v-model="form.sourceId" class="field" required><option value="" disabled>Chọn nguồn</option><option v-for="source in sources" :key="source.id" :value="source.id">{{ source.name }}</option></select></label>
      <label v-if="way === 'zip'"><span class="label">File ZIP (tối đa 5 MB)</span><input type="file" accept=".zip" class="field" required @change="file = ($event.target as HTMLInputElement).files?.[0] ?? null" /></label>
      <label v-else><span class="label">Nhánh, tag hoặc commit (HEAD là nhánh mặc định)</span><input v-model.trim="form.ref" class="field font-mono" maxlength="200" required /></label>
      <template v-if="found">
        <p class="text-soft md:col-span-2">Có {{ found.skills.length }} skill{{ found.commitSha ? ' tại commit ' : '.' }}<code v-if="found.commitSha" class="break-all">{{ found.commitSha }}</code></p>
        <label v-if="found.skills.length"><span class="label">Skill</span><select v-model="form.path" class="field" required><option value="" disabled>Chọn skill</option><option v-for="skill in found.skills" :key="skill.path" :value="skill.path">{{ skill.label }}</option></select></label>
      </template>
      <label v-if="way === 'zip' || found?.skills.length"><span class="label">Lĩnh vực</span><select v-model="form.domain" class="field" required><option value="" disabled>Chọn lĩnh vực</option><option v-for="domain in options.domains" :key="domain.id" :value="domain.id">{{ domain.label }}</option></select></label>
      <AppError class="md:col-span-2" :error="formError" />
      <div class="md:col-span-2"><button v-if="way === 'zip' || found?.skills.length" class="btn-main" :disabled="busy">{{ busy ? 'Đang import…' : 'Import vào cách ly' }}</button><button v-else class="btn-main" :disabled="busy">{{ busy ? 'Đang tìm…' : 'Tìm skill trong nguồn' }}</button></div>
    </form>
  </section>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Chưa có lần import nào.'" @retry="reload">
    <div class="panel overflow-x-auto"><table class="table">
      <thead><tr><th>Thời gian</th><th>Nguồn và đường dẫn</th><th>Kết quả</th><th>Candidate</th><th>Commit</th></tr></thead>
      <tbody><tr v-for="job in data.data" :key="job.id">
        <td class="whitespace-nowrap">{{ time(job.createdAt) }}<span class="block text-xs text-soft">{{ job.submittedBy.fullName }}</span></td>
        <td><b>{{ job.source.name }}</b><code class="block text-xs text-soft">{{ job.sourcePath }} @ {{ job.requestedRef }}</code></td>
        <td><AppBadge :of="importStatus" :value="job.status" /><p v-for="reason in job.errorReport" :key="reason" class="mt-1 text-xs text-bad">{{ reason }}</p><p v-for="notice in job.notices" :key="notice" class="mt-1 max-w-md text-xs text-warn">{{ notice }}</p></td>
        <td><template v-if="job.skillVersion"><RouterLink class="link" :to="`/skills/${job.skillVersion.skill.id}/${job.skillVersion.version}`">{{ job.skillVersion.skill.slug }}@{{ job.skillVersion.version }}</RouterLink><br /><AppBadge :of="lifecycle" :value="job.skillVersion.lifecycleState" /></template><span v-else class="text-soft">Không tạo</span></td>
        <td class="text-soft"><code v-if="job.resolvedCommitSha" :title="job.resolvedCommitSha">{{ job.resolvedCommitSha.slice(0, 12) }}</code><template v-else>Không có</template><span class="block text-xs">{{ names[job.adapter] }}</span></td>
      </tr></tbody>
    </table></div>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>
</template>
