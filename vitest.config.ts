import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Tests must never see real credentials. The project .env holds production
// values (including the service-role key), so it is NOT loaded here:
// - envDir points at a folder with no .env files, so Vite loads none;
// - the variables the app reads are pinned to inert values below;
// - src/test/setup.ts removes server secrets inherited from the shell and
//   blocks every outbound network request.
const TEST_ENV: Record<string, string> = {
  VITE_DATA_MODE: "local",
  VITE_SUPABASE_URL: "",
  VITE_SUPABASE_ANON_KEY: "",
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  SUPABASE_SERVICE_ROLE_KEY: "",
};

export default defineConfig({
  plugins: [react()],
  envDir: path.resolve(__dirname, "./src/test/no-env"),
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    testTimeout: 20000,
    env: TEST_ENV,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
