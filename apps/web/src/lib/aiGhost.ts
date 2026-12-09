/**
 * Ghost photos made by an image AI (Google Gemini or OpenAI), straight from the phone: the photo
 * of the guest goes with the user's own API key to the provider, the monster portrait comes back,
 * gets cut out (MediaPipe selfie segmentation) and is uploaded to the show like any ghost photo.
 * The key lives only in this page's memory – never stored, never sent to our server.
 */
import type * as Mp from '@mediapipe/tasks-vision';
import { isChristmas, type Kind, type Look } from '../display/faceFilter.ts';

export type AiProvider = 'gemini' | 'openai';
export const AI_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-nano-banana-2.1',
  openai: 'gpt-image-2.5-flare',
};

/** Several takes per creature – one is picked at random for every person. */
const CREATURE: Record<Kind, string[]> = {
  zombie: [
    'a freshly risen zombie: grey-green skin, sunken dark eye sockets, scratches and dried blood',
    'a long-dead rotting zombie: peeling grey skin, exposed cheekbone, dark veins, cracked lips',
    'a Frankenstein-like patched-together undead: stitched seams across the face, greenish skin, neck bolts',
    'a funny cartoonish B-movie zombie with a goofy grin, green skin and messy stitches',
    'a zombie bride or groom: rotting wedding clothes, wilted flowers, pale grey skin',
    'a frozen zombie: frost-bitten blue skin, icicles in the hair, white breath',
  ],
  ghost: [
    'a translucent pale-blue glowing ghost with hollow black eyes and a wailing mouth',
    'a Victorian ghost: ghostly white skin, faintly glowing, dark empty eyes, lace and old-fashioned clothing',
    'a drowned ghost: wet hair, pale blue-green skin, dark rings around the eyes, dripping water and seaweed',
    'a poltergeist: flickering, slightly distorted, glowing white eyes, objects floating around',
    'a sad lantern ghost holding a small glowing lantern, soft white glow',
  ],
  vampire: [
    'an elegant vampire count: pale skin, glowing red eyes, sharp fangs, high-collared cape',
    'a vampire bride: porcelain skin, dark smoky eyes, blood-red lips, fangs, gothic lace',
    'a feral Nosferatu-style vampire: bald pale head, pointed ears, long fangs, sunken eyes',
    'a vampire with bat wings spreading from the shoulders, bats fluttering around',
  ],
  skeleton: [
    'a living skeleton with Día de los Muertos skull make-up, colourful flowers and patterns',
    'a creepy realistic skull face: bone-white skin, black eye sockets, bare teeth painted across the lips',
    'a glowing skeleton: X-ray-like bones shining through translucent skin',
    'a pirate skeleton ghost: skull face, tattered pirate hat and coat, a glowing green aura',
  ],
  devil: [
    'a devil: red skin, curved black horns, glowing yellow eyes, sharp eyebrows, small goatee',
    'a dark demon: charcoal-black cracked skin with glowing lava-orange cracks, big horns, fiery eyes',
    'a mischievous little devil: rosy red skin, small horns, a cheeky grin, pointed ears',
    'a fallen angel: ash-grey skin, black feathered wings, a broken halo, burning eyes',
  ],
  werewolf: [
    'a werewolf in mid-transformation: fur on the face, wolf ears, yellow eyes, fangs',
    'a fully transformed grey werewolf with a wolf snout, keeping the person’s eyes and expression',
    'a white snow werewolf with icy blue eyes and frosted fur',
  ],
  witch: [
    'a wicked witch: green skin, a tall crooked black witch hat, warts, purple lips',
    'a beautiful dark witch: pale skin, dark purple lipstick, glowing violet eyes, a black pointed hat',
    'an old swamp hag: wrinkled grey-green skin, crooked nose, wild hair, a battered hat',
    'a voodoo priestess / priest: white face paint, glowing symbols, bone jewellery, a top hat',
  ],
  santa: [
    'Santa Claus: a red velvet Santa suit with white fur trim, a Santa hat, a full fluffy white beard and moustache, rosy cheeks, a warm laugh',
    'Mrs or Mr Claus: a cosy red-and-white Christmas outfit with fur trim, little round spectacles, rosy cheeks, a Santa hat',
  ],
  reindeer: [
    'a friendly reindeer person: soft brown fur make-up on the face, velvety antlers, small reindeer ears and a shining red nose',
    'a reindeer from Santa’s sleigh: brown fur, big antlers with tiny golden bells, a red harness with bells around the shoulders, a glowing red nose',
  ],
  elf: [
    'one of Santa’s workshop elves: a green-and-red elf costume, a pointy hat with a golden bell, pointed ears, rosy cheeks and freckles',
    'a cheerful Christmas elf carrying a wrapped present: striped stockings, a felt hat with a bell, pointed ears',
  ],
  frost: [
    'the Snow Queen or Snow King: icy pale skin with frost sparkles, white-silver hair, a crown of ice crystals, a shimmering white-blue gown or coat',
    'Jack Frost: frost patterns on the skin, icy white hair, a coat covered in snowflakes, a soft blue glow',
  ],
  angel: [
    'a Christmas angel: a soft golden glow, large white feathered wings, a shining golden halo, a flowing white-gold robe',
    'a Christmas tree angel: golden wings, a halo of little lights, a white gown with golden stars',
  ],
  comic: [
    'a funny cartoon zombie with big googly eyes, in a colourful comic style',
    'a cute Pixar-style little monster version of the person with big eyes',
    'a friendly cartoon ghost version of the person, round and cute, big eyes, in a children’s-book style',
  ],
};
/** Further creatures (AI only) – one of these now and then instead of the filter's creature. */
const OTHERS = [
  'a mummy: wrapped in old yellowed bandages, only the eyes and parts of the face showing, dust and dark glowing eyes',
  'a pumpkin-head ghost: a carved glowing jack-o’-lantern as the head with the person’s face carved into it, ragged scarecrow clothes',
  'a banshee: long white flowing hair, pale glowing skin, mouth open in a scream, ragged white gown',
  'the grim reaper: a hooded black cloak, the face pale and gaunt in the shadow of the hood, a scythe',
  'a creepy clown: cracked white face paint, red smile, wild hair, ragged colourful costume',
  'a scarecrow: burlap-like skin with stitched seams, straw sticking out, an old pointed hat, crows around',
  'a headless horseman style ghost holding a glowing pumpkin, the person’s face visible as a ghostly glow above the collar',
  'a gargoyle: cracked stone-grey skin, small stone horns, stone wings',
  'a swamp creature: scaly green skin, fins at the cheeks, wet seaweed hair',
  'an alien ghost: grey skin, large glossy black eyes, a soft green glow',
  'a cursed doll: porcelain face with cracks, painted rosy cheeks, glass-like eyes',
  'a ghostly pirate captain: translucent green-glowing, tricorn hat, tattered coat, barnacles',
];
const EXTRA: Partial<Record<Look['marks'][number], string>> = {
  knife: 'a kitchen knife stuck in the top of the head',
  arrow: 'an arrow shot straight through the head',
  bolts: 'metal bolts in the neck',
  bandage: 'a bloody plaster on the forehead',
  cheek: 'a deep cut on one cheek',
  forehead: 'stitches across the forehead',
};
const EYES: Record<Look['eyes'], string> = {
  yellow: 'glowing yellow eyes',
  red: 'glowing red eyes',
  milky: 'milky white blind eyes',
  black: 'pitch-black eyes',
  blue: 'icy glowing blue eyes',
};
const MOOD = [
  'cold moonlight from above',
  'eerie green light from below',
  'flickering candle light',
  'thin fog around the figure',
  'a faint ghostly glow around the outline',
];

