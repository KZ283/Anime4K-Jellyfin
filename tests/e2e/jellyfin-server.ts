import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.resolve(import.meta.dirname, '../..');
const local = path.join(root, '.local');
const pluginBuild = path.join(root, 'src/Jellyfin.Plugin.Anime4K/bin/Release/net10.0');
const testUser = { name: 'tester', password: 'local-test-only' };

export const jellyfinDir = process.env.JELLYFIN_DIR ?? 'C:/Program Files/Jellyfin/Server';

export interface ServerOptions {
  readonly port: number;
  readonly withPlugin: boolean;
  readonly baseUrl?: string;
}

export interface Item {
  readonly Id: string;
}

interface User {
  readonly Id: string;
  readonly Configuration: object;
}

/** A disposable Jellyfin server. It accepts connections only from this computer and starts with empty data. */
export class JellyfinServer {
  readonly url: string;
  readonly #process;
  #token = '';
  #userId = '';

  private constructor(url: string, dataDir: string) {
    this.url = url;
    this.#process = spawn(path.join(jellyfinDir, 'jellyfin'), [
      '--datadir', path.join(dataDir, 'data'),
      '--configdir', path.join(dataDir, 'config'),
      '--cachedir', path.join(dataDir, 'cache'),
      '--logdir', path.join(dataDir, 'log'),
      '--webdir', path.join(jellyfinDir, 'jellyfin-web'),
      '--ffmpeg', path.join(jellyfinDir, 'ffmpeg'),
    ], { stdio: 'ignore' });
  }

  static async start({ port, withPlugin, baseUrl = '' }: ServerOptions): Promise<JellyfinServer> {
    const dataDir = path.join(local, `e2e-${port}`);
    await rm(dataDir, { recursive: true, force: true });
    await mkdir(path.join(dataDir, 'config'), { recursive: true });
    await writeFile(path.join(dataDir, 'config/network.xml'), `<?xml version="1.0" encoding="utf-8"?>
<NetworkConfiguration>
  <BaseUrl>${baseUrl}</BaseUrl>
  <InternalHttpPort>${port}</InternalHttpPort>
  <AutoDiscovery>false</AutoDiscovery>
  <EnableRemoteAccess>false</EnableRemoteAccess>
  <LocalNetworkAddresses><string>127.0.0.1</string></LocalNetworkAddresses>
</NetworkConfiguration>
`);
    if (withPlugin) await cp(pluginBuild, path.join(dataDir, 'data/plugins/Anime4K'), { recursive: true });

    const server = new JellyfinServer(`http://127.0.0.1:${port}${baseUrl}`, dataDir);
    try {
      await server.#waitUntilReady();
      return server;
    } catch (error) {
      await server.stop();
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (this.#process.exitCode !== null) return;
    const exited = once(this.#process, 'exit');
    this.#process.kill();
    await exited;
  }

  /** Completes the setup wizard, signs in and adds the test episodes. */
  async addTestLibrary(): Promise<Item[]> {
    await this.#api('POST', '/Startup/Configuration', { UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
    await this.#api('GET', '/Startup/User');
    await this.#api('POST', '/Startup/User', { Name: testUser.name, Password: testUser.password });
    await this.#api('POST', '/Startup/Complete');

    const { AccessToken, User } = await this.#api<{ AccessToken: string; User: User }>(
      'POST', '/Users/AuthenticateByName', { Username: testUser.name, Pw: testUser.password },
    );
    this.#token = AccessToken;
    this.#userId = User.Id;

    await this.#api('POST', '/Library/VirtualFolders?name=Shows&collectionType=tvshows&refreshLibrary=true', {
      LibraryOptions: { PathInfos: [{ Path: path.join(local, 'media/Shows') }] },
    });
    return waitFor('the test episodes', async () => {
      const { Items } = await this.#api<{ Items: Item[] }>(
        'GET', `/Items?userId=${User.Id}&recursive=true&includeItemTypes=Episode&sortBy=IndexNumber`,
      );
      return Items.length === 3 ? Items : undefined;
    });
  }

  /** Returns the localStorage values of a browser that is signed in. */
  async signedInStorage(): Promise<Record<string, string>> {
    const { Id } = await this.#api<{ Id: string }>('GET', '/System/Info/Public');
    const server = { Id, ManualAddress: this.url, LastConnectionMode: 2, AccessToken: this.#token, UserId: this.#userId };
    return { enableAutoLogin: 'true', jellyfin_credentials: JSON.stringify({ Servers: [server] }) };
  }

  async #waitUntilReady(): Promise<void> {
    await waitFor('the server', async () => {
      if (this.#process.exitCode !== null) throw new Error(`Jellyfin stopped with code ${this.#process.exitCode}`);
      // During startup, a temporary server already answers other addresses, such as /System/Info/Public.
      const response = await fetch(`${this.url}/Startup/Configuration`).catch(() => undefined);
      return response?.ok ? true : undefined;
    });
  }

  async #api<T = void>(method: string, url: string, body?: object): Promise<T> {
    const token = this.#token && `, Token="${this.#token}"`;
    const response = await fetch(this.url + url, {
      method,
      headers: {
        Authorization: `MediaBrowser Client="Tests", Device="Tests", DeviceId="e2e", Version="1"${token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${url}: ${response.status}`);
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
}

async function waitFor<T>(name: string, read: () => Promise<T | undefined>): Promise<T> {
  const end = Date.now() + 40_000;
  while (Date.now() < end) {
    const value = await read();
    if (value !== undefined) return value;
    await delay(300);
  }
  throw new Error(`Timeout while waiting for ${name}`);
}
