import { onScopeDispose, ref, shallowRef, watch, type WatchSource } from 'vue';
import { ApiError } from './api';

const asError = (error: unknown) => (error instanceof ApiError ? error : new ApiError(0, 'UNKNOWN', 'Có lỗi xảy ra. Vui lòng thử lại.', []));

/** Loads now and whenever a dependency changes. A slow old answer never replaces a newer one. */
export function useLoad<T>(run: () => Promise<T>, dependencies: WatchSource[] = []) {
  const data = shallowRef<T | null>(null);
  const error = shallowRef<ApiError | null>(null);
  const loading = ref(true);
  let latest = 0;
  async function reload() {
    const current = ++latest;
    loading.value = true;
    try {
      const result = await run();
      if (current === latest) { data.value = result; error.value = null; }
    } catch (caught) {
      if (current === latest) error.value = asError(caught);
    } finally {
      if (current === latest) loading.value = false;
    }
  }
  if (dependencies.length) watch(dependencies, reload);
  void reload();
  return { data, error, loading, reload };
}

/** One action at a time, with its error next to the form. */
export function useAction() {
  const busy = ref(false);
  const error = shallowRef<ApiError | null>(null);
  async function act(run: () => Promise<unknown>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    error.value = null;
    try { await run(); return true; } catch (caught) { error.value = asError(caught); return false; } finally { busy.value = false; }
  }
  return { busy, error, act };
}

/** Follows a text field after the person stops typing. */
export function useDebounced(source: () => string, delay = 300) {
  const value = ref(source());
  let timer = 0;
  watch(source, (next) => { clearTimeout(timer); timer = window.setTimeout(() => { value.value = next; }, delay); });
  onScopeDispose(() => clearTimeout(timer));
  return value;
}
