import { defineConfig } from "@neon/config/v1";

// Object Storage (buckets) is not available in this project's region, so
// avatars are stored as small resized images directly in Postgres.
export default defineConfig({
  auth: true,
  branch: (branch) => {
    if (branch.isDefault) return {};
    if (!branch.exists) return { ttl: "7d" };
    return {};
  },
});
