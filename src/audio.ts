export type SfxCategory =
  | 'rifle_deployed'
  | 'mg_deployed'
  | 'assault_deployed'
  | 'at_deployed'
  | 'armor_deployed'
  | 'medium_tank_deployed'
  | 'heavy_armor_deployed'
  | 'tank_retreat'
  | 'rifleman_weapon_shot'
  | 'open_fire'
  | 'rifleman_retreat'
  | 'rifleman_wiped'
  | 'sector_overrun'
  | 'starting_speech';

const FOLDER_BY_CATEGORY: Record<SfxCategory, string> = {
  rifle_deployed: 'rifle_deployed',
  mg_deployed: 'mgdeployed',
  assault_deployed: 'assaulttroopdeployed',
  at_deployed: 'atdeployed',
  armor_deployed: 'armordeployed',
  medium_tank_deployed: 'mediumtankdeployed',
  heavy_armor_deployed: 'heavyarmordeployed',
  tank_retreat: 'tankretreat',
  rifleman_weapon_shot: 'riflemanweaponshot',
  open_fire: 'openfire',
  rifleman_retreat: 'ourriflemanretreat',
  rifleman_wiped: 'ourriflemanwiped',
  sector_overrun: 'sectoroverrun',
  starting_speech: 'startingspeeches',
};

const DEFAULT_VOLUME: Partial<Record<SfxCategory, number>> = {
  rifleman_weapon_shot: 0.12,
};

const COOLDOWN_MS: Record<SfxCategory, number> = {
  rifle_deployed: 350,
  mg_deployed: 350,
  assault_deployed: 350,
  at_deployed: 350,
  armor_deployed: 350,
  medium_tank_deployed: 350,
  heavy_armor_deployed: 500,
  tank_retreat: 6000,
  rifleman_weapon_shot: 550,
  open_fire: 4000,
  rifleman_retreat: 6000,
  rifleman_wiped: 3000,
  sector_overrun: 5000,
  starting_speech: 4000,
};

const rawModules = import.meta.glob('./sfx/**/*.{mp3,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const urlsByFolder = new Map<string, string[]>();
for (const [path, url] of Object.entries(rawModules)) {
  const match = /\.\/sfx\/([^/]+)\//.exec(path);
  if (!match) continue;
  const folder = match[1];
  const list = urlsByFolder.get(folder) ?? [];
  list.push(url);
  urlsByFolder.set(folder, list);
}

const lastPlayedAt: Partial<Record<SfxCategory, number>> = {};
let muted = false;

export function setSfxMuted(value: boolean): void {
  muted = value;
}

export function playSfx(category: SfxCategory): void {
  if (muted) return;
  const now = Date.now();
  const last = lastPlayedAt[category] ?? 0;
  if (now - last < COOLDOWN_MS[category]) return;

  const urls = urlsByFolder.get(FOLDER_BY_CATEGORY[category]);
  if (!urls || urls.length === 0) {
    console.warn(`[sfx] no files found for category "${category}" (folder "${FOLDER_BY_CATEGORY[category]}")`);
    return;
  }

  lastPlayedAt[category] = now;
  const url = urls[Math.floor(Math.random() * urls.length)];
  const audio = new Audio(url);
  audio.volume = DEFAULT_VOLUME[category] ?? 0.7;
  audio.play().catch(err => console.warn(`[sfx] play blocked for "${category}":`, err));
}

const musicUrls = urlsByFolder.get('music') ?? [];
let musicAudio: HTMLAudioElement | null = null;
let musicEnabled = false;
let musicVolume = 0.35;
let lastMusicUrl: string | null = null;

function pickMusicUrl(): string | null {
  if (musicUrls.length === 0) return null;
  if (musicUrls.length === 1) return musicUrls[0];
  let candidate: string;
  do {
    candidate = musicUrls[Math.floor(Math.random() * musicUrls.length)];
  } while (candidate === lastMusicUrl);
  return candidate;
}

function playNextTrack(): void {
  const url = pickMusicUrl();
  if (!url) return;
  lastMusicUrl = url;
  musicAudio = new Audio(url);
  musicAudio.volume = musicVolume;
  musicAudio.addEventListener('ended', () => {
    if (musicEnabled) playNextTrack();
  });
  musicAudio.play().catch(err => console.warn('[music] play blocked:', err));
}

export function startMusic(): void {
  if (musicEnabled) return;
  musicEnabled = true;
  playNextTrack();
}

export function stopMusic(): void {
  musicEnabled = false;
  musicAudio?.pause();
  musicAudio = null;
}

export function setMusicVolume(value: number): void {
  musicVolume = value;
  if (musicAudio) musicAudio.volume = value;
}

const ambienceUrls = urlsByFolder.get('ambience') ?? [];
let ambienceAudio: HTMLAudioElement | null = null;
let ambienceVolume = 0.22;

/** Looping distant-battle atmosphere layer, under the music — started when the
 * battle actually begins (not during prepare) and stopped back at the menu. */
export function startAmbience(): void {
  if (ambienceAudio || ambienceUrls.length === 0) return;
  const url = ambienceUrls[Math.floor(Math.random() * ambienceUrls.length)];
  ambienceAudio = new Audio(url);
  ambienceAudio.loop = true;
  ambienceAudio.volume = ambienceVolume;
  ambienceAudio.play().catch(err => console.warn('[ambience] play blocked:', err));
}

export function stopAmbience(): void {
  ambienceAudio?.pause();
  ambienceAudio = null;
}

export function setAmbienceVolume(value: number): void {
  ambienceVolume = value;
  if (ambienceAudio) ambienceAudio.volume = value;
}
