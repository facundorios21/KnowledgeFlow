import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // The port is registered in Keycloak and in the CORS of the backend: never use another one
  server: { port: 5173, strictPort: true },
  test: { environment: 'jsdom', globals: true },
});
