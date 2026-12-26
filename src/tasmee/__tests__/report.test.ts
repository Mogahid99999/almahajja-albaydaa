/** The testers' reports: nothing leaves the phone unless the build was made for testers. */
const mockSend = jest.fn(async (_row: unknown) => {});
const mockFiles = new Map<string, string>();
jest.mock('@/api/tasmeeReports', () => ({ sendTasmeeReport: (r: unknown) => mockSend(r) }));
jest.mock('../../../modules/quranlab-tasmee', () => ({ quranLabTasmee: { lastExits: () => [{ reason: 5, status: 11, importance: 100, at: 1000, pssKb: 1, rssKb: 2, text: 'crash' }, { reason: 10, status: 0, importance: 100, at: 900, pssKb: 1, rssKb: 2, text: null }] } }));
jest.mock('expo-device', () => ({ brand: 'x', modelName: 'y', osVersion: '9', supportedCpuArchitectures: ['armeabi-v7a'], totalMemory: 2 * 1073741824 }));
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(_d: unknown, name: string) { this.name = name; }
    get exists() { return mockFiles.has(this.name); }
    create() { mockFiles.set(this.name, ''); }
    write(t: string) { mockFiles.set(this.name, t); }
    delete() { mockFiles.delete(this.name); }
    async text() { return mockFiles.get(this.name) ?? ''; }
    textSync() { return mockFiles.get(this.name) ?? ''; }
  }
  class Directory {
    get exists() { return true; }
    create() {}
    list() { return [...mockFiles.keys()].map((n) => new File(null, n)); }
  }
  return { File, Directory, Paths: { document: 'doc' } };
});

const load = (on: boolean) => {
  jest.resetModules();
  if (on) process.env.EXPO_PUBLIC_TASMEE_REPORT = '1';
  else delete process.env.EXPO_PUBLIC_TASMEE_REPORT;
  return require('../report') as typeof import('../report');
};
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

beforeEach(() => { mockSend.mockClear(); mockSend.mockImplementation(async () => {}); mockFiles.clear(); });
afterAll(() => { delete process.env.EXPO_PUBLIC_TASMEE_REPORT; });

test('a store build writes nothing and sends nothing', async () => {
  const r = load(false);
  r.beginReports();
  r.report(1, { a: 1 });
  await r.flush();
  expect(mockFiles.size).toBe(0);
  expect(mockSend).not.toHaveBeenCalled();
});

test('the testers’ build sends a take with the phone it ran on, and keeps nothing after', async () => {
  const r = load(true);
  r.report(1, { a: 1, b: 7 }, 5000);
  await settle();
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(mockSend.mock.calls[0][0]).toMatchObject({ kind: 1, happened: new Date(5000).toISOString(), body: { a: 1, b: 7 }, device: { model: 'y', ramMb: 2048 } });
  expect(mockFiles.size).toBe(0);
});

test('without a connection the report waits on the phone and goes the next time', async () => {
  const r = load(true);
  mockSend.mockRejectedValueOnce(new Error('offline'));
  r.report(2, { why: 'engine' }, 6000);
  await settle();
  expect(mockFiles.size).toBe(1);
  await r.flush();
  expect(mockSend).toHaveBeenCalledTimes(2);
  expect(mockFiles.size).toBe(0);
});

test('how the system ended the app is told once, and a close by the user is not', async () => {
  const r = load(true);
  r.beginReports();
  await settle();
  const kinds = mockSend.mock.calls.map((c) => (c[0] as { kind: number; body: { reason: number } }));
  expect(kinds).toHaveLength(1);
  expect(kinds[0]).toMatchObject({ kind: 4, body: { reason: 5 } });
  expect(mockFiles.get('exits.txt')).toBe('1000');
  mockSend.mockClear();
  load(true).beginReports();
  await settle();
  expect(mockSend).not.toHaveBeenCalled();
});
