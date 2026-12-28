import sharp from "sharp";
import { imageModelPrompt, imageScenePeople } from "../shared/image-intent.js";

const palettes = [
  {
    names:
      /\b(?:blue|azure|cyan|teal|neela|neeli|neelam|aqua|turquoise)\b|نیلا|نیلی/i,
    background: "#071627",
    middle: "#123d60",
    accent: "#6ae2ff",
    secondary: "#8d84ff",
    light: "#e4fbff",
  },
  {
    names: /\b(?:red|crimson|scarlet|ruby|laal|lal|surkh)\b|سرخ|لال/i,
    background: "#210b1a",
    middle: "#62283e",
    accent: "#ff626d",
    secondary: "#ffb16b",
    light: "#fff0e2",
  },
  {
    names:
      /\b(?:purple|violet|lavender|magenta|lilac|jamni|baingni)\b|جامنی|بینگنی/i,
    background: "#140d2b",
    middle: "#382668",
    accent: "#bb8bff",
    secondary: "#ff78b3",
    light: "#f7eaff",
  },
  {
    names:
      /\b(?:green|emerald|mint|lime|forest green|hara|hari|sabz)\b|سبز|ہرا/i,
    background: "#071e1a",
    middle: "#154d48",
    accent: "#72edac",
    secondary: "#f6e78b",
    light: "#e6ffe9",
  },
  {
    names: /\b(?:orange|amber|peach|coral|narangi|santari)\b|نارنجی/i,
    background: "#241127",
    middle: "#70334b",
    accent: "#ff9a62",
    secondary: "#ffda80",
    light: "#fff1d9",
  },
  {
    names: /\b(?:yellow|gold|golden|sunny|peela|peeli|zard)\b|زرد|پیلا/i,
    background: "#1b1420",
    middle: "#64422b",
    accent: "#ffcf6e",
    secondary: "#ff896f",
    light: "#fff5d7",
  },
  {
    names:
      /\b(?:pink|rose pink|rose-colored|rose coloured|gulabi|gulaabi)\b|گلابی/i,
    background: "#261126",
    middle: "#68365f",
    accent: "#ff8eb5",
    secondary: "#ffc48f",
    light: "#ffeaf3",
  },
  {
    names:
      /\b(?:white|black|monochrome|grayscale|grey|gray|safaid|safed|kala|kaala)\b|سفید|کالا/i,
    background: "#101724",
    middle: "#34455a",
    accent: "#b3d1e5",
    secondary: "#e5c8a1",
    light: "#f4f7fb",
  },
];
const defaultPalette = {
  background: "#10152d",
  middle: "#283b65",
  accent: "#8eafff",
  secondary: "#ffa78b",
  light: "#edf4ff",
};

const subjects = [
  [
    "cat",
    /\b(?:cats?|kitten|kittens|felines?|billi|billiya|billiyaan|catto)\b|بلی/iu,
  ],
  ["dog", /\b(?:dogs?|puppy|puppies|kutta|kutte|kutiya)\b|کتا|کتے/iu],
  ["fox", /\b(?:fox(?:es)?|lomri|lomdi)\b|لومڑی/iu],
  ["lion", /\b(?:lions?|sher|sherni)\b|شیر/iu],
  ["dragon", /\b(?:dragons?|ajgar|azdaha)\b|اژدہا/iu],
  ["robot", /\b(?:robots?|androids?|cyborgs?|machine)\b|روبوٹ/iu],
  [
    "astronaut",
    /\b(?:astronauts?|spaceman|spacewoman|cosmonaut|space suit)\b|خلانورد/iu,
  ],
  [
    "car",
    /\b(?:cars?|vehicles?|gari|gaari|gaadi|sports car|racecar)\b|گاڑی|کار/iu,
  ],
  [
    "flower",
    /\b(?:flowers?|blooms?|blossoms?|rose|roses|sunflower|lotus|tulip|phool|phoolon|gulab)\b|پھول|گلاب/iu,
  ],
  ["butterfly", /\b(?:butterfl(?:y|ies)|titli|titliyaan)\b|تتلی/iu],
  [
    "bird",
    /\b(?:birds?|eagle|owl|parrot|falcon|sparrow|parinda|parinday)\b|پرندہ|پرندے/iu,
  ],
  ["tree", /\b(?:trees?|oak|pine|bonsai|darakht)\b|درخت/iu],
  [
    "mountain",
    /\b(?:mountains?|peaks?|hills?|pahar|pahaar|pahaad|paharon|hilltop)\b|پہاڑ/iu,
  ],
  [
    "ocean",
    /\b(?:oceans?|seas?|beach(?:es)?|waves?|coast|water|samandar|darya|sahil)\b|سمندر|دریا|ساحل/iu,
  ],
  ["forest", /\b(?:forests?|woods?|jungle|jangal|rainforest)\b|جنگل/iu],
  [
    "city",
    /\b(?:city|cities|skyline|metropolis|urban|buildings?|sheher|shahar|shehr|shahr)\b|شہر/iu,
  ],
  [
    "space",
    /\b(?:space|galax(?:y|ies)|cosmic|planets?|moon|stars?|astral|orbit|universe|chand|sitara|sitaray|aasman)\b|خلا|چاند|ستارہ|کہکشاں/iu,
  ],
  [
    "sunset",
    /\b(?:sunsets?|sunrises?|dawn|dusk|sooraj|suraj|ghuroob|tulu)\b|غروب|طلوع/iu,
  ],
  ["logo", /\b(?:logos?|emblems?|brand mark|monogram)\b|لوگو/iu],
];

