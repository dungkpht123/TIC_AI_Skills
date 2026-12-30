<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { risk, visibility } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

// Three uses: a new skill, a new version of a skill, and editing a draft.
const route = useRoute();
const router = useRouter();
const session = useSession();
const id = route.params.id as string | undefined;
const draft = route.params.version as string | undefined;
const mode = draft ? 'edit' : id ? 'version' : 'new';

const form = reactive({ slug: '', displayName: '', description: '', domain: '', tags: '', risk: 'low', visibility: 'organization', version: '1.0.0', changelog: '' });
const files = ref<{ path: string; content: string }[]>([]);
let versionId = '';
const { data: domains, error: loadError, loading, reload } = useLoad(async () => {
  const [list, template] = await Promise.all([api<any[]>('GET', '/catalog/domains'), api('GET', '/catalog/template')]);
  if (mode === 'new') files.value = [{ path: 'SKILL.md', content: template.skillMd }];
  else {
    const skill = await api('GET', `/skills/${id}`);
    const from = await api('GET', `/skills/${id}/versions/${draft ?? skill.currentVersion.version}`);
    Object.assign(form, { slug: skill.slug, displayName: skill.displayName, version: draft ?? from.version.replace(/\d+$/, (patch: string) => String(Number(patch) + 1)), changelog: draft ? from.changelog : '' });
    files.value = from.files.map((file: any) => ({ path: file.relativePath, content: file.content }));
    versionId = from.id;
  }
  return list;
});

/** Keeps the frontmatter equal to the form while the person types, so the template's own text is never sent for review. */
function syncFrontmatter() {
  const main = files.value.find((file) => file.path === 'SKILL.md');
  if (mode === 'new' && main) main.content = main.content.replace(/^---\n[\s\S]*?\n---(?=\n|$)/, () => `---\nname: ${form.slug}\ndescription: ${JSON.stringify(form.description.replace(/\s+/g, ' ').trim())}\n---`);
}
const { busy, error, act } = useAction();
const save = () => act(async () => {
  const { version, changelog } = form;
  const content = { changelog, files: files.value };
  let target = version;
  let skillId = id;
  if (mode === 'edit') await api('PUT', `/skill-versions/${versionId}/draft`, content);
  else if (mode === 'version') await api('POST', `/skills/${id}/versions`, { version, ...content });
  else ({ id: skillId, version: target } = await api('POST', '/skills', { ...form, tags: [...new Set(form.tags.split(',').map((tag) => tag.trim()).filter(Boolean))], ...content }));
  await router.push(`/skills/${skillId}/${target}`);
});
</script>
<template>
  <h1 class="mb-1">{{ route.meta.title }}</h1>
  <p class="mb-6 text-soft">{{ mode === 'new' ? 'Skill được lưu thành bản nháp. Bạn xem lại rồi mới gửi duyệt.' : `${form.displayName} (${form.slug})` }}</p>
  <LoadState :loading="loading" :error="loadError" :has-data="!!domains" @retry="reload">
    <form class="max-w-5xl space-y-6" @submit.prevent="save">
      <section class="panel grid gap-4 p-6 md:grid-cols-2">
        <template v-if="mode === 'new'">
          <label><span class="label">Tên hiển thị</span><input v-model="form.displayName" class="field" minlength="2" maxlength="200" required /></label>
          <label><span class="label">Mã skill (kebab-case)</span><input v-model="form.slug" class="field font-mono" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="64" placeholder="api-design-review" required @input="syncFrontmatter" /></label>
          <label class="md:col-span-2"><span class="label">Mô tả</span><textarea v-model="form.description" class="field" rows="2" minlength="10" maxlength="1024" required @input="syncFrontmatter" /></label>
          <label><span class="label">Lĩnh vực</span><select v-model="form.domain" class="field" required><option value="" disabled>Chọn lĩnh vực</option><option v-for="domain in domains" :key="domain.id" :value="domain.id">{{ domain.label }}</option></select></label>
          <label><span class="label">Nhãn, cách nhau bằng dấu phẩy</span><input v-model="form.tags" class="field" placeholder="api, nestjs" /></label>
          <label><span class="label">Mức rủi ro</span><select v-model="form.risk" class="field"><option v-for="([label], value) in risk" :key="value" :value="value">{{ label }}</option></select></label>
          <label><span class="label">Ai được xem sau khi phát hành</span><select v-model="form.visibility" class="field"><option v-for="([label], value) in visibility" :key="value" :value="value" :disabled="value === 'team' && !session.me?.teamId">{{ label }}</option></select></label>
        </template>
        <label><span class="label">Version</span><input v-model="form.version" class="field font-mono" pattern="\d+\.\d+\.\d+" :disabled="mode === 'edit'" required /></label>
        <label><span class="label">Thay đổi trong version này</span><input v-model="form.changelog" class="field" maxlength="5000" /></label>
      </section>
      <section class="panel space-y-5 p-6">
        <div><h2>Nội dung</h2><p class="mt-1 text-soft">File chỉ được đặt trong references/, scripts/, assets/, tests/, hoặc là LICENSE, NOTICE, CHANGELOG.md. Đừng dán mật khẩu hay khoá API.</p></div>
        <div v-for="(file, index) in files" :key="index">
          <div class="mb-2 flex gap-3">
            <input v-model.trim="file.path" class="field font-mono" :aria-label="`Đường dẫn file ${index + 1}`" :readonly="file.path === 'SKILL.md' && index === files.findIndex((row) => row.path === 'SKILL.md')" required />
            <button v-if="file.path !== 'SKILL.md'" type="button" class="btn-bad" @click="files.splice(index, 1)">Bỏ file</button>
          </div>
          <textarea v-model="file.content" class="field font-mono text-xs leading-relaxed" :rows="file.path === 'SKILL.md' ? 22 : 8" :aria-label="`Nội dung ${file.path}`" spellcheck="false" />
        </div>
        <button type="button" class="btn" @click="files.push({ path: 'references/', content: '' })"><AppIcon name="plus" />Thêm file</button>
      </section>
      <AppError :error="error" />
      <button class="btn-main" :disabled="busy">Lưu bản nháp</button>
    </form>
  </LoadState>
</template>
