import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api, ApiError } from './api';

export interface Me { id: string; username: string; fullName: string; roles: string[]; teamId: string | null; mustChangePassword: boolean; permissions: string[]; isSoloAdmin: boolean }

export const useSession = defineStore('session', () => {
  const me = ref<Me | null>(null);
  let isLoaded = false;
  async function load() {
    if (isLoaded) return;
    try { me.value = await api<Me>('GET', '/auth/me'); } catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
    isLoaded = true;
  }
  async function login(username: string, password: string) {
    me.value = await api<Me>('POST', '/auth/login', { username, password });
    isLoaded = true;
  }
  /** Hides what the server would refuse anyway. */
  const can = (permission: string) => !!me.value && !me.value.mustChangePassword && me.value.permissions.includes(permission);
  return { me, load, login, can };
});
