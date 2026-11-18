import { createApp } from "./app.mjs";
const app = createApp();
const port = Number(process.env.API_PORT || 4173);
app.server.listen(port, "127.0.0.1", () =>
  console.log(`Avictria local DEMO API listening at http://127.0.0.1:${port}`),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