function hash(value) {
  let result = 2166136261;
  for (const char of value)
    result = Math.imul(result ^ char.codePointAt(0), 16777619);
  return result >>> 0;
}

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function escape(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char],
  );
}

function lastMatch(value, regex) {
  const pattern = new RegExp(
    regex.source,
    `${regex.flags.replace(/[gy]/g, "")}g`,
  );
  let match,
    last = -1;
  while ((match = pattern.exec(value))) last = match.index;
  return last;
}

function choice(prompt) {
  const people = imageScenePeople(prompt);
  if (people.multiple) return "people";
  let selected = people.people ? "people" : "abstract",
    position = -1;
  for (const [name, regex] of subjects) {
    const index = lastMatch(prompt, regex);
    if (index > position) {
      selected = name;
      position = index;
    }
  }
  const subjectNames = new Set([
    "cat",
    "dog",
    "fox",
    "lion",
    "dragon",
    "robot",
    "astronaut",
    "car",
    "flower",
    "butterfly",
    "bird",
    "tree",
  ]);
  if (!subjectNames.has(selected)) {
    for (const [name, regex] of subjects) {
      if (!subjectNames.has(name)) continue;
      if (regex.test(prompt)) return name;
    }
  }
  return selected;
}

export function offlinePeopleSupport(prompt) {
  const scene = imageScenePeople(prompt);
  if (!scene.people) return null;
  if (scene.multiple && scene.count === null)
    return { supported: false, reason: "count", count: null };
  const count = scene.count || 1;
  if (count > 12) return { supported: false, reason: "limit", count };
  const appearance = String(prompt || "")
    .replace(
      /\b(?:no|not|without|avoid|never)\s+(?:(?:being|looking|appearing)\s+)?(?:nude|naked|undressed|topless|bottomless|nanga|nangi|nange|barhana|barahna)\b/giu,
      "",
    )
    .replace(
      /\b(?:nude|naked|undressed|topless|bottomless|nanga|nangi|nange|barhana|barahna)\s+(?:nahi|nahin|na|mat)\b/giu,
      "",
    )
    .replace(/(?:ننگا|ننگی|برہنہ)\s+(?:نہیں|نہ|مت)/gu, "");
  if (
    /\b(?:nude|naked|undressed|topless|bottomless|nanga|nangi|nange|barhana|barahna)\b|(?:ننگا|ننگی|برہنہ)/iu.test(
      appearance,
    )
  )
    return { supported: false, reason: "appearance", count };
  const translated = imageModelPrompt(prompt);
  const pose = /\b(?:holding hands|hand in hand|linked hands)\b/i.test(
    translated,
  )
    ? "holding-hands"
    : /\b(?:hugging|embracing|hug each other|hugs?)\b/i.test(translated)
      ? "hugging"
      : /\b(?:talking|conversation|speaking|chatting|facing each other)\b/i.test(
            translated,
          )
        ? "talking"
        : /\b(?:dancing|dance)\b/i.test(translated)
          ? "dancing"
          : /\b(?:waving|wave|raising (?:a |their )?hands?)\b/i.test(translated)
            ? "waving"
            : /\b(?:sitting|seated)\b/i.test(translated)
              ? "sitting"
              : /\b(?:walking|strolling)\b/i.test(translated)
                ? "walking"
                : "standing";
  const interaction =
    /\b(?:interact(?:ing|ion)?|each other|together|with one another|with each other|apas|aapas|aik doosre|ek dusre)\b|آپس|ایک دوسرے/iu.test(
      prompt,
    );
  return {
    supported: true,
    reason: null,
    count,
    pose,
    interaction,
    schematic: true,
  };
}

