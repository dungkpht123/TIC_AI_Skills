<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import StageLine from '@/components/StageLine.vue';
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
const isFiltering = ref(false);
const extra = computed(() => [...selects.map(([key]) => filters[key]), filters.tag].filter(Boolean).length);
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Skills Catalog</h1><p class="mt-1 text-soft">Tìm và dùng các Skill đã qua kiểm định.</p></div>
    <RouterLink v-if="session.can('skill.author')" to="/skills/moi" class="btn-main"><AppIcon name="plus" />Gửi Skill nội bộ</RouterLink>
  </div>
  <StageLine v-if="session.can('review.read')" v-model="filters.lifecycleState" @moved="reload" />
  <div class="mb-4 flex flex-wrap items-start gap-3">
    <input v-model="text" type="search" class="field sm:max-w-sm" placeholder="Tìm theo tên, mô tả, nhãn…" aria-label="Tìm skill" />
    <select v-model="filters.domain" class="field sm:w-auto" aria-label="Lĩnh vực"><option value="">Mọi lĩnh vực</option><option v-for="domain in domains" :key="domain.id" :value="domain.id">{{ domain.label }}</option></select>
    <button class="btn" :aria-expanded="isFiltering" @click="isFiltering = !isFiltering">Lọc thêm{{ extra ? ` (${extra})` : '' }}</button>
  </div>
  <div v-if="isFiltering" class="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
    <select v-for="[key, all, labels] in selects" :key="key" v-model="filters[key]" class="field" :aria-label="all"><option value="">{{ all }}</option><option v-for="([label], value) in labels" :key="value" :value="value">{{ label }}</option></select>
    <input v-model.lazy.trim="filters.tag" class="field" placeholder="Nhãn chính xác, ví dụ api" aria-label="Nhãn" />
  </div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Không có Skill nào phù hợp, hoặc chưa có Skill nào được phát hành.'" @retry="reload">
    <ul class="panel divide-y divide-line/60 overflow-hidden">
      <li v-for="skill in data.data" :key="skill.id" class="relative grid gap-x-8 gap-y-3 px-5 py-4 hover:bg-raised/50 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div class="min-w-0">
          <div class="flex flex-wrap items-baseline gap-x-3"><RouterLink :to="`/skills/${skill.id}`" class="text-base font-semibold after:absolute after:inset-0">{{ skill.displayName }}</RouterLink><code class="text-xs text-soft">{{ skill.slug }}@{{ skill.currentVersion.version }}</code></div>
          <p class="mt-1 line-clamp-2 max-w-[75ch] text-soft">{{ skill.description || 'Chưa có mô tả.' }}</p>
          <p class="mt-2 text-xs text-soft">{{ [domainName(skill.domain), ...skill.tags.slice(0, 4)].join(', ') }}</p>
        </div>
        <dl class="grid grid-cols-2 content-start gap-x-4 gap-y-2 text-xs">
          <div><dt class="text-soft">Trạng thái</dt><dd><AppBadge :of="lifecycle" :value="skill.currentVersion.lifecycleState" /></dd></div>
          <div><dt class="text-soft">Nguồn</dt><dd><AppBadge :of="sourceType" :value="skill.sourceType" /></dd></div>
          <div><dt class="text-soft">License</dt><dd><AppBadge :of="licenseStatus" :value="skill.currentVersion.licenseStatus" /></dd></div>
          <div><dt class="text-soft">Security</dt><dd><AppBadge :of="securityStatus" :value="skill.currentVersion.securityStatus" /></dd></div>
        </dl>
      </li>
    </ul>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>
</template>