/** Pose and gesture – so the figures do not all float the same way. */
const POSE = [
  'arms stretched out towards the viewer, reaching',
  'leaning forward and peering curiously at the viewer',
  'waving with one hand, a mischievous grin',
  'arms crossed, head tilted, a sly smile',
  'both hands raised like claws, mouth open in a roar',
  'drifting sideways, looking back over the shoulder',
  'hands cupped around the mouth as if shouting "boo"',
  'holding a small glowing lantern up beside the face',
  'one hand beckoning the viewer to come closer',
  'laughing wildly with the head thrown back a little',
];
/** Colour accent of the glow. */
const ACCENT = [
  'pale moonlight-white glow',
  'sickly green glow',
  'deep violet glow',
  'warm pumpkin-orange glow',
  'icy blue glow',
  'blood-red glow',
];

/** Christmas: a few more looks (AI only) now and then. */
const XMAS_OTHERS = [
  'a gingerbread person: the skin like baked gingerbread with white icing lines, gum-drop buttons, still clearly the same face',
  'a living snowman: a carrot nose, a black top hat and a red scarf, the face snow-white but clearly the same person',
  'a nutcracker soldier: a red-and-gold uniform with epaulettes, a tall black hat, painted rosy cheeks',
  'a Christmas caroler from the 19th century: a warm coat, a scarf and a top hat or bonnet, holding a songbook and a lantern',
];
const XMAS_POSE = [
  'waving happily at the viewer',
  'holding a wrapped present with a big bow',
  'laughing warmly, eyes twinkling',
  'holding up a little glowing lantern',
  'blowing a kiss, snowflakes around',
  'arms wide open as if to say "Merry Christmas"',
];
const XMAS_LIGHT = [
  'warm golden candle light',
  'the soft glow of fairy lights',
  'a gentle silver-blue winter light with falling snow',
  'golden sparkles all around the figure',
];

