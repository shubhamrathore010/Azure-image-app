import { existsSync } from "node:fs";
import { app } from './app.js';

if (existsSync(".env")) process.loadEnvFile();
const port = Number(process.env.PORT || 3000);
app.listen(port, '127.0.0.1', () => {
  console.log('API listening on http://127.0.0.1:' + port);
});
