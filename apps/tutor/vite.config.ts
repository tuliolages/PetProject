import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// App and API share one origin: Vite proxies the Medplum routes, so the phone (via Tailscale)
// uses a single port and Medplum keeps listening on 127.0.0.1 only.
const medplum = process.env.MEDPLUM_URL ?? 'http://127.0.0.1:8103';
const proxy = Object.fromEntries(['/fhir', '/auth', '/oauth2'].map((p) => [p, { target: medplum, changeOrigin: true }]));
// Accept only localhost and Tailscale names (*.ts.net). Listens on 127.0.0.1 only.
const servidor = { host: '127.0.0.1', port: 5180, strictPort: true, proxy, allowedHosts: ['.ts.net'] };

// Shown in the UI: semantic version from package.json + git commit ("-dev" if there are uncommitted
// changes). The service worker gets a unique id per build so phones always pick up a new build.
const git = (args: string) => { try { return execSync(`git ${args}`, { cwd: import.meta.dirname }).toString().trim(); } catch { return ''; } };
const APP_VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
const GIT_SHA = (git('rev-parse --short HEAD') || 'nogit') + (git('status --porcelain -- .') ? '-dev' : '');
const BUILD_ID = `${GIT_SHA}.${Date.now().toString(36)}`;

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION), __GIT_SHA__: JSON.stringify(GIT_SHA), __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: servidor,
  preview: servidor,
  build: { sourcemap: false },
});
