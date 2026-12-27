import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 상위 폴더의 lockfile을 루트로 오인하지 않도록 고정한다.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
