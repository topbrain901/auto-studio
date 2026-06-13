import { createApp } from "./app.js";
import { env } from "./config.js";

const app = createApp();

const server = app.listen(env.API_PORT, env.API_HOST, () => {
  console.log(`Rorex API listening on http://${env.API_HOST}:${env.API_PORT}`);
});

server.on("error", (error) => {
  console.error("Rorex API failed to start:", error);
  process.exitCode = 1;
});