function palette(prompt) {
  let selected = defaultPalette,
    position = -1;
  for (const item of palettes) {
    const index = lastMatch(prompt, item.names);
    if (index > position) {
      selected = item;
      position = index;
    }
  }
  if (
    position < 0 &&
    /\b(?:sunset|sunrise|dawn|dusk|ghuroob|tulu)\b|غروب|طلوع/i.test(prompt)
  )
    return palettes[4];
  if (position < 0 && /\b(?:forest|jungle|jangal)\b|جنگل/i.test(prompt))
    return palettes[3];
  return selected;
}

function stars(random, colors, amount = 75) {
  return Array.from({ length: amount }, () => {
    const x = Math.round(random() * 768),
      y = Math.round(random() * 525);
    const radius = random() > 0.9 ? 2 : 0.8 + random() * 1.2;
    return `<circle cx="${x}" cy="${y}" r="${radius.toFixed(1)}" fill="${random() > 0.76 ? colors.secondary : colors.light}" opacity="${(0.2 + random() * 0.65).toFixed(2)}"/>`;
  }).join("");
}

function mountains(colors) {
  return `<path d="M0 568 124 433 210 520 334 385 460 527 553 434 768 568V768H0Z" fill="${colors.middle}" opacity=".76"/><path d="m0 616 98-72 75 48 144-106 119 105 87-76 113 87 132-75v241H0Z" fill="${colors.background}"/><path d="m334 385-40 53 32-11 15 14 16-23 23 11Z" fill="${colors.light}" opacity=".68"/><path d="M0 679q120-86 238-23t242 3 288-14v123H0Z" fill="${colors.middle}" opacity=".85"/><path d="M0 719q131-42 254 3t266-10 248 5v51H0Z" fill="${colors.background}"/>`;
}

function ocean(colors) {
  return `<path d="M0 500q170-35 338 0t430 0v268H0Z" fill="${colors.middle}"/><path d="M0 546q141-28 281 0t267 0 220 0M0 582q130-24 247 0t260 0 261 0M0 628q164-28 304 0t228 0 236 0M0 683q128-24 235 0t264 0 269 0M0 738q143-26 277 0t251 0 240 0" fill="none" stroke="${colors.accent}" stroke-width="3" opacity=".48"/><path d="M355 522q34-10 69 0m-88 33q54-13 106 0m-124 36q71-15 142 0m-159 39q89-18 176 0m-191 43q103-20 206 0" fill="none" stroke="${colors.light}" stroke-width="2" opacity=".5"/>`;
}

function city(random, colors) {
  let buildings = "";
  for (let index = 0; index < 19; index += 1) {
    const x = index * 42 - 5,
      width = 25 + random() * 27,
      height = 65 + random() * 240;
    buildings += `<rect x="${x}" y="${660 - height}" width="${width}" height="${height + 108}" rx="3" fill="${index % 3 ? colors.middle : colors.background}" stroke="${colors.accent}" stroke-opacity=".28"/>`;
    for (let row = 0; row < Math.floor(height / 23); row += 1)
      for (let col = 0; col < Math.floor(width / 13); col += 1)
        if (random() > 0.36)
          buildings += `<rect x="${x + 6 + col * 12}" y="${675 - height + row * 22}" width="4" height="7" rx="1" fill="${random() > 0.73 ? colors.secondary : colors.light}" opacity="${(0.3 + random() * 0.55).toFixed(2)}"/>`;
  }
  return buildings;
}

function trees(colors, amount = 12) {
  return Array.from({ length: amount }, (_, i) => {
    const x = i * 72 - 18,
      y = 420 + (i % 4) * 24,
      scale = 0.8 + (i % 3) * 0.15;
    return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M0 300V75" stroke="${colors.accent}" stroke-width="7" opacity=".65"/><path d="M0 0-42 96h21L-62 163h28l-39 60h145l-38-60h28L21 96h21Z" fill="${i % 2 ? colors.middle : colors.background}" stroke="${colors.accent}" stroke-opacity=".35" stroke-width="2"/></g>`;
  }).join("");
}

