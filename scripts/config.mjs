import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
export const base = (process.env.REPO_INSIGHT_BASE ?? `http://127.0.0.1:${process.env.PORT || 8787}`).replace(/\/$/, '');
