import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// 배포된 주소를 검증할 때 쓴다. 있으면 로컬 서버를 띄우지 않는다.
const liveUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  use: { baseURL: liveUrl ?? `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // 개발 서버가 아니라 배포와 같은 프로덕션 빌드를 검증한다.
  webServer: liveUrl ? undefined : {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 180_000,
    reuseExistingServer: false,
    // .env.local에 키가 있어도 E2E는 실제 OpenDART를 부르지 않는다.
    env: { OPENDART_API_KEY: "" },
  },
});
