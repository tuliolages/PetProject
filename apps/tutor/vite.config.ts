import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// App and API share one origin: Vite proxies the Medplum routes, so the phone (via Tailscale)
// uses a single port and Medplum keeps listening on 127.0.0.1 only.
const medplum = process.env.MEDPLUM_URL ?? 'http://127.0.0.1:8103';
const proxy = Object.fromEntries(['/fhir', '/auth', '/oauth2'].map((p) => [p, { target: medplum, changeOrigin: true }]));
// Accept only localhost and Tailscale names (*.ts.net). Listens on 127.0.0.1 only.
const servidor = { host: '127.0.0.1', port: 5180, strictPort: true, proxy, allowedHosts: ['.ts.net'] };

// Build id shown in the UI and used to version the service worker (so every build replaces it).
const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const BUILD_ID = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`; // local time

export default defineConfig({
  plugins: [react()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: servidor,
  preview: servidor,
  build: { sourcemap: false },
});
