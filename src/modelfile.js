// What a .glb file in public/models says about itself. No rendering: the build and the tests read it too.
// Its asset.extras hold title, author, license, source and changes for the Credits page; and, if someone put them
// there, lamps (see modellamps.js) and picture (for the menu, a data: address).

const LINKED = /^(.*?)\s*\((https?:\/\/[^)\s]+)\)$/;
/** 'Name (https://…)' as Sketchfab writes it */
const linked = (text = '') => { const [, name, url] = LINKED.exec(text) ?? [null, text, null]; return { name, url }; };

/** bytes: the file, or at least its start. */
export function describe(slug, bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error(`${slug}.glb is not a .glb file`);
  const { asset } = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
  const { title, author, license, source, changes, picture } = asset.extras ?? {};
  if (!author || !license) throw new Error(`${slug}.glb names no author or license`);
  return { slug, title: title ?? slug, author: linked(author), license: linked(license), source: source ?? null, changes: changes ?? null, picture: picture ?? null };
}
