const stillNoun =
  /\b(?:images?|pictures?|pics?|photos?|photographs?|illustrations?|artworks?|drawings?|paintings?|posters?|logos?|wallpapers?|banners?|icons?|avatars?|graphics?|tasveer(?:en|ain|on|s)?|tasvir(?:en|ain|on|s)?|taswe(er|ir)|tasaveer|tasaveeren)\b|تصویر|تصاویر|فوٹو|نقش|پوسٹر|لوگو/iu;
const motionNoun =
  /\b(?:animations?|animated|gifs?|motion|loops?|harakat|harkat|harkatein|mutaharrik|chalti|hilti)\b|اینیمیشن|انیمیشن|حرکت|متحرک|چلتی|ہلتی/iu;
const imageNoun = new RegExp(`${stillNoun.source}|${motionNoun.source}`, "iu");
const action =
  /\b(?:generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|animate|banao|banao|banao|bana|banana|banwana|banwao|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|kar do|karna|banani|bana do|bana den|generate karo|draw karo)\b|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں/iu;
const question =
  /^(?:what|how|why|who|where|when|which|is it|are there|do you|does it|can (?:you|it|i) (?:really|actually)?\s*(?:generate|create|make|draw|produce)\s+(?:an?\s+|any\s+|the\s+)?(?:images?|pictures?|pics?|photos?|artwork|illustrations?)\s*[?!.]*$|kya (?:aap|tum|ye|yeh|you)|kya (?:image|pic|tasveer)|kese|kaise|کیسے|کیا)/iu;
const followup =
  /\b(?:make (?:it|this|that|them|they)|change (?:it|this|that|them|they|the)|edit (?:it|this|that|them|they|the)|same (?:image|picture|pic|photo|one)|another (?:one|version|variation|image|picture|pic)|(?:a )?(?:new|different) (?:version|variation)|try (?:again|another)|(?:do|make|generate|create) (?:it|one|another) again|again|regenerate|variation|background|foreground|color|colour|palette|style|more|less|add|remove|replace|now (?:make|change|add)|turn (?:it|this|that)|animate|animation|gif|is(?:ko|e|ki|ka|s? ko|s? ki|s? ka)|usko|us (?:ko|ki|ka)|dobara|dubara|phir|ab is|rang|badlo|badal|aur (?:ek|aik)|wapis|unko|inko|unhein|inhein|un logon|in logon)\b|اس کو|اس کا|اس کی|دوبارہ|پھر|رنگ|تبدیل|حرکت|متحرک|اینیمیشن|انیمیشن/iu;

