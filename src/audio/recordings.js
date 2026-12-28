// Real recordings of the ten vehicles, for whoever adds them: public/audio/<id>/idle.mp3, accel.mp3 and/or
// engine_mid.mp3, and horn.mp3. vite.config.js looks which ones are there, so nothing is asked for that is not.
// Only the files of the vehicle that is chosen are fetched. No Web Audio here: decoding is up to the player.

export const CLIPS = ['idle', 'accel', 'engine_mid', 'horn'];

/** Which files of a folder count, and which are misnamed. files: 'ford-f150/idle.mp3' and so on. */
export function sortClips(files, slugs) {
  const there = {};
  const strange = [];
  for (const file of files) {
    const [slug, name, ...more] = file.split('/');
    const clip = name?.endsWith('.mp3') && name.slice(0, -4);
    if (more.length || !slugs.includes(slug) || !CLIPS.includes(clip)) strange.push(file);
    else (there[slug] ??= []).push(clip);
  }
  for (const clips of Object.values(there)) clips.sort((a, b) => CLIPS.indexOf(a) - CLIPS.indexOf(b));
  return { there, strange };
}

export class Recordings {
  /** there: { 'ford-f150': ['idle', 'accel'] }, as sortClips() has it. */
  constructor(there = {}, get = (...args) => fetch(...args)) {
    this.there = there;
    this.get = get;
    this.slug = null;
    this.files = Promise.resolve({});
  }

  /** The bytes of a vehicle's clips: { idle: ArrayBuffer, … }. Whatever is not there or can't be had is left out. */
  of(slug) {
    if (slug === this.slug) return this.files;
    this.stop?.abort(); // the student moved on to another one
    this.slug = slug;
    const clips = this.there[slug] ?? [];
    this.stop = clips.length ? new AbortController() : null;
    const { signal } = this.stop ?? {};
    this.files = Promise.all(clips.map(async (clip) => {
      const answer = await this.get(`./audio/${slug}/${clip}.mp3`, { signal });
      return answer.ok ? [clip, await answer.arrayBuffer()] : null;
    }).map((file) => file.catch(() => null))).then((files) => Object.fromEntries(files.filter(Boolean)));
    return this.files;
  }
}
