/** Installs the package from a repository address. Needs the package from `npm run package`. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createManifest } from '../../release/create-manifest.mjs';
import { JellyfinServer } from './jellyfin-server.ts';

const artifacts = path.resolve(import.meta.dirname, '../../artifacts');

let downloads: Server;
let downloadUrl: string;

before(async () => {
  downloads = createServer(async (request, response) => {
    const name = path.basename(request.url!);
    if (name === 'manifest.json') response.end(JSON.stringify(await createManifest(downloadUrl)));
    else response.end(await readFile(path.join(artifacts, name)));
  });
  await new Promise<void>((resolve) => { downloads.listen(0, '127.0.0.1', resolve); });
  downloadUrl = `http://127.0.0.1:${(downloads.address() as AddressInfo).port}`;
});

after(() => downloads.close());

test('installs from a repository address', async () => {
  const server = await JellyfinServer.start({ port: 8207, withPlugin: false });
  try {
    await server.setUp();
    await server.installFromRepository(`${downloadUrl}/manifest.json`);
    await server.restart();

    const [manifest] = await createManifest(downloadUrl);
    const plugin = (await server.plugins()).find(({ Name }) => Name === 'Anime4K');
    assert.equal(plugin?.Status, 'Active');
    assert.equal(plugin.Version, manifest!.versions[0]!.version);
    assert.match(await (await fetch(`${server.url}/web/`)).text(), /Anime4K\/client\/main\.js/);
  } finally {
    await server.stop();
  }
});
