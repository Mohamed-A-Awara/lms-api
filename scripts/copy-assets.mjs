// tsc only emits JavaScript, so the files the certificate PDF reads at runtime
// (the embedded fonts) are copied next to the compiled output after a build.
// Without this, `npm run build && npm start` would look for dist/assets and find
// nothing.
import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await cp('src/assets', 'dist/assets', { recursive: true });
console.log('copied src/assets to dist/assets');
