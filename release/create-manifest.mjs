/**
 * Creates the repository file from which Jellyfin installs the plugin.
 *
 *   node release/create-manifest.mjs <address of the folder that contains the package>
 *
 * Needs the package from `npm run package`. Writes artifacts/manifest.json.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => readFile(path.join(root, file), 'utf8');

/** Returns the text below the heading of a version in CHANGELOG.md. */
function changesOf(version, changelog) {
  const section = changelog.split(/^## /m).find((text) => text.startsWith(`${version}\n`));
  if (!section) throw new Error(`CHANGELOG.md has no section for version ${version}`);
  return section.slice(version.length).trim();
}

/** Returns the property `name` of the plugin project. */
function projectProperty(name, project) {
  return new RegExp(`<${name}>(.+)</${name}>`).exec(project)[1];
}

export async function createManifest(downloadUrl) {
  const [plugin, project, changelog] = await Promise.all([
    read('release/plugin.json'),
    read('src/Jellyfin.Plugin.Anime4K/Jellyfin.Plugin.Anime4K.csproj'),
    read('CHANGELOG.md'),
  ]);
  const version = projectProperty('Version', project);
  const packageName = `anime4k-jellyfin_${version}.zip`;
  const content = await readFile(path.join(root, 'artifacts', packageName));

  return [{
    ...JSON.parse(plugin),
    versions: [{
      version: `${version}.0`,
      changelog: changesOf(version, changelog),
      targetAbi: `${projectProperty('JellyfinVersion', project)}.0`,
      sourceUrl: `${downloadUrl}/${packageName}`,
      // Jellyfin compares this value after the download. It accepts only MD5.
      checksum: createHash('md5').update(content).digest('hex'),
      timestamp: new Date().toISOString(),
    }],
  }];
}

if (import.meta.main) {
  const downloadUrl = process.argv[2];
  if (!downloadUrl) throw new Error('Give the address of the folder that contains the package');
  const manifest = await createManifest(downloadUrl);
  await writeFile(path.join(root, 'artifacts/manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