function cat(colors, kind = "cat") {
  const fox = kind === "fox",
    dog = kind === "dog",
    lion = kind === "lion";
  const outline = fox ? colors.secondary : colors.accent;
  return `<ellipse cx="384" cy="660" rx="135" ry="28" fill="${colors.background}" opacity=".65"/><path d="M320 655q-92 11-86-45t38-75q-23 39 20 34l29-4" fill="none" stroke="${outline}" stroke-width="19" stroke-linecap="round"/><path d="M331 548q-39 43-30 110m130-110q43 46 30 111" fill="none" stroke="${colors.light}" stroke-width="21" stroke-linecap="round" opacity=".8"/><path d="M300 548q-21 70 3 96m165-96q21 70-3 96" fill="none" stroke="${outline}" stroke-width="9" stroke-linecap="round"/><path d="M333 617h101" stroke="${colors.background}" stroke-width="7" stroke-linecap="round" opacity=".7"/><path d="M312 505q-20 84 5 122h134q25-42 5-122" fill="${colors.middle}" stroke="${outline}" stroke-width="5"/>${lion ? `<circle cx="384" cy="424" r="124" fill="${colors.secondary}"/><circle cx="384" cy="424" r="107" fill="${colors.middle}"/>` : ""}<path d="${dog ? "M287 372q-30-61-63-12t28 125l32 11m197-124q30-61 63-12t-28 125l-32 11" : fox ? "M285 398 274 254l101 94h18l101-94-11 144" : "M287 399 285 272l93 75h12l93-75-2 127"}" fill="${colors.middle}" stroke="${outline}" stroke-width="5" stroke-linejoin="round"/><path d="M302 382q82-58 164 0 20 30 9 81-18 68-91 71-73-3-91-71-11-51 9-81Z" fill="${colors.middle}" stroke="${outline}" stroke-width="5"/><path d="M304 307l10 62 42-36m108-26-10 62-42-36" fill="${colors.secondary}" opacity=".7"/><path d="M320 424q18-13 36 0m56 0q18-13 36 0" fill="none" stroke="${colors.light}" stroke-width="5" stroke-linecap="round"/><circle cx="338" cy="427" r="4" fill="${colors.light}"/><circle cx="430" cy="427" r="4" fill="${colors.light}"/><path d="M373 459q11-8 22 0l-11 10Z" fill="${colors.secondary}"/><path d="M384 469v11m0 0q-13 14-24 2m24-2q13 14 24 2" fill="none" stroke="${colors.light}" stroke-width="3" stroke-linecap="round"/><path d="M320 468l-65-10m65 24-60 10m188-24 65-10m-65 24 60 10" stroke="${outline}" stroke-width="3" stroke-linecap="round" opacity=".8"/>`;
}

function flower(colors) {
  const petals = Array.from(
    { length: 9 },
    (_, index) =>
      `<ellipse cx="384" cy="343" rx="43" ry="99" transform="rotate(${index * 40} 384 417)" fill="${index % 2 ? colors.secondary : colors.accent}" fill-opacity=".8" stroke="${colors.light}" stroke-opacity=".53" stroke-width="2"/>`,
  ).join("");
  return `<path d="M384 484q-18 87 14 194" fill="none" stroke="${colors.accent}" stroke-width="8" stroke-linecap="round"/><path d="M386 582q-82-80-122-29 28 67 120 48m8 28q75-74 120-28-22 64-119 48" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="4"/>${petals}<circle cx="384" cy="417" r="49" fill="${colors.middle}" stroke="${colors.light}" stroke-width="4"/><circle cx="384" cy="417" r="28" fill="${colors.secondary}"/><circle cx="384" cy="417" r="12" fill="${colors.light}"/>`;
}

function robot(colors, astronaut = false) {
  return `<ellipse cx="384" cy="671" rx="130" ry="23" fill="${colors.background}" opacity=".65"/><path d="M332 554v91m104-91v91" stroke="${colors.accent}" stroke-width="30" stroke-linecap="round"/><path d="M329 644h-18m124 0h19" stroke="${colors.light}" stroke-width="17" stroke-linecap="round"/><path d="M316 469q-62 22-66 74m202-74q62 22 66 74" fill="none" stroke="${colors.accent}" stroke-width="24" stroke-linecap="round"/><path d="M326 454h116q22 0 22 25v72q0 22-22 22H326q-22 0-22-22v-72q0-25 22-25Z" fill="${colors.middle}" stroke="${colors.light}" stroke-width="5"/><rect x="355" y="490" width="58" height="39" rx="8" fill="${colors.background}" stroke="${colors.accent}" stroke-width="3"/><circle cx="372" cy="510" r="5" fill="${colors.secondary}"/><circle cx="396" cy="510" r="5" fill="${colors.accent}"/><path d="M374 453v-34h20v34" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="4"/><rect x="288" y="315" width="192" height="122" rx="${astronaut ? 60 : 35}" fill="${colors.middle}" stroke="${colors.light}" stroke-width="6"/><rect x="311" y="342" width="146" height="67" rx="${astronaut ? 33 : 20}" fill="${colors.background}" stroke="${colors.accent}" stroke-width="4"/><circle cx="352" cy="375" r="9" fill="${colors.accent}"/><circle cx="416" cy="375" r="9" fill="${colors.secondary}"/><path d="M368 392q16 8 32 0" fill="none" stroke="${colors.light}" stroke-width="3" stroke-linecap="round"/>${astronaut ? `<path d="M280 380h-20v48h28m200-48h20v48h-28" fill="none" stroke="${colors.accent}" stroke-width="6"/><circle cx="480" cy="309" r="8" fill="${colors.secondary}"/>` : `<path d="M384 315v-27m-19 0h38" stroke="${colors.accent}" stroke-width="5" stroke-linecap="round"/><circle cx="384" cy="281" r="9" fill="${colors.secondary}"/>`}`;
}