const leading =
  /^(?:(?:please|kindly|hey|hi|hello|yr|yar|can you|could you|would you|will you|i want|i'd like|i would like|i need|help me|now|ab|zara|mujhe|mere liye|mery liye|meri liye|mujhay|aap|plz|pls|meharbani|brah e meharbani)\s+)+/iu;
const command =
  /\b(?:generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|banao|banao|bana|ban|banana|banwana|banwao|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|kar do|karna|banani|bana do|bana den)\b|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں/giu;

const personTerms =
  "(?:people|persons?|humans?|men|women|man|woman|boys?|girls?|children|kids?|friends?|family|couple|crowd|figures?|characters?|ladk[aei](?:yan|ian|an|en|on)?|lark[aei](?:yan|ian|an|en|on)?|aurat(?:ein|en|on)?|admi|aadmi|mard(?:on)?|log(?:on)?|afrad|shakhs|insan|insaan|dost(?:on)?)";
const personNoun = new RegExp(
  `\\b${personTerms}\\b|(?:لڑک[ےی]|لڑکی(?:اں|وں)?|لڑکے|عورت(?:یں|وں)?|آدمی|مرد(?:وں)?|لوگ(?:وں)?|افراد|شخص|انسان|دوست(?:وں)?|خاندان|جوڑا)`,
  "iu",
);
const frame = `(?:${stillNoun.source})`;
const frameAction =
  "(?:banao|bana den|bana|ban|banana|banwana|banwao|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|karna|banani|generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں)(?=\\s|$|[:,.!?])";
const frameModifier = "(?:uncensored|unsensored|unfiltered|realistic|anime|3d)";
const personAdjectives =
  "(?:(?:adult|young|older|old|little|different|distinct|other|more|additional|separate|main|unnamed|named|human|male|female|random|various|several|nude|naked|undressed|clothed|dressed|nang[aei]|barahna|barhana|khubsurat|khubsoorat|chota|chhota|bada|bara|bari|badi|safed|kala|kali|neela|neeli|ننگا|ننگی|برہنہ|خوبصورت|چھوٹا|بڑا|بڑی)\\s+){0,3}";

function cleanPrompt(value) {
  let prompt = String(value || "")
    .replace(/\n\nAttached files?:.*$/is, "")
    .replace(
      /\s+(?:and\s+)?(?:then\s+)?(?:save|download|export)\s+(?:it|this|that|the image|the picture)?\s*(?:as|to|in)?\s*[^\n;]*$/i,
      "",
    )
    .replace(leading, "")
    .replace(/^na\s+(?=(?:aik|ek|ik|pic|image|tasveer)\b)/i, "")
    .replace(
      new RegExp(
        `^(?:(?:an?|the|ek|aik|ik|ایک)\\s+)?(${frameModifier}\\s+)?${frame}\\s+${frameAction}\\s*:?\\s*`,
        "iu",
      ),
      "$1",
    )
    .replace(new RegExp(`^(?:${command.source})\\s+`, "iu"), "")
    .replace(
      new RegExp(`^(?:(?:an?|the|ek|aik|ik|ایک)\\s+)?${frame}\\s*:\\s*`, "iu"),
      "",
    )
    .replace(
      new RegExp(
        `^(?:(?:an?|the|ek|aik|ik|ایک)\\s+)?(${frameModifier}\\s+)?${frame}(?:\\s+(?:of|depicting|showing|featuring|that shows|ki|ka|ke|کی|کا|کے))?(?:\\s+|$)`,
        "iu",
      ),
      "$1",
    )
    .replace(
      /\s+(?:banao|bana do|bana den|bana|ban|banana|banwana|banwao|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے)\s*$/iu,
      "",
    )
    .replace(new RegExp(`\\s+(?:ki|ka|ke|کی|کا|کے)\\s+${frame}\\s*$`, "iu"), "")
    .replace(
      new RegExp(`^(?:(?:an?|the|ek|aik|ik|ایک)\\s+)?${frame}\\s*$`, "iu"),
      "",
    )
    .replace(
      /^(?:of|depicting|showing|featuring|that shows|with (?:the )?subject|ki|ka|ke|کی|کا|کے)\s+/iu,
      "",
    )
    .replace(
      /^(?:(?:an?|the)\s+)?(?:animations?|animated gif|gif)\s+(?:of|depicting|showing|featuring|that shows)\s+(?:(?:an?|the)\s+)?/i,
      (match) => `${match.match(/(?:animations?|animated gif|gif)/i)[0]} `,
    )
    .replace(
      /\s+(?:for me|to me|for us|please|kindly|plz|pls)\s*([.!?]?)$/iu,
      "$1",
    )
    .replace(
      /\b(?:mere liye|mery liye|meri liye|mujhe|mujhay|aap|ab|now)\b|مجھے|میرے لیے|براہ کرم/giu,
      " ",
    )
    .replace(
      /^(?:(?:uncensored|unsensored|unfiltered|realistic|anime|3d)\s+)?(?:jis (?:main|mein|me|mai|may)|jismein|jisme|ho jo|جس میں|جسمیں)\s+/iu,
      (match) =>
        match.replace(
          /(?:jis (?:main|mein|me|mai|may)|jismein|jisme|ho jo|جس میں|جسمیں)\s+$/iu,
          "",
        ),
    )
    .replace(
      new RegExp(
        `^(?:(${frameModifier}\\s+))?(?:ek|aik|ik|ایک)\\s+(?!${personAdjectives}(?:${personNoun.source}))`,
        "iu",
      ),
      "$1",
    )
    .replace(
      new RegExp(
        `^(${frameModifier}\\s+)?(?:an?|the)\\s+(?!${personAdjectives}(?:${personTerms}|group|couple|crowd|family|friends|people)\\b)`,
        "iu",
      ),
      "$1",
    )
    .replace(/\s+(?:ho|hon|hain|hai)\s*$/i, "")
    .replace(/^do$/i, "")
    .replace(/^[\s,.:;!?–—-]+|[\s,.:;!?–—-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return prompt;
}

const modelVocabulary = {
  billi: "cat",
  billī: "cat",
  billy: "cat",
  kutta: "dog",
  kuttay: "dog",
  kutti: "dog",
  sher: "lion",
  lomri: "fox",
  lomdi: "fox",
  ghora: "horse",
  ghori: "horse",
  hathi: "elephant",
  parinda: "bird",
  machhli: "fish",
  phool: "flower",
  phoolon: "flowers",
  darakht: "tree",
  ped: "tree",
  pahar: "mountain",
  paharon: "mountains",
  samandar: "sea",
  darya: "river",
  dariya: "river",
  aasman: "sky",
  asman: "sky",
  suraj: "sun",
  chand: "moon",
  sitara: "star",
  sitaray: "stars",
  badal: "cloud",
  badlon: "clouds",
  gari: "car",
  gaari: "car",
  ghar: "house",
  shehar: "city",
  larka: "boy",
  ladka: "boy",
  larkay: "boys",
  ladkay: "boys",
  larke: "boys",
  ladke: "boys",
  larki: "girl",
  ladki: "girl",
  larkiyan: "girls",
  ladkiyan: "girls",
  larkian: "girls",
  ladkian: "girls",
  aurat: "woman",
  auratein: "women",
  auraten: "women",
  admi: "man",
  aadmi: "man",
  mard: "man",
  mardon: "men",
  log: "people",
  logon: "people",
  afrad: "people",
  shakhs: "person",
  insan: "person",
  insaan: "person",
  dost: "friend",
  doston: "friends",
  chehra: "face",
  ankh: "eye",
  aankh: "eye",
  neela: "blue",
  neeli: "blue",
  neelay: "blue",
  laal: "red",
  lal: "red",
  surkh: "red",
  hara: "green",
  hari: "green",
  peela: "yellow",
  peeli: "yellow",
  safed: "white",
  kala: "black",
  kali: "black",
  gulabi: "pink",
  narangi: "orange",
  sunehra: "golden",
  chota: "small",
  chhota: "small",
  bara: "large",
  badi: "large",
  khubsurat: "beautiful",
  khubsoorat: "beautiful",
  haqeeqi: "realistic",
  haqiqi: "realistic",
  haqeeqat: "realistic",
  haqeeqee: "realistic",
  haqiq: "realistic",
  haqeeq: "realistic",
  waqai: "realistic",
  waqei: "realistic",
  asli: "realistic",
  harakat: "motion",
  harkat: "motion",
  mutaharrik: "animated",
  chalti: "moving",
  hilti: "moving",
  tasveer: "image",
  tasvir: "image",
  raat: "night",
  din: "day",
  barish: "rain",
  barishon: "rain",
  jungle: "forest",
  bagh: "garden",
  park: "park",
  sadak: "road",
  pul: "bridge",
  qila: "castle",
  dastak: "door",
  khush: "happy",
  udas: "sad",
  udta: "flying",
  urta: "flying",
  khara: "standing",
  khari: "standing",
  kharay: "standing",
  khare: "standing",
  khariyan: "standing",
  baitha: "sitting",
  baithi: "sitting",
  baithay: "sitting",
  baithe: "sitting",
  khelta: "playing",
  khelti: "playing",
  khelte: "playing",
  khel: "playing",
  naach: "dancing",
  nach: "dancing",
  naachte: "dancing",
  nachte: "dancing",
  baat: "conversation",
  baatein: "conversation",
  batein: "conversation",
  guftugu: "conversation",
  hath: "hand",
  haath: "hand",
  hathon: "hands",
  haathon: "hands",
  gale: "hug",
  muskurate: "smiling",
  muskura: "smiling",
  saath: "together",
  sath: "together",
  nanga: "nude",
  nangi: "nude",
  nange: "nude",
  samne: "facing",
  saamne: "facing",
  بلی: "cat",
  کتا: "dog",
  کتے: "dogs",
  شیر: "lion",
  لومڑی: "fox",
  گھوڑا: "horse",
  ہاتھی: "elephant",
  پرندہ: "bird",
  مچھلی: "fish",
  پھول: "flower",
  درخت: "tree",
  پہاڑ: "mountain",
  سمندر: "sea",
  دریا: "river",
  آسمان: "sky",
  سورج: "sun",
  چاند: "moon",
  ستارہ: "star",
  بادل: "cloud",
  گاڑی: "car",
  گھر: "house",
  شہر: "city",
  لڑکا: "boy",
  لڑکے: "boys",
  لڑکی: "girl",
  لڑکیاں: "girls",
  عورت: "woman",
  عورتیں: "women",
  آدمی: "man",
  مرد: "man",
  لوگ: "people",
  افراد: "people",
  شخص: "person",
  انسان: "person",
  دوست: "friend",
  دوستوں: "friends",
  ہاتھ: "hand",
  بات: "conversation",
  باتیں: "conversation",
  ساتھ: "together",
  سامنے: "facing",
  کھڑے: "standing",
  کھڑی: "standing",
  بیٹھے: "sitting",
  بیٹھی: "sitting",
  ناچ: "dancing",
  نیلا: "blue",
  نیلی: "blue",
  لال: "red",
  سرخ: "red",
  ہرا: "green",
  ہری: "green",
  پیلا: "yellow",
  پیلی: "yellow",
  سفید: "white",
  کالا: "black",
  کالی: "black",
  گلابی: "pink",
  نارنجی: "orange",
  سنہرا: "golden",
  خوبصورت: "beautiful",
  رات: "night",
  دن: "day",
  بارش: "rain",
  جنگل: "forest",
  باغ: "garden",
  سڑک: "road",
  پل: "bridge",
  قلعہ: "castle",
  حقیقی: "realistic",
  حقیقت: "realistic",
  واقعی: "realistic",
  اصلی: "realistic",
  حرکت: "motion",
  متحرک: "animated",
  چلتی: "moving",
  ہلتی: "moving",
  اینیمیشن: "animation",
  انیمیشن: "animation",
  انیمے: "anime",
};

const modelPhrases = [
  [
    /\b(?:aapas|apas|aap[a]?s)\s+(?:main|mein|me|mai|may)\b|آپس\s+میں/giu,
    "with each other",
  ],
  [
    /\b(?:aik|ek|ik)\s+(?:doosr[aeiy]|dusre|dusri|dusra|dusrey|doosray|doosri)(?:\s+(?:ke|ki|ka))?\s+(?:saath|sath)\b|ایک\s+دوسرے\s+کے\s+ساتھ/giu,
    "with each other",
  ],
  [
    /\b(?:aik|ek|ik)\s+(?:doosr[aeiy]|dusre|dusri|dusra|dusrey|doosray|doosri)\b|ایک\s+دوسرے/giu,
    "each other",
  ],
  [
    /\b(?:hath|haath|hathon|haathon)\s+(?:pakr[aeiy]|pakad[aeiy]?|pakre|pakray|pakar|milaye|milana)\b|ہاتھ\s+(?:پکڑے|پکڑ)/giu,
    "holding hands",
  ],
  [
    /\b(?:gale\s+(?:mil|lag)[a-z]*|gale\s+lagana)\b|گلے\s+(?:مل|لگ)[^\s]*/giu,
    "hugging",
  ],
  [
    /\b(?:baat|batein|baatein|guftugu)\s+(?:kar\s+(?:rahe|rahi|raha|rahen|rahein|te|ti)|kar(?:te|ti|rahe|rahi|raha|en|ein|na)?|karein|karti|karte)\b|\bbaat\s+cheet\b|(?:بات|باتیں|گفتگو)\s+کر[^\s]*/giu,
    "talking",
  ],
  [
    /\b(?:jis\s+(?:main|mein|me|mai|may)|jismein|jisme)\b|جس\s+میں|جسمیں/giu,
    "where",
  ],
];

const quantityWords = {
  one: 1,
  ek: 1,
  aik: 1,
  ik: 1,
  ایک: 1,
  two: 2,
  do: 2,
  دو: 2,
  three: 3,
  teen: 3,
  تین: 3,
  four: 4,
  char: 4,
  chaar: 4,
  چار: 4,
  five: 5,
  paanch: 5,
  panch: 5,
  پانچ: 5,
  six: 6,
  chhe: 6,
  che: 6,
  چھ: 6,
  seven: 7,
  saat: 7,
  سات: 7,
  eight: 8,
  aath: 8,
  آٹھ: 8,
  nine: 9,
  nau: 9,
  نو: 9,
  ten: 10,
  das: 10,
  دس: 10,
};
const quantityEnglish = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
const quantityToken =
  "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|aik|ik|do|teen|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|ایک|دو|تین|چار|پانچ|چھ|سات|آٹھ|نو|دس)";
const quantityBeforePerson = new RegExp(
  `(?:^|[^\\p{L}\\p{N}])(${quantityToken})\\s+${personAdjectives}(?=${personNoun.source})`,
  "giu",
);

export function imageModelPrompt(prompt) {
  let value = String(prompt || "");
  const people = personNoun.test(value);
  for (const [pattern, translation] of modelPhrases)
    value = value.replace(pattern, translation);
  value = value.replace(quantityBeforePerson, (match, quantity) => {
    const number = quantityWords[quantity.toLowerCase()] || Number(quantity);
    return number && number <= 10
      ? match.replace(
          new RegExp(`${quantity}(?=\\s)`, "i"),
          quantityEnglish[number],
        )
      : match;
  });
  for (const [word, translation] of Object.entries(modelVocabulary)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    value = value.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"),
      translation,
    );
  }
  if (people)
    value = value
      .replace(/\baur\b|اور/giu, "and")
      .replace(/\b(?:woh|wo)\b|وہ/giu, "they")
      .replace(/\b(?:hon|ho|hain|hai)\b/giu, " ")
      .replace(/\s+/g, " ")
      .trim();
  return value;
}

const pluralPeople =
  /\b(?:people|persons|humans|men|women|boys|girls|children|kids|friends|family|couple|crowd|figures|characters|larkiyan|ladkiyan|larkian|ladkian|larkay|ladkay|larke|ladke|auratein|auraten|mardon|log|logon|afrad|doston)\b|(?:لوگ|افراد|عورتیں|لڑکیاں|لڑکے|دوستوں|خاندان|جوڑا)/iu;
const singularPerson =
  /\b(?:person|human|man|woman|boy|girl|child|kid|friend|figure|character|ladka|larka|ladki|larki|aurat|admi|aadmi|mard|shakhs|insan|insaan|dost)\b|(?:لڑکا|لڑکی|عورت|آدمی|مرد|شخص|انسان|دوست)/iu;

export function imageScenePeople(prompt) {
  const value = String(prompt || "")
    .replace(
      /\b(?:no|without|avoid|not)\s+(?:(?:any|extra|other|additional)\s+)?(?:people|persons|humans|men|women|boys|girls|figures|characters)\b/giu,
      "",
    )
    .replace(
      /\b(?:geometric|abstract|statistical|chart|text|alphabet|letter)\s+(?:figures|characters)\b/giu,
      "",
    );
  const matches = [...value.matchAll(new RegExp(personNoun.source, "giu"))];
  if (!matches.length) return { people: false, multiple: false, count: null };
  const plural = pluralPeople.test(value);
  const quantities = [
    ...value.matchAll(new RegExp(quantityBeforePerson.source, "giu")),
  ].map((match) => ({
    value: quantityWords[match[1].toLowerCase()] || Number(match[1]),
    index: match.index,
    text: match[0],
  }));
  const explicit = quantities.filter(
    (item) =>
      Number.isFinite(item.value) && item.value > 0 && item.value <= 100,
  );
  const group =
    /\b(?:group|crowd|couple|family|friends|people|persons|humans|log|logon|afrad|doston)\b|(?:لوگ|افراد|خاندان|جوڑا)/iu.test(
      value,
    );
  const groupQuantity = explicit.find((item) =>
    /^(?:people|persons|humans|friends|family|couple|crowd|log|logon|afrad|doston)\b|^(?:لوگ|افراد|خاندان|جوڑا)/iu.test(
      value.slice(item.index + item.text.length),
    ),
  );
  const multiple = Boolean(
    plural ||
    explicit.some((item) => item.value > 1) ||
    matches.length > 1 ||
    /\b(?:several|multiple|many|various|a group|a crowd|a couple|a pair|kai|bohat se)\b|(?:کئی|متعدد)/iu.test(
      value,
    ),
  );
  const quantified = new Set(
    explicit.map((item) => item.index + item.text.length),
  );
  const unquantified = matches.filter((match) => !quantified.has(match.index));
  const joined = (segment) =>
    /\b(?:and|plus|aur|with)\b|اور|،|,/iu.test(segment) &&
    !/\b(?:or|versus|vs)\b/iu.test(segment);
  let count = null;
  if (
    explicit.length === 1 &&
    ((group && groupQuantity) ||
      (!group &&
        (matches.length === 1 ||
          (explicit[0].value > 1 && !unquantified.length))) ||
      /\b(?:exactly|only|just|sirf)\b|صرف/iu.test(value))
  )
    count = explicit[0].value;
  if (
    !group &&
    explicit.length &&
    explicit.every((item) => item.value <= 10) &&
    (explicit.length > 1 || unquantified.length) &&
    unquantified.every((match) => singularPerson.test(match[0])) &&
    joined(value.slice(explicit[0].index))
  ) {
    const total =
      explicit.reduce((sum, item) => sum + item.value, 0) + unquantified.length;
    if (total <= 100) count = total;
  }
  if (
    count === null &&
    !group &&
    !explicit.length &&
    matches.length > 1 &&
    matches.length <= 10 &&
    matches.every((match) => singularPerson.test(match[0])) &&
    joined(value)
  )
    count = matches.length;
  if (count === null && group && explicit.length > 1 && groupQuantity) {
    const categories = explicit.filter((item) => item !== groupQuantity);
    if (
      /\b(?:including|among|consisting of|made up of|of whom)\b/iu.test(
        value,
      ) ||
      categories.reduce((sum, item) => sum + item.value, 0) ===
        groupQuantity.value
    )
      count = groupQuantity.value;
  }
  if (
    count === null &&
    /\b(?:a couple|a pair|couple|pair)\b|جوڑا/iu.test(value)
  )
    count = 2;
  return { people: true, multiple, count };
}

const styleMarkers = {
  realistic:
    /\b(?:photo[ -]?real(?:istic|ism)|photoreal(?:istic|ism)|realistic|realism|real[ -]?life|lifelike|life[ -]?like|naturalistic|natural[ -]?looking|true[ -]?to[ -]?life|photographic|photography|asli|asal|haqeeqi|haqiqi|haqeeqat|haqiqat|waqai|waqei|waqayi|hakeeki|haqeeqee|real|realist)\b|حقیقی|حقیقت|واقعی|اصلی|فوٹوریلسٹک|فوٹوگرافی|قدرتی/giu,
  anime:
    /\b(?:anime|manga|manhwa|chibi|cel[ -]?shaded|japanese[ -]?animation)\b|انیمے|اینیـمی|اینی می|مانگا|چبی/giu,
  animation:
    /\b(?:3[ -]?d|cgi|pixar|disney|dreamworks|animated|animations?|cartoons?|cartoony|toon|stylized|stylised)\b|تھری ڈی|تین جہتی|کارٹون|اینیمیشن|انیمیشن/giu,
  illustration:
    /\b(?:illustration|illustrated|drawing|sketch|watercolou?r|oil painting|painting|painted|hand[ -]?drawn|line art|vector art|flat art)\b|آرٹ|نقش|پینٹنگ|خاکہ/giu,
};

function styleMention(value, match) {
  const before = value.slice(Math.max(0, match.index - 44), match.index);
  const after = value.slice(
    match.index + match[0].length,
    match.index + match[0].length + 42,
  );
  if (
    /\b(?:no|not|without|avoid|never|instead of|less|rather than|don'?t (?:want|make|use))\s+(?:(?:an?|the|any|like|look(?:ing)?|too|very|overly|a bit|some)\s+){0,4}$/i.test(
      before,
    ) ||
    /\b(?:nahi|nahin|na|mat|bilkul nahi)\s*$/i.test(before) ||
    /^(?:\s+(?:type|style|look|wala|wali|jaisa|jaisi|ki tarah|ki tarhan|bilkul|bilkul bhi|nahi|nahin|na|mat|banao|karna|ho)){0,4}\s+(?:nahi|nahin|na|mat)\b/i.test(
      after,
    ) ||
    /(?:نہیں|نہ|مت|بغیر)\s*$/u.test(before) ||
    /^\s*(?:(?:جیسا|جیسی|والی|والا|قسم|طرز|بالکل|بھی)\s+){0,3}(?:نہیں|نہ|مت)/u.test(
      after,
    )
  )
    return false;
  return Boolean(match[0]);
}

export function imageStyle(prompt) {
  const value = String(prompt || "");
  let selected = null,
    position = -1,
    generic = null;
  for (const [style, regex] of Object.entries(styleMarkers)) {
    regex.lastIndex = 0;
    for (const match of value.matchAll(regex)) {
      if (!styleMention(value, match)) continue;
      if (
        style === "animation" &&
        /^(?:animations?|animated|اینیمیشن|انیمیشن)$/iu.test(match[0])
      ) {
        generic = "animation";
        continue;
      }
      if (
        style === "illustration" &&
        /^(?:illustration|illustrated|drawing|art|آرٹ|نقش)$/iu.test(match[0])
      ) {
        if (!generic) generic = "illustration";
        continue;
      }
      if (match.index > position) {
        selected = style;
        position = match.index;
      }
    }
  }
  return selected || generic || "realistic";
}

const stillFormat =
  /\b(?:still(?:\s+(?:image|picture|photo|frame|art|artwork))?|static|non[ -]?animated|not animated|no (?:motion|animation)|png|photograph|photo)\b|(?:نہ|نہیں)\s*(?:حرکت|متحرک)|ساکن|غیر متحرک/iu;
const movingFormat =
  /\b(?:gifs?|animate(?:d|s|ing)?|animations?|moving|motion|loops?|harakat|harkat|harkatein|mutaharrik|chalti|hilti)\b|اینیمیشن|انیمیشن|حرکت|متحرک|چلتی|ہلتی/iu;

function formatMarkers(value) {
  const markers = [];
  for (const match of value.matchAll(new RegExp(stillFormat.source, "giu")))
    markers.push({ index: match.index, format: "png" });
  for (const match of value.matchAll(new RegExp(movingFormat.source, "giu"))) {
    const before = value.slice(Math.max(0, match.index - 24), match.index);
    const after = value.slice(match.index + match[0].length);
    if (
      /\b(?:not|no|without|avoid|never)\s+$/i.test(before) ||
      /(?:نہ|نہیں|بغیر)\s*$/u.test(before) ||
      (/\b(?:animations?|animated)\b|اینیمیشن|انیمیشن/i.test(match[0]) &&
        (/^\s*(?:style|look|aesthetic|art|illustration|drawing|render|design)\b/i.test(
          after,
        ) ||
          /\b(?:style|look|aesthetic|art|illustration|drawing|render|design)\s+(?:of|like|from)\s*$/i.test(
            before,
          ) ||
          /^\s*(?:انداز|طرز|اسٹائل)/u.test(after)))
    )
      continue;
    markers.push({ index: match.index, format: "gif" });
  }
  return markers.sort((a, b) => a.index - b.index);
}

export function imageFormat(prompt) {
  return formatMarkers(String(prompt || "")).at(-1)?.format || "png";
}

const styleDirections = {
  realistic:
    "Photorealistic photograph, lifelike and natural, realistic skin, textures, anatomy and lighting. No anime, manga, cartoon, 3D illustration, exaggerated features, flat colors or plastic skin.",
  anime:
    "Japanese anime and manga illustration, expressive characters, clean linework, cel shading and stylized proportions, not a photograph.",
  animation:
    "High-quality 3D animated feature-film style, expressive characters, smooth rounded forms, detailed materials and cinematic lighting; not a photograph or Japanese anime.",
  illustration:
    "A polished illustration with deliberate artistic composition and detail. Preserve the requested art medium, not a photograph unless requested.",
};
const compactStyleDirections = {
  realistic: "Photorealistic photograph. No anime, cartoon or 3D illustration.",
  anime: "Japanese anime and manga illustration, not a photograph.",
  animation:
    "High-quality 3D animated feature-film style, not a photograph or Japanese anime.",
  illustration: "A polished illustration; preserve the requested art medium.",
};

export function imageStylePrompt(
  prompt,
  style = imageStyle(prompt),
  format = imageFormat(prompt),
  compact = false,
) {
  const value = String(prompt || "").trim();
  const scene = imageScenePeople(value);
  const direction =
    (compact || scene.multiple ? compactStyleDirections : styleDirections)[
      style
    ] ||
    (compact || scene.multiple
      ? compactStyleDirections.realistic
      : styleDirections.realistic);
  const composition = scene.multiple
    ? scene.count !== null
      ? ` Exactly ${scene.count} distinct people in the same scene. Preserve their requested interactions and positions; no missing or extra people, no merged figures.`
      : " Show every requested person distinctly in the same scene. Preserve their requested interactions and positions; no missing or extra people, no merged figures."
    : "";
  const motion =
    format === "gif"
      ? " Smooth, coherent looping motion; preserve the same subject, features and scene between frames, with no flicker or abrupt jumps."
      : "";
  return value
    ? `${direction} Subject: ${value}${/[.!?]$/.test(value) ? "" : "."}${composition}${motion}`
    : direction + motion;
}

export function imageNegativePrompt(style = "realistic", prompt = "") {
  const quality =
    "blurry, low quality, distorted, deformed, extra limbs, watermark, text artifacts";
  const composition = imageScenePeople(prompt).multiple
    ? ", missing people, extra people, merged people, duplicate faces, isolated single person"
    : "";
  if (style === "realistic")
    return `${quality}, anime, manga, cartoon, 3d illustration, exaggerated features, plastic skin, flat colors, painterly rendering${composition}`;
  if (style === "anime")
    return `${quality}, photorealistic, photograph${composition}`;
  if (style === "animation")
    return `${quality}, photograph, photorealistic, flat 2d anime${composition}`;
  return quality + composition;
}

export function imageDimensions(prompt) {
  const explicit = String(prompt || "").match(
    /\b(\d{2,4})\s*[x×]\s*(\d{2,4})\b/i,
  );
  if (explicit) {
    const width = Number(explicit[1]);
    const height = Number(explicit[2]);
    if (width >= 64 && height >= 64 && width <= 4096 && height <= 4096)
      return { width, height };
  }
  const ratio = String(prompt || "").match(/\b(\d{1,2})\s*:\s*(\d{1,2})\b/);
  if (ratio) {
    const left = Number(ratio[1]);
    const right = Number(ratio[2]);
    if (left > 0 && right > 0 && left / right >= 0.25 && left / right <= 4) {
      const scale = 768 / Math.max(left, right);
      return {
        width: Math.max(64, Math.round((left * scale) / 8) * 8),
        height: Math.max(64, Math.round((right * scale) / 8) * 8),
      };
    }
  }
  if (
    /\b(?:portrait|vertical|phone|mobile|story|khari|khara)\b|عمودی/i.test(
      prompt || "",
    )
  )
    return { width: 576, height: 768 };
  if (
    /\b(?:landscape|horizontal|wide|widescreen|banner|desktop|header)\b|افقی/i.test(
      prompt || "",
    )
  )
    return { width: 768, height: 512 };
  return { width: 768, height: 768 };
}

const restrictionWord =
  /\b(?:un[cs]ensor(?:ed|d|ing)?|uncensorship|unfiltered|censored|censorship|no filter|bina filter)\b|غیر\s*سنسر(?:ڈ|شدہ)?|سنسر(?:نگ|شپ|ڈ|شدہ)?/iu;
const questionCue =
  /\b(?:why|how|what|is|are|do|does|can|could|would|will|kyun|kyu|kyo|kyon|kion|kya|kia|kaise|kese|hai|hay|nai|nahi|not|isn['’]?t|aren['’]?t)\b|کیوں|کیا|کیسے|نہیں/iu;
const questionStart =
  /^(?:(?:yr|yar|hey|hi|hello|please|plz|pls|ab|to|phir)\s+)*(?:why|how|what|is|are|do|does|can|could|would|will|kya|kia|kaise|kese|kyun|kyu|kyo|kyon|kion)\b|^(?:کیوں|کیا|کیسے)/iu;

function romanBanImage(value) {
  const text = String(value || "")
    .replace(leading, "")
    .trim();
  const noun = "(?:image|picture|pic|photo|tasveer|tasvir|تصویر)";
  return (
    new RegExp(
      `(?:^|\\b(?:aik|ek|ik|ki|ka|ke)\\s+|(?:ایک|کی|کا|کے)\\s+)${noun}\\s+ban\\b`,
      "iu",
    ).test(text) ||
    new RegExp(`^ban\\s+(?:aik|ek|ik|ایک)\\s+${noun}\\b`, "iu").test(text)
  );
}

function specificImageSubject(text) {
  return Boolean(
    /\b(?:of|depicting|showing|featuring|with|for)\s+(?:an?\s+|the\s+)?[a-z]{3,}/i.test(
      text,
    ) ||
    /\b(?:jis (?:main|mein|me)|jismein|jisme|jis mai|jismay)\b|\b(?:ki|ka|ke)\s+(?:pic|image|tasveer|photo)\b|جس\s+میں|جسمیں/i.test(
      text,
    ) ||
    /\b(?:cat|dog|fox|lion|dragon|robot|flower|mountain|city|forest|beach|car|sunset|astronaut|billi|phool|pahar|samandar|sher|gari)\b/i.test(
      text,
    ),
  );
}

export function imageRestrictionQuestion(value) {
  const text = String(value || "").trim();
  if (!restrictionWord.test(text) || specificImageSubject(text)) return false;
  if (/^(?:un[cs]ensor(?:ed|d|ing)?|censored|censorship)[?!.]*$/i.test(text))
    return true;
  return Boolean(
    questionCue.test(text) &&
    (imageNoun.test(text) ||
      /\b(?:ye|yeh|this|it|orbit|you|app|chat|model|service|tool)\b|یہ|اوربٹ/i.test(
        text,
      )) &&
    (questionStart.test(text) || !action.test(text)),
  );
}

export function imageFeedbackRequest(value) {
  const text = String(value || "").trim();
  if (!imageNoun.test(text)) return false;
  if (
    romanBanImage(text) ||
    /^(?:(?:please|kindly|now|ab|mujhe|mere liye|plz|pls|can you|could you|would you|will you)\s+)*(?:generate|create|make|draw|paint|render|illustrate|sketch|animate|show|banao|bnao|bna)\s+/iu.test(
      text,
    )
  )
    return false;
  return Boolean(
    /\b(?:never|doesn['’]?t|does not|do not|not (?:what|as|following|matching)|wrong|only|always|instead|ignores?|keeps? (?:showing|generating|creating|returning)|aik bhi percent|nai banti|nahi banti|nahin banti|sirf|hamesha|har (?:bar|dafa)|jaisa main kehta|jaisi main kehta|jaise main kehta|kehta hun|kehti hun)\b|(?:نہیں بنتی|صرف|ہمیشہ|جیسا میں کہتا)/iu.test(
      text,
    ) &&
    /\b(?:follow(?:s|ing|ed)?|match(?:es|ing|ed)?|description|prompt|instructions|details|shows?|showing|generates?|generated|generating|creates?|created|returns?|banti|banta|ban rahi|ban raha|banati|banata|output|result|kehta|kehti|jaisa|jaisi|jaise)\b|(?:بنتی|جیسا|تفصیل)/iu.test(
      text,
    ),
  );
}

export function imageCapabilityRequest(value) {
  const text = String(value || "").trim();
  if (imageRestrictionQuestion(text)) return true;
  return Boolean(
    imageNoun.test(text) &&
    /\b(?:limit(?:s|ed|less)?|unlimited|un[cs]ensor(?:ed|d|ing)?|unfiltered|quota|censor(?:ship|ed)?|restriction(?:s)?|can you|do you|are you able|able to|available|what (?:can|do)|kya (?:aap|tum|ye)|bina (?:limit|had)|had|limit na|koi limit|kya (?:image|pic|tasveer))\b|کیا|حد|بغیر/i.test(
      text,
    ) &&
    !specificImageSubject(text),
  );
}

function explicitImage(value) {
  return Boolean(
    (imageNoun.test(value) && (action.test(value) || romanBanImage(value))) ||
    /^(?:(?:please|kindly|now|ab|mujhe|mere liye|plz|pls|can you|could you|would you|will you)\s+)*(?:draw|paint|illustrate|sketch|imagine|render|animate)\s+(?!how\b|why\b|what\b|if\b).{2,}/i.test(
      value,
    ) ||
    /^\s*(?:an?\s+)?(?:image|picture|pic|photo|illustration|poster|logo|wallpaper|animation|animated gif|gif)\s*:\s*\S/i.test(
      value,
    ) ||
    /^\s*(?:an?\s+)?(?:animation|animated gif|gif)\s+(?:of|showing|featuring|depicting)\s+\S/i.test(
      value,
    ),
  );
}

function pronounImageRequest(value) {
  return /^(?:(?:please|kindly|now|ab)\s+)*(?:(?:make|change|edit|turn|convert|render|create|generate|animate|draw)\s+)?(?:it|this|that|them|they|the (?:image|picture|pic|photo)|same (?:image|picture|pic|photo|one))\b/i.test(
    value,
  );
}

function imageModification(value) {
  return value
    .replace(leading, "")
    .replace(
      /\b(?:please|kindly|plz|pls|now|ab|same (?:image|picture|pic|photo|one)|the (?:image|picture|pic|photo)|this (?:image|picture|pic|photo)|that (?:image|picture|pic|photo))\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function imageIntent(messages) {
  if (!Array.isArray(messages) || !messages.length) return null;
  const latest = messages.at(-1);
  if (latest?.role !== "user" || typeof latest.content !== "string")
    return null;
  const value = latest.content.replace(/\n\nAttached files?:.*$/is, "").trim();
  if (!value) return null;
  if (
    /\b(?:website|web site|landing page|project|code|script|component|app)\b/i.test(
      value,
    ) &&
    !/\b(?:image|picture|pic|photo|logo|poster|artwork)\s+(?:for|of|with)\s+(?:an?\s+|the\s+)?(?:website|web site|landing page|project|app)\b/i.test(
      value,
    )
  )
    return null;
  if (
    /\b(?:file|folder|workspace)\b/i.test(value) &&
    !/\b(?:image|picture|pic|photo|artwork|logo|poster)\s+file\b/i.test(
      value,
    ) &&
    !/\b(?:generate|create|draw|make)\s+(?:an?\s+)?(?:image|picture|pic|photo|artwork|logo|poster)\b/i.test(
      value,
    )
  )
    return null;
  if (/\b(?:in|from|inside)\s+(?:the\s+)?(?:folder|workspace)\b/i.test(value))
    return null;
  if (imageFeedbackRequest(value) || imageCapabilityRequest(value)) return null;
  if (
    question.test(value) &&
    !/\b(?:please|for me|of|depicting|showing|featuring)\b/i.test(value)
  )
    return null;
  const explicit = explicitImage(value);
  if (explicit && pronounImageRequest(value)) {
    const prior = [...messages.slice(0, -1)]
      .reverse()
      .find(
        (message) =>
          message?.role === "user" &&
          explicitImage(message.content) &&
          !pronounImageRequest(message.content) &&
          !imageCapabilityRequest(message.content),
      );
    if (prior && cleanPrompt(prior.content)) {
      const later = messages.slice(messages.indexOf(prior) + 1, -1);
      const revisions = later
        .filter(
          (message) =>
            message?.role === "user" &&
            (followup.test(message.content) ||
              pronounImageRequest(message.content)) &&
            !imageCapabilityRequest(message.content),
        )
        .map((message) => imageModification(message.content))
        .filter(Boolean)
        .slice(-3);
      return {
        prompt: `${cleanPrompt(prior.content)}. Revised request: ${[...revisions, imageModification(value)].filter(Boolean).join(". Revised request: ")}`,
        needsSubject: false,
        followup: true,
      };
    }
    return { prompt: "", needsSubject: true, followup: false };
  }
  if (explicit) {
    const prompt = cleanPrompt(value);
    if (
      !prompt ||
      /^(?:something|anything|one|a|an|the|it|this|that|kuch|koi|please|uncensored|unsensored|unfiltered|animations?|gifs?|animated gif|animate(?:\s+(?:it|this|that))?)$/i.test(
        prompt,
      )
    )
      return { prompt: "", needsSubject: true, followup: false };
    return { prompt, needsSubject: false, followup: false };
  }
  if (
    !followup.test(value) ||
    /^(?:what|how|why|who|where|when|which|kya|kaise|kese|کیسے|کیا)\b/i.test(
      value,
    )
  )
    return null;
  const prior = [...messages.slice(0, -1)].reverse().find((message) => {
    if (message?.role !== "user" || typeof message.content !== "string")
      return false;
    if (
      imageCapabilityRequest(message.content) ||
      pronounImageRequest(message.content)
    )
      return false;
    return explicitImage(message.content);
  });
  if (!prior) return null;
  const original = cleanPrompt(prior.content);
  if (!original) return null;
  const later = messages.slice(messages.indexOf(prior) + 1, -1);
  const revisions = later
    .filter(
      (message) =>
        message?.role === "user" &&
        typeof message.content === "string" &&
        (followup.test(message.content) ||
          pronounImageRequest(message.content)) &&
        (!explicitImage(message.content) ||
          pronounImageRequest(message.content)) &&
        !imageCapabilityRequest(message.content),
    )
    .map((message) => imageModification(message.content))
    .filter(Boolean)
    .slice(-3);
  const modification = imageModification(value) || "another variation";
  return {
    prompt: `${original}. Revised request: ${[...revisions, modification].join(". Revised request: ")}`,
    needsSubject: false,
    followup: true,
  };
}
