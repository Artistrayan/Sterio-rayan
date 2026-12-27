import {createHash} from 'node:crypto';
import {readdir, readFile, stat, writeFile, mkdir} from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const manifestName = 'capawesome-live-update-manifest.json';
const latestPath = path.join(dist, 'live-update', 'latest.json');
const excluded = new Set([manifestName, 'live-update/latest.json']);

async function walk(directory, prefix = '') {
  const entries = await readdir(directory, {withFileTypes: true});
  const files = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await walk(absolute, relative));
    else if (entry.isFile() && !excluded.has(relative) && !relative.endsWith('.map')) files.push(relative);
  }
  return files;
}

const indexPath = path.join(dist, 'index.html');
await stat(indexPath).catch(() => {
  throw new Error('Production dist/index.html is missing; refusing to publish an empty OTA bundle.');
});

const files = (await walk(dist)).sort((a, b) => a.localeCompare(b, 'en'));
const manifest = [];
for (const href of files) {
  const bytes = await readFile(path.join(dist, href));
  manifest.push({
    href,
    checksum: createHash('sha256').update(bytes).digest('hex'),
    sizeInBytes: bytes.byteLength,
  });
}
if (!manifest.some(item => item.href === 'index.html')) {
  throw new Error('The OTA manifest must contain index.html.');
}

await writeFile(path.join(dist, manifestName), JSON.stringify(manifest));
await mkdir(path.dirname(latestPath), {recursive: true});
await writeFile(latestPath, JSON.stringify({
  minNativeVersionCode: 144,
  channel: 'production',
  generatedAt: new Date().toISOString(),
}));
console.log(`Generated signed-OTA manifest for ${manifest.length} files.`);
