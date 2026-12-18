import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  root: "frontend",
  build: {
    target: "es2022",
    rollupOptions: {
      input: Object.fromEntries(
        ["host", "display", "player"].map((role) => [
          role,
          resolve("frontend", role === "host" ? "index.html" : role + ".html"),
        ]),
      ),
    },
  },
});
