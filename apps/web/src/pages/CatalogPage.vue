<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api, query } from '@/lib/api';
import { licenseStatus, lifecycle, risk, securityStatus, sourceType } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useDebounced, useLoad } from '@/lib/use';

const session = useSession();
const size = 12;
const text = ref('');
const search = useDebounced(() => text.value);
const page = ref(1);
const filters = reactive({ domain: '', lifecycleState: '', sourceType: '', licenseStatus: '', securityStatus: '', risk: '', tag: '' });
const { data: domains } = useLoad(() => api<any[]>('GET', '/catalog/domains'));
const domainName = (id: string) => domains.value?.find((domain) => domain.id === id)?.label ?? id;
const { data, error, loading, reload } = useLoad(() => api('GET', `/skills?${query({ page: page.value, pageSize: size, search: search.value, ...filters })}`), [page, search, () => ({ ...filters })]);
watch([search, filters], () => { page.value = 1; }, { flush: 'sync' });
const selects = [['lifecycleState', 'Mọi trạng thái', lifecycle], ['sourceType', 'Mọi loại nguồn', sourceType], ['licenseStatus', 'Mọi license', licenseStatus], ['securityStatus', 'Mọi security', securityStatus], ['risk', 'Mọi mức rủi ro', risk]] as const;
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Skills Catalog</h1><p class="mt-1 text-soft">Tìm và dùng các Skill đã qua kiểm định.</p></div>
    <RouterLink v-if="session.can('skill.author')" to="/skills/moi" class="btn-main"><AppIcon name="plus" />Gửi Skill nội bộ</RouterLink>
  </div>
  <div class="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <input v-model="text" type="search" class="field" placeholder="Tìm theo tên, mô tả, nhãn…" aria-label="Tìm skill" />
    <select v-model="filters.domain" class="field" aria-label="Lĩnh vực"><option value="">Mọi lĩnh vực</option><option v-for="domain in domains" :key="domain.id" :value="domain.id">{{ domain.label }}</option></select>
    <select v-for="[key, all, labels] in selects" :key="key" v-model="filters[key]" class="field" :aria-label="all"><option value="">{{ all }}</option><option v-for="([label], value) in labels" :key="value" :value="value">{{ label }}</option></select>
    <input v-model.lazy.trim="filters.tag" class="field" placeholder="Nhãn chính xác, ví dụ api" aria-label="Nhãn" />
  </div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Không có Skill nào phù hợp, hoặc chưa có Skill nào được phát hành.'" @retry="reload">
    <ul class="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      <li v-for="skill in data.data" :key="skill.id" class="panel relative flex flex-col p-5 transition-colors hover:border-brand-2">
        <div class="flex items-start justify-between gap-3"><RouterLink :to="`/skills/${skill.id}`" class="text-base font-semibold after:absolute after:inset-0">{{ skill.displayName }}</RouterLink><AppBadge :of="lifecycle" :value="skill.currentVersion.lifecycleState" /></div>
        <code class="text-xs text-soft">{{ skill.slug }}@{{ skill.currentVersion.version }}</code>
        <p class="mt-3 line-clamp-2 flex-1 text-soft">{{ skill.description || 'Chưa có mô tả.' }}</p>
        <div class="mt-4 flex flex-wrap gap-1.5"><span class="rounded-md bg-raised px-2 py-0.5 text-xs">{{ domainName(skill.domain) }}</span><span v-for="tag in skill.tags.slice(0, 4)" :key="tag" class="rounded-md bg-raised px-2 py-0.5 text-xs">{{ tag }}</span></div>
        <dl class="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs text-soft">
          <div><dt>Nguồn</dt><dd class="mt-1"><AppBadge :of="sourceType" :value="skill.sourceType" /></dd></div>
          <div><dt>License</dt><dd class="mt-1"><AppBadge :of="licenseStatus" :value="skill.currentVersion.licenseStatus" /></dd></div>
          <div><dt>Security</dt><dd class="mt-1"><AppBadge :of="securityStatus" :value="skill.currentVersion.securityStatus" /></dd></div>
        </dl>
      </li>
    </ul>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>
</template>
