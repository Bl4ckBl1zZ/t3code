import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { compareSemverVersions } from "./semver.ts";

/** The repository that publishes the `t3` CLI: its npm package and release archives. */
const UPSTREAM_RELEASE_REPOSITORY = "pingdotgg/t3code";

/**
 * Where a build's own releases are published, baked in at build time from
 * `T3CODE_RELEASE_REPOSITORY` and `T3CODE_RELEASE_TAG_PREFIX`. Unset, a build
 * follows upstream's `v<version>` releases.
 */
export interface ReleaseSource {
  /** GitHub `owner/name`. */
  readonly repository: string;
  /** Prefix before the version in release tags, such as `v` in `v1.2.3`. */
  readonly tagPrefix: string;
}

export const UPSTREAM_RELEASE_SOURCE: ReleaseSource = {
  repository: UPSTREAM_RELEASE_REPOSITORY,
  tagPrefix: "v",
};

/** Reads build-time release settings; anything unset or malformed falls back to upstream. */
export function resolveReleaseSource(input: {
  readonly repository?: unknown;
  readonly tagPrefix?: unknown;
}): ReleaseSource {
  const repository = typeof input.repository === "string" ? input.repository.trim() : "";
  const tagPrefix = typeof input.tagPrefix === "string" ? input.tagPrefix.trim() : "";
  return {
    repository: /^[\w.-]+\/[\w.-]+$/.test(repository) ? repository : UPSTREAM_RELEASE_REPOSITORY,
    tagPrefix: /^[\w.-]+$/.test(tagPrefix) ? tagPrefix : UPSTREAM_RELEASE_SOURCE.tagPrefix,
  };
}

/**
 * Only upstream publishes the `t3` CLI, so `t3 update`, npm commands, and
 * release-archive downloads all install upstream's build. A build released
 * from another repository (a fork shipping desktop apps only) must not offer
 * them; its desktop apps update from their own feed.
 */
export function releaseSourcePublishesCli(source: ReleaseSource): boolean {
  return source.repository === UPSTREAM_RELEASE_REPOSITORY;
}

export function cliReleasesPageUrl(source: ReleaseSource = UPSTREAM_RELEASE_SOURCE): string {
  return `https://github.com/${source.repository}/releases`;
}

/** Why this build cannot update the `t3` CLI, or null when it can. */
export function cliSelfUpdateUnavailableReason(source: ReleaseSource): string | null {
  return releaseSourcePublishesCli(source)
    ? null
    : `Self-update isn't available in this build of T3 Code. Download the latest release from ${cliReleasesPageUrl(source)}.`;
}

export const CLI_RELEASE_CHECKSUMS_FILE = "SHA256SUMS";
export const CLI_RELEASE_BASE_URL_ENV = "T3CODE_RELEASE_BASE_URL";

// Keep archive keys aligned with the Linux matrix, Windows ARM64 build, and cli_archive rows in release.yml,
// and with the SSH runner's host check in packages/ssh/src/tunnel.ts.
// Node single-executables do not support darwin-x64 and segfault at startup.
const CLI_ARCHIVE_PLATFORM_KEYS = [
  "darwin-arm64",
  "linux-arm64",
  "linux-x64",
  "win32-arm64",
  "win32-x64",
] as const;
export type CliArchivePlatformKey = (typeof CLI_ARCHIVE_PLATFORM_KEYS)[number];

export function cliArchivePlatformKey(
  platform: NodeJS.Platform,
  arch: string,
): CliArchivePlatformKey | undefined {
  const key = `${platform}-${arch}`;
  return CLI_ARCHIVE_PLATFORM_KEYS.find((candidate) => candidate === key);
}

/** Use System32 bsdtar on Windows; Git-for-Windows GNU tar cannot open zip archives. */
export function cliArchiveTarCommand(
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>,
): string {
  if (platform !== "win32") return "tar";
  const systemRoot = env["SystemRoot"] ?? env["windir"] ?? "C:\\Windows";
  return `${systemRoot}\\System32\\tar.exe`;
}

export function cliArchiveFileName(version: string, platformKey: CliArchivePlatformKey): string {
  return `t3-${version}-${platformKey}.${platformKey.startsWith("win32") ? "zip" : "tar.gz"}`;
}

const CLI_RELEASE_DEFAULT_BASE_URL = `https://github.com/${UPSTREAM_RELEASE_REPOSITORY}/releases/download`;

export function cliReleaseDownloadBaseUrl(
  version: string,
  baseUrl: string | undefined = CLI_RELEASE_DEFAULT_BASE_URL,
): string {
  return `${(baseUrl?.trim() || CLI_RELEASE_DEFAULT_BASE_URL).replace(/\/+$/, "")}/v${version}`;
}

/** `segments` added to `baseUrl`'s path, keeping its query, such as a signed mirror URL's token. */
export function releaseAssetUrl(baseUrl: string, ...segments: ReadonlyArray<string>): string {
  const url = new URL(baseUrl);
  url.pathname = [url.pathname.replace(/\/+$/, ""), ...segments.map(encodeURIComponent)].join("/");
  return url.toString();
}

