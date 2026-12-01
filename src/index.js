import { createApp } from "./app.js";

const port = Number(process.env.PORT || 3000);
const app = createApp();
const server = app.listen(port, () => {
  console.log(`Catraca em http://localhost:${port}`);
});

function shutdown() {
  clearInterval(app.locals.timer);
  server.close(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
