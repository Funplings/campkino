import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveConfig } from 'vite';

test('Dev and preview ignore inherited hosted settings, even with production mode on the dev server', async () => {
  const old = { ...process.env };
  try {
    process.env.VITE_SUPABASE_URL = 'https://hosted.example.test';
    process.env.VITE_SUPABASE_KEY = 'hosted-test-key';
    for (const mode of ['development', 'testcopy', 'production']) {
      const dev = await resolveConfig({ mode, logLevel: 'silent' }, 'serve');
      assert.equal(dev.define['import.meta.env.LOCAL_DB'], 'true');
      assert.equal(JSON.parse(dev.define['import.meta.env.VITE_SUPABASE_URL']), 'http://127.0.0.1:54321');
      assert.notEqual(JSON.parse(dev.define['import.meta.env.VITE_SUPABASE_KEY']), 'hosted-test-key');
      assert.equal(dev.env.VITE_SUPABASE_URL, undefined);
      assert.ok(dev.plugins.some(p => p.name === 'local-supabase'));
    }
    const preview = await resolveConfig({ mode: 'testcopy', logLevel: 'silent' }, 'build');
    assert.equal(preview.define['import.meta.env.LOCAL_DB'], 'true');
    const prod = await resolveConfig({ mode: 'production', logLevel: 'silent' }, 'build');
    assert.equal(prod.define['import.meta.env.LOCAL_DB'], 'false');
    assert.equal(prod.env.VITE_SUPABASE_URL, 'https://hosted.example.test');
    assert.ok(!prod.plugins.some(p => p.name === 'local-supabase'));
  } finally {
    for (const key of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_KEY']) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  }
});
