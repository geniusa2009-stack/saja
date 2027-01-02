import { api } from '@/api/client';
import { refreshMe } from '@/api/sync';
import { useConnection } from '@/store/connection';
import { useProfile } from '@/store/profile';

/** Turns learning on or off, here and on the server. The server refuses it for children. */
export async function setRemember(on: boolean): Promise<boolean> {
  const c = useConnection.getState();
  if (c.status === 'online' && c.me) {
    try {
      await api.put('/profile/memory', { ...useProfile.getState().memory, suggestions: on });
      await refreshMe();
    } catch {
      return false;
    }
  }
  useProfile.getState().setMemory('suggestions', on);
  return true;
}