function car(colors) {
  return `<ellipse cx="384" cy="635" rx="233" ry="30" fill="${colors.background}" opacity=".65"/><path d="M190 571q4-31 36-42l83-19 57-67q10-12 27-12h70q19 0 34 13l65 68 53 18q25 9 29 39v35H183Z" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="6"/><path d="m325 510 61-63h67q12 0 23 10l53 53Z" fill="${colors.background}" stroke="${colors.light}" stroke-width="4"/><path d="M401 447v63m-193 66h415" stroke="${colors.accent}" stroke-width="3"/><path d="M196 553h42m325 0h47" stroke="${colors.secondary}" stroke-width="12" stroke-linecap="round"/><circle cx="272" cy="600" r="40" fill="${colors.background}" stroke="${colors.light}" stroke-width="5"/><circle cx="272" cy="600" r="20" fill="${colors.accent}"/><circle cx="555" cy="600" r="40" fill="${colors.background}" stroke="${colors.light}" stroke-width="5"/><circle cx="555" cy="600" r="20" fill="${colors.accent}"/><path d="M194 643h401" stroke="${colors.secondary}" stroke-width="4" opacity=".65"/>`;
}

function dragon(colors) {
  return `<path d="M320 520q-66-93-142-96 37 67 49 104-46 4-71 45 81 31 163-8m126-45q66-93 142-96-37 67-49 104 46 4 71 45-81 31-163-8" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="5"/><path d="M352 534q-9 75 48 101 37 16 73 2 43-17 36-59-11 32-36 28-56-11-69-65" fill="none" stroke="${colors.accent}" stroke-width="14" stroke-linecap="round"/><path d="M353 526q-28-66 13-116 33-38 68-16 43 28 20 68l-24 42-2 45-36 21-42-16Z" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="5"/><path d="M361 427q-31-62 11-97l13 43 30-46 6 49 26-24q18 28 2 65" fill="${colors.secondary}" stroke="${colors.light}" stroke-width="4"/><path d="M381 436q21-23 44-10" stroke="${colors.light}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="412" cy="438" r="5" fill="${colors.light}"/><path d="M354 504q-17 61 12 106m55-103q-2 70 16 100" fill="none" stroke="${colors.accent}" stroke-width="9" stroke-linecap="round"/>`;
}

function bird(colors, butterfly = false) {
  if (butterfly)
    return `<path d="M384 453q-94-166-163-111-32 33 11 87 35 42 112 44-89 1-96 62-7 52 62 41 42-8 74-84 32 76 74 84 69 11 62-41-7-61-96-62 77-2 112-44 43-54 11-87-69-55-163 111Z" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="5"/><path d="M384 425q-55-114-113-73-25 23 6 60 26 29 95 39m12-26q55-114 113-73 25 23-6 60-26 29-95 39" fill="none" stroke="${colors.secondary}" stroke-width="7"/><path d="M384 413v135m0-126q-18-28-32-28m32 28q18-28 32-28" stroke="${colors.light}" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="384" cy="423" r="10" fill="${colors.secondary}"/>`;
  return `<path d="M382 487q-33-84-113-121-40-20-87-14 27 67 122 110l-53 8q29 34 92 36 11 32 41 66 30-34 41-66 63-2 92-36l-53-8q95-43 122-110-47-6-87 14-80 37-113 121Z" fill="${colors.middle}" stroke="${colors.accent}" stroke-width="5"/><path d="M384 488v74m-32-98q32 24 64 0" stroke="${colors.light}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="384" cy="463" r="22" fill="${colors.secondary}"/><path d="M384 462v-31" stroke="${colors.accent}" stroke-width="5"/>`;
}