/** The prompt for a Christmas look: warm, festive, flying in like a Christmas card figure. */
function xmasPrompt(look: Look): string {
  let x = (look.seed * 2654435761) >>> 0 || 1;
  const r = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const figure = r() < 0.3 ? pick(XMAS_OTHERS) : pick(CREATURE[look.kind]);
  return (
    `Turn the person in this photo into ${figure}, for an elegant Christmas projection at a company party. ` +
    'The face must stay clearly recognisable: same face, features, expression and hairstyle. ' +
    'Festive, warm and friendly, high-quality costume and make-up, photorealistic, ' +
    `lit by ${pick(XMAS_LIGHT)}. ` +
    `Pose: ${pick(XMAS_POSE)}. ` +
    'Head and upper body; from the waist down the figure fades into a soft trail of golden sparkles and snow – floating in the air. ' +
    'Show only this one figure, centred, the whole head (and any hat, antlers or halo) in the picture with room above it, ' +
    'on a plain pure black background. No text, no frame.'
  );
}

export function aiPrompt(look: Look): string {
  if (isChristmas(look.kind)) return xmasPrompt(look);
  let x = (look.seed * 2654435761) >>> 0 || 1;
  const r = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const extras = look.kind === 'zombie' ? look.marks.map((m) => EXTRA[m]).filter(Boolean) : ([] as string[]);
  const eyes =
    look.kind === 'ghost' || look.kind === 'skeleton' || look.kind === 'comic' ? '' : EYES[look.eyes];
  const other = r() < 0.3;
  const details = other ? '' : [eyes, ...extras].filter(Boolean).join(', ');
  const creature = other ? pick(OTHERS) : pick(CREATURE[look.kind]);
  return (
    `Turn the person in this photo into ${creature}` +
    (details ? `, with ${details}` : '') +
    ', as a floating ghost for a Halloween projection show. ' +
    'The face must stay clearly recognisable: same face, features, expression and hairstyle. ' +
    'Movie-quality special-effects make-up and prosthetics, photorealistic, ' +
    `dramatic spooky lighting with ${pick(MOOD)} and a ${pick(ACCENT)}. ` +
    `Pose: ${pick(POSE)}. ` +
    'A real ghost body: head and upper body of the creature, the arms and clothes become pale, glowing, ghostly and tattered (no solid dark clothing), ' +
    'and from the chest down the body turns into a long, flowing, translucent ghost tail of torn cloth and mist ' +
    'that fades out towards the bottom – no legs, no feet, floating in the air. ' +
    'Show only this one figure, centred, the whole head (and any hat, horns or hood) in the picture with room above it, ' +
    'on a plain pure black background. No text, no frame.'
  );
}

const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
const mimeOf = (dataUrl: string) => dataUrl.slice(5, dataUrl.indexOf(';'));

/** Finds the first base64 image anywhere in a provider response. */
function findImage(o: unknown): { data: string; mime: string } | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  for (const k of ['b64_json', 'data']) {
    const v = r[k];
    if (typeof v === 'string' && v.length > 1000) {
      const mime = (r.mime_type ?? r.mimeType ?? 'image/png') as string;
      return { data: v, mime: typeof mime === 'string' ? mime : 'image/png' };
    }
  }
  for (const v of Object.values(r)) {
    const f = Array.isArray(v) ? v.map(findImage).find(Boolean) : findImage(v);
    if (f) return f;
  }
  return null;
}

async function errorText(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    return j.error?.message ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

async function callGemini(key: string, model: string, photo: string, prompt: string): Promise<string> {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      model,
      input: [
        { type: 'text', text: prompt },
        { type: 'image', mime_type: mimeOf(photo), data: b64(photo) },
      ],
      response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '2:3' },
    }),
  });
  if (!res.ok) throw new Error(await errorText(res));
  const img = findImage(await res.json());
  if (!img) throw new Error('no image in the answer');
  return `data:${img.mime};base64,${img.data}`;
}

async function callOpenAi(key: string, model: string, photo: string, prompt: string): Promise<string> {
  const form = new FormData();
  form.append('model', model);
  form.append('prompt', prompt);
  form.append('image', await (await fetch(photo)).blob(), 'photo.png');
  form.append('size', '1024x1536');
  form.append('quality', 'medium');
  form.append('output_format', 'png');
  form.append('background', 'transparent');
  const res = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body: form,
  });
  if (!res.ok) throw new Error(await errorText(res));
  const img = findImage(await res.json());
  if (!img) throw new Error('no image in the answer');
  return `data:image/png;base64,${img.data}`;
}

