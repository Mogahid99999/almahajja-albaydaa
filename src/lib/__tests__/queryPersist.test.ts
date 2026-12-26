/**
 * The app opened without internet (students' complaint, 2026-12-26: a section whose lectures were
 * downloaded was empty after some hours). The whole way: seen online, a refresh that fails, the
 * app closed, opened again with no internet, and again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';

import { KEPT_SHAPE, persister, shouldDehydrateQuery } from '../queryPersist';

const PAGE = { section: { id: 'a', title: 'كتاب التوحيد' }, lectures: [{ id: '1' }, { id: '2' }] };
const KEY = ['section', 'a'];
const NO_NET = new TypeError('Network request failed');
const phone = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30 * 60_000, gcTime: Infinity, networkMode: 'offlineFirst', retry: 1, retryDelay: 1 } } });
const refresh = (qc: QueryClient, e: unknown) =>
  qc.fetchQuery({ queryKey: KEY, staleTime: 0, queryFn: async () => { throw e; } }).catch(() => {});
/** Closes the app and opens it again. */
async function reopen(qc: QueryClient): Promise<QueryClient> {
  await persister.persistClient({ buster: '', timestamp: 0, clientState: { queries: [], mutations: [] } });
  await persistQueryClientSave({ queryClient: qc, persister, buster: KEPT_SHAPE, dehydrateOptions: { shouldDehydrateQuery } });
  await new Promise((r) => setTimeout(r, 1100)); // the persister writes at most once a second
  const next = phone();
  await persistQueryClientRestore({ queryClient: next, persister, buster: KEPT_SHAPE });
  return next;
}

beforeEach(async () => { await AsyncStorage.clear(); onlineManager.setOnline(true); });

it('a section seen once stays, however many times refreshing it fails and the app is reopened', async () => {
  let qc = phone();
  await qc.fetchQuery({ queryKey: KEY, queryFn: async () => PAGE });
  for (let day = 0; day < 3; day++) {
    await refresh(qc, NO_NET); // connected, but no internet comes
    expect(qc.getQueryState(KEY)?.status).toBe('error');
    qc = await reopen(qc);
    expect(qc.getQueryData(KEY)).toEqual(PAGE);
    expect(qc.getQueryState(KEY)).toMatchObject({ status: 'success', error: null });
  }
}, 15_000);

it('a section the server says is gone is not kept', async () => {
  const qc = phone();
  await qc.fetchQuery({ queryKey: KEY, queryFn: async () => PAGE });
  await refresh(qc, new Error('section not found'));
  expect((await reopen(qc)).getQueryData(KEY)).toBeUndefined();
}, 10_000);

it('keeps no page that never came, nothing of the dashboard, and no typed search', async () => {
  const qc = phone();
  await refresh(qc, NO_NET);
  qc.setQueryData(['section', 'admin', 'x'], 1);
  qc.setQueryData(['buddy', 'search', 'م'], 1);
  qc.setQueryData(['quizzes', 'attempt'], 1);
  qc.setQueryData(['live', 'x'], 1);
  expect(qc.getQueryCache().getAll().filter(shouldDehydrateQuery)).toHaveLength(0);
});