/** A file of release `version`, from `baseUrl` laid out as GitHub's release downloads. */
export function cliReleaseAssetUrl(
  version: string,
  fileName: string,
  baseUrl: string | undefined = CLI_RELEASE_DEFAULT_BASE_URL,
): string {
  return releaseAssetUrl(baseUrl?.trim() || CLI_RELEASE_DEFAULT_BASE_URL, `v${version}`, fileName);
}

export function parseChecksums(text: string): ReadonlyMap<string, string> {
  const checksums = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(\S.*)$/.exec(line.trim());
    if (match?.[1] !== undefined && match[2] !== undefined) {
      checksums.set(match[2], match[1].toLowerCase());
    }
  }
  return checksums;
}

export type CliReleaseChannel = "stable" | "nightly" | "preview";
export const CLI_RELEASE_CHANNELS: ReadonlyArray<CliReleaseChannel> = [
  "stable",
  "nightly",
  "preview",
];

export function cliReleaseChannelOf(version: string): CliReleaseChannel {
  const channel = /^[^-+]+-(nightly|preview)\.\d{8}\.\d+$/.exec(version)?.[1];
  return channel === "nightly" || channel === "preview" ? channel : "stable";
}

/** A version for a short line: "0.1.19 nightly" rather than its date and build number. */
export function shortReleaseVersion(version: string): string {
  const channel = cliReleaseChannelOf(version);
  return channel === "stable" ? version : `${version.slice(0, version.indexOf("-"))} ${channel}`;
}

/** Whether updating between these versions crosses Stable and Nightly. Preview builds cross nothing.
 * Hosts refuse a crossing outside a track switch, which checks the database first. */
export function crossesReleaseTrack(fromVersion: string, toVersion: string): boolean {
  const from = cliReleaseChannelOf(fromVersion);
  const to = cliReleaseChannelOf(toVersion);
  return from !== to && from !== "preview" && to !== "preview";
}

/** The desktop update track a build belongs to. Preview builds have no feed and read as Stable. */
export function desktopUpdateChannelOf(version: string): "latest" | "nightly" {
  return cliReleaseChannelOf(version) === "nightly" ? "nightly" : "latest";
}

export function desktopDownloadPage(channel: "latest" | "nightly"): string {
  return channel === "nightly"
    ? "https://t3.codes/download?channel=nightly"
    : "https://t3.codes/download";
}

/**
 * The update feed file a desktop app on this platform reads, which an update mirror publishes at
 * its root beside the release's CLI archives.
 */
export function updateFeedFileName(
  channel: "latest" | "nightly",
  platform: NodeJS.Platform,
  arch: string,
): string {
  if (platform === "darwin") return `${channel}-mac.yml`;
  if (platform === "linux")
    return arch === "arm64" ? `${channel}-linux-arm64.yml` : `${channel}-linux.yml`;
  return `${channel}.yml`;
}

/** Whether a track switch may install `found` after its database check cleared `checked`: any build
 * on the switch's track at least as new, since later releases only add migrations. */
export function acceptsTrackSwitchRelease(
  found: string,
  channel: "latest" | "nightly",
  checked: string,
): boolean {
  return (
    cliReleaseChannelOf(found) === (channel === "nightly" ? "nightly" : "stable") &&
    compareSemverVersions(found, checked) >= 0
  );
}

/** Page until the channel matches; nightlies can push preview/stable releases past the first page. */
export function cliReleaseIndexPageUrl(
  page: number,
  source: ReleaseSource = UPSTREAM_RELEASE_SOURCE,
  pageSize = 100,
): string {
  return `https://api.github.com/repos/${source.repository}/releases?per_page=${pageSize}&page=${page}`;
}

/**
 * Tags are `<tagPrefix><version>` (`v` upstream). Draft assets are not publicly
 * downloadable; include them only when authenticated.
 */
export function newestCliReleaseVersion(
  releases: ReadonlyArray<{
    readonly tag_name: string;
    readonly draft?: boolean | undefined;
  }>,
  channel: CliReleaseChannel,
  options?: { readonly includeDrafts?: boolean; readonly tagPrefix?: string },
): string | undefined {
  const tagPrefix = options?.tagPrefix ?? UPSTREAM_RELEASE_SOURCE.tagPrefix;
  for (const release of releases) {
    if (release.draft && options?.includeDrafts !== true) continue;
    if (!release.tag_name.startsWith(tagPrefix)) continue;
    const version = /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(
      release.tag_name.slice(tagPrefix.length),
    )?.[1];
    if (version === undefined) continue;
    if (cliReleaseChannelOf(version) === channel) return version;
  }
  return undefined;
}

const NpmReleaseMigrationManifest = Schema.Struct({
  t3code: Schema.Struct({ databaseMigration: Schema.Int }),
});
const decodeNpmReleaseMigrationManifest = Schema.decodeUnknownOption(NpmReleaseMigrationManifest);

/** Highest database migration a release's server knows, from its npm `t3` manifest. */
export function npmReleaseDatabaseMigration(manifest: unknown): number | undefined {
  return Option.getOrUndefined(decodeNpmReleaseMigrationManifest(manifest))?.t3code
    .databaseMigration;
}