function abstract(colors) {
  return `<circle cx="384" cy="421" r="158" fill="none" stroke="${colors.accent}" stroke-width="2" opacity=".6"/><circle cx="384" cy="421" r="127" fill="none" stroke="${colors.secondary}" stroke-width="2" opacity=".65"/><path d="M384 270q101 43 101 151t-101 151q-101-43-101-151t101-151Z" fill="${colors.middle}" stroke="${colors.light}" stroke-width="3"/><path d="M384 298q73 38 73 123t-73 123q-73-38-73-123t73-123Z" fill="none" stroke="${colors.accent}" stroke-width="5"/><path d="M274 421h220m-110-110v220" stroke="${colors.secondary}" stroke-width="2" opacity=".8"/><circle cx="384" cy="421" r="42" fill="${colors.accent}"/><circle cx="384" cy="421" r="23" fill="${colors.light}"/><circle cx="542" cy="421" r="8" fill="${colors.secondary}"/><circle cx="226" cy="421" r="8" fill="${colors.light}"/>`;
}

function people(colors, { count = 1, pose = "standing" } = {}) {
  const gap =
    pose === "hugging" && count <= 2
      ? 125
      : count <= 2
        ? 190
        : count <= 4
          ? 145
          : 100;
  const scale = count <= 4 ? 1 : count <= 8 ? 0.72 : 0.56;
  const reach = Math.round(gap / (2 * scale));
  const columns = count <= 6 ? count : 6;
  const rows = Math.ceil(count / columns);
  const rowGap = count <= 6 ? 0 : 210;
  const centerY = rows > 1 ? 420 : 465;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const inRow = Math.min(columns, count - row * columns);
    const x = 384 + (column - (inRow - 1) / 2) * gap;
    const y = centerY + (row - (rows - 1) / 2) * rowGap;
    const color = index % 2 ? colors.secondary : colors.accent;
    const left =
      index > 0 && pose === "holding-hands"
        ? `M-22 2Q-56 23 -${reach} 38`
        : pose === "dancing" || (pose === "waving" && index === 0)
          ? "M-22 2Q-53-25-53-64"
          : pose === "hugging" && index > 0
            ? "M-22 2Q-68 3-80-10"
            : "M-22 2Q-48 20-49 62";
    const right =
      index < count - 1 && pose === "holding-hands"
        ? `M22 2Q56 23 ${reach} 38`
        : pose === "dancing" || (pose === "waving" && index === count - 1)
          ? "M22 2Q53-25 53-64"
          : pose === "hugging" && index < count - 1
            ? "M22 2Q68 3 80-10"
            : "M22 2Q48 20 49 62";
    const legs =
      pose === "sitting"
        ? "M-14 76v29h-41m69-29v29h41"
        : pose === "walking"
          ? "M-13 76l-23 62m49-62 29 62"
          : pose === "dancing"
            ? "M-13 76l-29 59m55-59 29 59"
            : "M-13 76v62m26-62v62";
    const face =
      pose === "talking" && count > 1
        ? index % 2
          ? "M-8-44h8"
          : "M8-44H0"
        : "";
    const speech =
      pose === "talking" && count > 1 && index < 2
        ? `<g data-interaction="talking" transform="translate(${index % 2 ? -48 : 48} -105)"><path d="M-26-15h52q10 0 10 10v14q0 10-10 10H5L-7 29v-10h-19q-10 0-10-10V-5q0-10 10-10Z" fill="${colors.middle}" stroke="${color}" stroke-width="3"/><circle cx="-13" cy="2" r="3" fill="${colors.light}"/><circle cx="0" cy="2" r="3" fill="${colors.light}"/><circle cx="13" cy="2" r="3" fill="${colors.light}"/></g>`
        : "";
    return `<g data-person="${index + 1}" transform="translate(${x} ${y}) scale(${scale})"><ellipse cx="0" cy="151" rx="61" ry="13" fill="${colors.background}" opacity=".62"/><path d="${left}${right}" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="${legs}" fill="none" stroke="${color}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><path d="M-29 2Q0-10 29 2L23 78Q0 87-23 78Z" fill="${colors.middle}" stroke="${color}" stroke-width="4" stroke-linejoin="round"/><circle cx="0" cy="-42" r="28" fill="${colors.middle}" stroke="${colors.light}" stroke-width="4"/><path d="M-10-19Q0-13 10-19" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" opacity=".75"/>${face ? `<path d="${face}" fill="none" stroke="${colors.light}" stroke-width="3" stroke-linecap="round"/>` : ""}${speech}</g>`;
  }).join("");
}

function landscape(subject, random, colors) {
  if (subject === "ocean") return ocean(colors);
  if (subject === "city") return city(random, colors);
  if (subject === "forest" || subject === "tree")
    return trees(colors, subject === "tree" ? 3 : 15);
  if (subject === "mountain") return mountains(colors);
  if (subject === "sunset") return mountains(colors);
  if (subject === "space")
    return `<circle cx="384" cy="421" r="132" fill="url(#planet)"/><ellipse cx="384" cy="421" rx="218" ry="62" transform="rotate(-24 384 421)" fill="none" stroke="${colors.secondary}" stroke-width="12" opacity=".85"/><ellipse cx="384" cy="421" rx="240" ry="72" transform="rotate(-24 384 421)" fill="none" stroke="${colors.light}" stroke-width="2" opacity=".7"/><circle cx="594" cy="265" r="29" fill="${colors.accent}"/><circle cx="206" cy="572" r="16" fill="${colors.secondary}"/>`;
  return "";
}