let segmenter: Promise<Mp.ImageSegmenter> | null = null;
function getSegmenter(): Promise<Mp.ImageSegmenter> {
  segmenter ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const files = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm');
    return vision.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/mediapipe/selfie_segmenter.tflite' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })();
  return segmenter;
}

/**
 * Black becomes transparent, light stays: alpha from the brightness, the colour "un-darkened" so
 * the result drawn over anything looks like the picture added onto it (a glowing ghost).
 */
function lumaKey(d: Uint8ClampedArray): void {
  for (let p = 0; p < d.length; p += 4) {
    const m = Math.max(d[p]!, d[p + 1]!, d[p + 2]!) / 255;
    const a = Math.min(1, Math.max(0, (m - 0.035) / 0.2));
    if (a <= 0) {
      d[p + 3] = 0;
      continue;
    }
    const k = 1 / Math.max(a, 0.05);
    d[p] = Math.min(255, d[p]! * k);
    d[p + 1] = Math.min(255, d[p + 1]! * k);
    d[p + 2] = Math.min(255, d[p + 2]! * k);
    d[p + 3] = 255 * a;
  }
}

/** Cuts the figure out of the AI picture (transparent background), at most 560 px high. */
async function cutOut(dataUrl: string): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const k = Math.min(1, 560 / bmp.height);
  const W = Math.round(bmp.width * k);
  const H = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, W, H);
  bmp.close();
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  // already transparent (OpenAI)? then keep it
  let clear = 0;
  for (let p = 3; p < d.length; p += 40) if (d[p]! < 20) clear++;
  if (clear < d.length / 40 / 20) {
    try {
      const seg = await getSegmenter();
      const r = seg.segment(c);
      const m = r.confidenceMasks?.[0]?.getAsFloat32Array();
      // a dark background (as asked): glowing parts outside the figure (mist, eyes) may stay
      let edge = 0;
      let en = 0;
      for (let x = 0; x < W; x += 4)
        for (const y of [0, H - 1]) {
          const p = (y * W + x) * 4;
          edge += Math.max(d[p]!, d[p + 1]!, d[p + 2]!) / 255;
          en++;
        }
      const dark = edge / Math.max(1, en) < 0.15;
      if (dark) {
        // a figure on black (as asked; JPEG has no transparency): light = picture, darkness =
        // see-through – exactly how a projector shows it anyway. Dark clothes become ghostly
        // instead of a black silhouette that would cover the scene behind it.
        lumaKey(d);
      } else if (m)
        for (let i = 0, p = 0; i < W * H; i++, p += 4) {
          const a = m[i]!;
          const fig = a <= 0.3 ? 0 : (a - 0.3) / 0.3;
          d[p + 3] = 255 * Math.min(1, fig);
        }
      r.close();
    } catch {
      // no segmentation: the black background simply turns transparent
      lumaKey(d);
    }
    g.putImageData(img, 0, 0);
  }
  return encodeFitting(c);
}

/** The server takes ghost photos up to ~1 MB: WebP where the browser can, else PNG (iPhone) –
 *  smaller in steps until it fits. */
const MAX_UPLOAD_CHARS = 900_000;
function encodeFitting(src: HTMLCanvasElement): string {
  let c = src;
  for (let step = 0; step < 8; step++) {
    let url = c.toDataURL('image/webp', 0.85);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
    if (url.length <= MAX_UPLOAD_CHARS || c.height < 160) return url;
    const k = Math.max(0.5, Math.sqrt(MAX_UPLOAD_CHARS / url.length) * 0.95);
    const n = document.createElement('canvas');
    n.width = Math.max(1, Math.round(c.width * k));
    n.height = Math.max(1, Math.round(c.height * k));
    n.getContext('2d')!.drawImage(c, 0, 0, n.width, n.height);
    c = n;
  }
  return c.toDataURL('image/png');
}

/** The AI version of a ghost photo (cut out, ready to upload). */
export async function aiGhost(
  provider: AiProvider,
  key: string,
  model: string,
  photo: string,
  look: Look,
): Promise<string> {
  const prompt = aiPrompt(look);
  const out =
    provider === 'gemini'
      ? await callGemini(key, model || AI_MODELS.gemini, photo, prompt)
      : await callOpenAi(key, model || AI_MODELS.openai, photo, prompt);
  return cutOut(out);
}
