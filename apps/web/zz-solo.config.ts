import base from './playwright.config';
const [api, web] = base.webServer as any[];
export default { ...base, testDir: './e2e', testMatch: 'zz-solo.spec.ts', webServer: [{ ...api, command: 'node test/zz-solo.tmp.ts' }, web] };
