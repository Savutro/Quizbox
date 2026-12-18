import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  root: "frontend",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    cors: false,
    proxy: {
      "^/(api|quiz-content|quiz-logos)/": { target: "http://127.0.0.1:8000", ws: true, changeOrigin: false },
    },
  },
  plugins: [
    {
      name: "quizbox-pages",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/player" || req.url === "/display") req.url += ".html";
          next();
        });
      },
    },
  ],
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
