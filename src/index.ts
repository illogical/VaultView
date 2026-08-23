import { createApp } from "./app.js";
import { config } from "./config/config.service.js";

config.load();

const app = createApp();
app.listen(config.port, () => {
  console.log(`VaultView backend listening on http://localhost:${config.port}`);
});