export function offlineArtwork(
  prompt,
  { width = 768, height = 768, motion = null } = {},
) {
  const value = String(prompt || "abstract illustration");
  const colors = palette(value);
  const random = rng(hash(value));
  const subject = choice(value);
  const peopleSupport =
    subject === "people" ? offlinePeopleSupport(value) : null;
  const night =
    /\b(?:night|dark|midnight|space|galaxy|cosmic|moon|stars?|raat|andhera)\b|رات/i.test(
      value,
    );
  const sky =
    /\b(?:space|galaxy|cosmic|moon|stars?|astronaut|planet|night|raat|aasman)\b|خلا|چاند|ستارہ|کہکشاں|رات/i.test(
      value,
    );
  const scene = subject === "space" || sky || night || subject === "astronaut";
  const main =
    subject === "people" && peopleSupport?.supported
      ? people(colors, peopleSupport)
      : ["cat", "dog", "fox", "lion"].includes(subject)
        ? cat(colors, subject)
        : subject === "flower"
          ? flower(colors)
          : subject === "robot" || subject === "astronaut"
            ? robot(colors, subject === "astronaut")
            : subject === "car"
              ? car(colors)
              : subject === "dragon"
                ? dragon(colors)
                : subject === "bird" || subject === "butterfly"
                  ? bird(colors, subject === "butterfly")
                  : [
                        "mountain",
                        "ocean",
                        "forest",
                        "city",
                        "space",
                        "sunset",
                        "tree",
                      ].includes(subject)
                    ? landscape(subject, random, colors)
                    : abstract(colors);
  const backdrop = [
    "cat",
    "dog",
    "fox",
    "lion",
    "dragon",
    "robot",
    "astronaut",
    "car",
    "flower",
    "butterfly",
    "bird",
    "people",
  ].includes(subject)
    ? /\b(?:ocean|sea|beach|samandar|darya|sahil)\b/i.test(value)
      ? ocean(colors)
      : /\b(?:mountain|hill|pahar|pahaar)\b/i.test(value)
        ? mountains(colors)
        : /\b(?:city|urban|sheher|shahar)\b/i.test(value)
          ? city(random, colors)
          : /\b(?:forest|jungle|jangal)\b/i.test(value)
            ? trees(colors)
            : ""
    : "";
  const isSun = !scene && !["forest", "city"].includes(subject);
  const logo = subject === "logo";
  const quoted = value.match(
    /(?:says?|text|wording|likho|likh)\s*[:=]?\s*["“']([^"”']+)["”']|["“']([^"”']+)["”']/i,
  );
  const label = logo && quoted ? (quoted[1] || quoted[2]).slice(0, 30) : "";
  const subjectScale =
    width / height > 1.15 &&
    [
      "cat",
      "dog",
      "fox",
      "lion",
      "dragon",
      "robot",
      "astronaut",
      "car",
      "flower",
      "butterfly",
      "bird",
    ].includes(subject)
      ? 0.78
      : 1;
  const scaledMain =
    subjectScale === 1
      ? main
      : `<g transform="translate(384 384) scale(${subjectScale}) translate(-384 -384)">${main}</g>`;
  const phase = motion === null ? 0 : motion * Math.PI * 2;
  const movingMain =
    motion === null
      ? scaledMain
      : `<g transform="translate(0 ${(Math.sin(phase) * 10).toFixed(2)}) rotate(${(Math.sin(phase) * 1.5).toFixed(2)} 384 510)">${scaledMain}</g>`;
  const movingSparkles =
    motion === null
      ? ""
      : [0, 1, 2]
          .map((index) => {
            const x = 150 + index * 225 + Math.sin(phase + index) * 18;
            const y = 255 + index * 72 + Math.cos(phase + index) * 17;
            return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(3 + (1 + Math.sin(phase + index)) * 2).toFixed(2)}" fill="${index % 2 ? colors.secondary : colors.light}" opacity="${(0.3 + (1 + Math.sin(phase + index)) * 0.25).toFixed(2)}"/>`;
          })
          .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 768 768" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${colors.background}"/><stop offset=".57" stop-color="${colors.middle}"/><stop offset="1" stop-color="${colors.background}"/></linearGradient><radialGradient id="glow"><stop stop-color="${colors.accent}" stop-opacity=".32"/><stop offset="1" stop-color="${colors.accent}" stop-opacity="0"/></radialGradient><radialGradient id="planet" cx=".29" cy=".22"><stop stop-color="${colors.light}"/><stop offset=".36" stop-color="${colors.accent}"/><stop offset=".78" stop-color="${colors.middle}"/><stop offset="1" stop-color="${colors.background}"/></radialGradient></defs><rect width="768" height="768" fill="url(#bg)"/><circle cx="384" cy="385" r="365" fill="url(#glow)"/>${scene ? stars(random, colors, 95) : ""}${isSun ? `<circle cx="${subject === "sunset" ? 384 : 566}" cy="${subject === "sunset" ? 350 : 245}" r="${subject === "sunset" ? 91 : 61}" fill="${colors.secondary}" opacity=".72"/><circle cx="${subject === "sunset" ? 384 : 566}" cy="${subject === "sunset" ? 350 : 245}" r="${subject === "sunset" ? 108 : 77}" fill="none" stroke="${colors.light}" stroke-width="2" opacity=".36"/>` : ""}<path d="M0 688q164-73 302-21t248 7 218-12v106H0Z" fill="${colors.background}" opacity=".43"/>${backdrop}${movingMain}${movingSparkles}${label ? `<text x="384" y="653" text-anchor="middle" fill="${colors.light}" font-family="sans-serif" font-weight="700" font-size="36" letter-spacing="4">${escape(label)}</text>` : ""}</svg>`;
  return { svg, subject, people: peopleSupport };
}

export async function rasterize(input, { width, height, format = "png" } = {}) {
  const image = sharp(input, {
    limitInputPixels: 64_000_000,
    animated: format === "gif",
  });
  const metadata = await image.metadata();
  if (format === "gif") {
    if (metadata.format !== "gif" || (metadata.pages || 1) < 2)
      throw new Error("The image service did not return an animated GIF.");
    const pageHeight = metadata.pageHeight || metadata.height;
    if (
      !width ||
      !height ||
      (metadata.width === width && pageHeight === height)
    )
      return {
        data: Buffer.isBuffer(input) ? input : Buffer.from(input),
        info: { ...metadata, width: metadata.width, height: pageHeight },
      };
    return image
      .resize(width, height, { fit: "cover" })
      .gif({ loop: 0, delay: metadata.delay, effort: 7 })
      .toBuffer({ resolveWithObject: true })
      .then((output) => ({
        ...output,
        info: { ...output.info, height: output.info.pageHeight || height },
      }));
  }
  if (width && height) image.resize(width, height, { fit: "cover" });
  return image
    .png({ compressionLevel: 8 })
    .toBuffer({ resolveWithObject: true });
}

export async function renderOffline(prompt, dimensions) {
  const artwork = offlineArtwork(prompt, dimensions);
  const output = await rasterize(Buffer.from(artwork.svg));
  return {
    buffer: output.data,
    width: output.info.width,
    height: output.info.height,
    subject: artwork.subject,
    people: artwork.people,
  };
}

export function gifDimensions({ width = 768, height = 768 } = {}) {
  const scale = Math.min(1, 1024 / Math.max(width, height));
  return {
    width: Math.max(64, Math.round(width * scale)),
    height: Math.max(64, Math.round(height * scale)),
  };
}

export async function renderOfflineAnimation(prompt, dimensions) {
  const target = gifDimensions(dimensions);
  const scale = Math.min(1, 512 / Math.max(target.width, target.height));
  const frameWidth = Math.max(64, Math.round(target.width * scale));
  const frameHeight = Math.max(64, Math.round(target.height * scale));
  const count = 8;
  const frames = [];
  let subject, peopleSupport;
  for (let index = 0; index < count; index += 1) {
    const artwork = offlineArtwork(prompt, {
      width: frameWidth,
      height: frameHeight,
      motion: index / count,
    });
    subject = artwork.subject;
    peopleSupport = artwork.people;
    frames.push(
      await sharp(Buffer.from(artwork.svg), { limitInputPixels: 64_000_000 })
        .ensureAlpha()
        .raw()
        .toBuffer(),
    );
  }
  const data = await sharp(Buffer.concat(frames), {
    raw: {
      width: frameWidth,
      height: frameHeight * count,
      channels: 4,
      pageHeight: frameHeight,
    },
    limitInputPixels: 64_000_000,
  })
    .gif({ loop: 0, delay: Array(count).fill(120), effort: 7 })
    .toBuffer();
  const output = await rasterize(data, { ...target, format: "gif" });
  return {
    buffer: output.data,
    width: output.info.width,
    height: output.info.height,
    subject,
    people: peopleSupport,
  };
}
