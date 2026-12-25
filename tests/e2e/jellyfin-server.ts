import { type ChildProcess, spawn } from 'node:child_process';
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
  /** The episode number. Jellyfin adds it some time after the item. */
  readonly IndexNumber?: number;
}

interface Plugin {
  readonly Name: string;
  readonly Status: string;
  readonly Version: string;
}

interface User {
  readonly Id: string;
  readonly Configuration: object;
}

/** A disposable Jellyfin server. It accepts connections only from this computer and starts with empty data. */
export class JellyfinServer {
  readonly url: string;
  readonly #dataDir: string;
  #process!: ChildProcess;
  #token = '';
  #userId = '';

  private constructor(url: string, dataDir: string) {
    this.url = url;
    this.#dataDir = dataDir;
  }

  async #launch(): Promise<void> {
    const dataDir = this.#dataDir;
    this.#process = spawn(path.join(jellyfinDir, 'jellyfin'), [
      '--datadir', path.join(dataDir, 'data'),
      '--configdir', path.join(dataDir, 'config'),
      '--cachedir', path.join(dataDir, 'cache'),
      '--logdir', path.join(dataDir, 'log'),
      '--webdir', path.join(jellyfinDir, 'jellyfin-web'),
      '--ffmpeg', path.join(jellyfinDir, 'ffmpeg'),
    ], { stdio: 'ignore' });
    try {
      await this.#waitUntilReady();
    } catch (error) {
      await this.stop();
      throw error;
    }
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
    await server.#launch();
    return server;
  }

  /** Starts the server again with the same data. */
  async restart(): Promise<void> {
    await this.stop();
    await this.#launch();
  }

  async stop(): Promise<void> {
    const hasExited = this.#process.exitCode !== null || this.#process.signalCode !== null;
    if (hasExited) return;
    const exited = once(this.#process, 'exit');
    this.#process.kill();
    await exited;
  }

  /** Completes the setup wizard and signs in. */
  async setUp(): Promise<void> {
    await this.#api('POST', '/Startup/Configuration', { UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
    await this.#api('GET', '/Startup/User');
    await this.#api('POST', '/Startup/User', { Name: testUser.name, Password: testUser.password });
    await this.#api('POST', '/Startup/Complete');

    const { AccessToken, User } = await this.#api<{ AccessToken: string; User: User }>(
      'POST', '/Users/AuthenticateByName', { Username: testUser.name, Pw: testUser.password },
    );
    this.#token = AccessToken;
    this.#userId = User.Id;
    await this.#api('POST', `/Users/Configuration?userId=${User.Id}`, { ...User.Configuration, SubtitleMode: 'Always' });
  }

  async plugins(): Promise<Plugin[]> {
    return this.#api('GET', '/Plugins');
  }

  /** Installs the plugin from a repository, as an administrator does in the dashboard. A restart is necessary after it. */
  async installFromRepository(url: string): Promise<void> {
    await this.#api('POST', '/Repositories', [{ Name: 'Test', Url: url, Enabled: true }]);
    await this.#api('POST', '/Packages/Installed/Anime4K');
    await waitFor('the installation', 20_000, async () => {
      const plugins = await this.plugins();
      return plugins.some(({ Name, Status }) => Name === 'Anime4K' && Status === 'Restart') ? true : undefined;
    });
  }

  /** Completes the setup and adds the test episodes. */
  async addTestLibrary(): Promise<Item[]> {
    await this.setUp();

    await this.#api('POST', '/Library/VirtualFolders?name=Shows&collectionType=tvshows&refreshLibrary=false', {
      LibraryOptions: { PathInfos: [{ Path: path.join(local, 'media/Shows') }] },
    });
    return this.#scanTestEpisodes();
  }

  /** A scan sometimes starts before Jellyfin has saved the new folder and finds nothing, so repeat it. */
  async #scanTestEpisodes(attempts = 3): Promise<Item[]> {
    await this.#api('POST', '/Library/Refresh');
    const episodes = waitFor('the test episodes', 12_000, async () => {
      const { Items } = await this.#api<{ Items: Item[] }>(
        'GET', `/Items?userId=${this.#userId}&recursive=true&includeItemTypes=Episode&sortBy=IndexNumber`,
      );
      const isComplete = Items.length === 3 && Items.every(({ IndexNumber }, index) => IndexNumber === index + 1);
      return isComplete ? Items : undefined;
    });
    return attempts > 1 ? episodes.catch(() => this.#scanTestEpisodes(attempts - 1)) : episodes;
  }

  /** Returns the localStorage values of a browser that is signed in at `address`. */
  async signedInStorage(address: string): Promise<Record<string, string>> {
    const { Id } = await this.#api<{ Id: string }>('GET', '/System/Info/Public');
    const server = { Id, ManualAddress: address, LastConnectionMode: 2, AccessToken: this.#token, UserId: this.#userId };
    return { enableAutoLogin: 'true', jellyfin_credentials: JSON.stringify({ Servers: [server] }) };
  }

  async #waitUntilReady(): Promise<void> {
    await waitFor('the server', 40_000, async () => {
      if (this.#process.exitCode !== null) throw new Error(`Jellyfin stopped with code ${this.#process.exitCode}`);
      // During startup, some addresses already answer, such as /System/Info/Public. This one needs the complete server.
      const response = await fetch(`${this.url}/Branding/Configuration`).catch(() => undefined);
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

async function waitFor<T>(name: string, timeoutMs: number, read: () => Promise<T | undefined>): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await read();
    if (value !== undefined) return value;
    await delay(300);
  }
  throw new Error(`Timeout while waiting for ${name}`);
}
