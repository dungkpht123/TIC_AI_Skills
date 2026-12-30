<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import LoadState from '@/components/LoadState.vue';
import { api, ApiError } from '@/lib/api';
import { canConnect, forgetFolder, isRefusal, pickFolder, readFileList, readFolder, rememberFolder, type Skipped, upload } from '@/lib/folder';
import { time } from '@/lib/labels';
import { useAction, useLoad } from '@/lib/use';

const router = useRouter();
const { data, error, loading, reload } = useLoad(() => api<any[]>('GET', '/studio/projects'));
const { busy, error: actionError, act } = useAction();
const progress = ref('');
const result = shallowRef<{ id: string; skipped: Skipped[] } | null>(null);

async function create(name: string, scan: () => ReturnType<typeof readFolder>, folder?: FileSystemDirectoryHandle) {
  result.value = null;
  await act(async () => {
    let id = '';
    try {
      progress.value = 'Đang đọc thư mục…';
      const found = await scan();
      if (!found.files.length) throw new ApiError(0, 'EMPTY', 'Thư mục không có file văn bản nào dùng được.', []);
      progress.value = `Đang nhập ${found.files.length} file…`;
      id = (await api('POST', '/studio/projects', { name })).id;
      const { skipped } = await upload(id, found);
      if (folder) await rememberFolder(id, folder);
      if (skipped.length) result.value = { id, skipped }; else await router.push(`/studio/${id}`);
    } catch (caught) {
      // Half a project is of no use.
      if (id) await api('DELETE', `/studio/projects/${id}`).catch(() => {});
      throw caught instanceof ApiError ? caught : new ApiError(0, 'FOLDER', caught instanceof Error && !(caught instanceof DOMException) ? caught.message : 'Không đọc được thư mục.', []);
    }
  });
  progress.value = '';
  await reload();
}
async function connect() {
  try {
    const folder = await pickFolder();
    await create(folder.name, () => readFolder(folder), folder);
  } catch (caught) { if (!isRefusal(caught)) throw caught; }
}
async function choose(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = input.files;
  if (files?.length) await create(files[0]!.webkitRelativePath.split('/')[0]!, () => readFileList(files));
  input.value = '';
}
async function remove(project: any) {
  if (!confirm(`Xoá "${project.name}" khỏi Studio? Thư mục trên máy không bị ảnh hưởng.`)) return;
  if (await act(() => api('DELETE', `/studio/projects/${project.id}`))) await forgetFolder(project.id);
  await reload();
}
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Development Studio</h1><p class="mt-1 text-soft">Kết nối một thư mục trên máy, nhờ AI sửa hoặc thiết kế thêm, rồi duyệt từng file trước khi ghi.</p></div>
    <button v-if="canConnect()" class="btn-main" :disabled="busy" @click="connect"><AppIcon name="plus" />{{ progress || 'Kết nối thư mục' }}</button>
    <label v-else class="btn-main cursor-pointer">{{ progress || 'Chọn thư mục' }}<input type="file" class="sr-only" webkitdirectory :disabled="busy" @change="choose" /></label>
  </div>
  <p v-if="!canConnect()" class="mb-6 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-warn">Trình duyệt này không ghi được vào thư mục, nên kết quả chỉ tải về dạng ZIP. Muốn ghi thẳng, hãy dùng Chrome hoặc Edge.</p>
  <AppError class="mb-6" :error="actionError" />
  <section v-if="result" class="panel mb-6 p-5" aria-label="Kết quả nhập">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2>Đã kết nối. Bỏ qua {{ result.skipped.length }} mục.</h2><RouterLink class="btn-main" :to="`/studio/${result.id}`">Mở dự án</RouterLink></div>
    <ul class="mt-3 max-h-60 overflow-auto text-xs"><li v-for="item in result.skipped" :key="item.path" class="py-0.5"><code>{{ item.path }}</code> <span class="text-soft">{{ item.reason }}</span></li></ul>
  </section>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.length === 0 && 'Chưa có thư mục nào được kết nối.'" @retry="reload">
    <ul class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <li v-for="project in data" :key="project.id" class="panel flex items-center justify-between gap-3 p-5">
        <div class="min-w-0"><RouterLink class="link block truncate text-base" :to="`/studio/${project.id}`">{{ project.name }}</RouterLink><span class="text-xs text-soft">{{ project._count.files }} file, kết nối {{ time(project.createdAt) }}</span></div>
        <button class="btn-bad px-3 py-1" :disabled="busy" :aria-label="`Xoá ${project.name}`" @click="remove(project)">Xoá</button>
      </li>
    </ul>
  </LoadState>
</template>
