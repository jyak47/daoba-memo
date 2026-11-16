// Compatibility entry point for the new mascot icon source.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const result = spawnSync('python', [fileURLToPath(new URL('./generate-icon.py', import.meta.url))], { stdio: 'inherit' });
process.exit(result.status ?? 1);
