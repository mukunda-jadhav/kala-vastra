import 'dotenv/config';
import { spawnSync } from 'node:child_process';

// Schema migrations need a session connection; application queries keep pooling.
const url = new URL(process.env.DATABASE_URL);
if (url.hostname.endsWith('.neon.tech')) url.hostname = url.hostname.replace('-pooler.', '.');
const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
  env: { ...process.env, DATABASE_URL: url.href }, stdio: 'inherit'
});
process.exitCode = result.status ?? 1;
