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
  /\b(?:make (?:it|this|that)|change (?:it|this|that|the)|edit (?:it|this|that|the)|same (?:image|picture|pic|photo|one)|another (?:one|version|variation|image|picture|pic)|(?:a )?(?:new|different) (?:version|variation)|try (?:again|another)|(?:do|make|generate|create) (?:it|one|another) again|again|regenerate|variation|background|foreground|color|colour|palette|style|more|less|add|remove|replace|now (?:make|change|add)|turn (?:it|this|that)|animate|animation|gif|is(?:ko|e|ki|ka|s? ko|s? ki|s? ka)|usko|us (?:ko|ki|ka)|dobara|dubara|phir|ab is|rang|badlo|badal|aur (?:ek|aik)|wapis)\b|اس کو|اس کا|اس کی|دوبارہ|پھر|رنگ|تبدیل|حرکت|متحرک|اینیمیشن|انیمیشن/iu;

const leading =
  /^(?:(?:please|kindly|hey|hi|hello|yr|yar|can you|could you|would you|will you|i want|i'd like|i would like|i need|help me|now|ab|zara|mujhe|mere liye|mery liye|meri liye|mujhay|aap|plz|pls|meharbani|brah e meharbani)\s+)+/iu;
const command =
  /\b(?:generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|banao|banao|bana|banana|banwana|banwao|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|kar do|karna|banani|bana do|bana den)\b|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں/giu;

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
      /^\s*(?:an?\s+)?(?:image|picture|pic|photo|illustration|artwork|drawing|poster|logo|wallpaper|graphic)\s*:\s*/i,
      "",
    )
    .replace(command, " ")
    .replace(stillNoun, " ")
    .replace(/\b(?:jis (?:main|mein)|jismein|jisme|ho jo)\b/gi, " ")
    .replace(
      /\b(?:for me|to me|for us|please|kindly|plz|pls|of|depicting|showing|featuring|that shows|with (?:the )?subject|mere liye|mery liye|meri liye|mujhe|mujhay|me|ek|aik|ik|ki|ka|ke|ki ek|ka ek|ek aisi|aisi|aisa|aap|ab|now|do)\b|ایک|کی|کا|کے|مجھے|میرے لیے|براہ کرم/giu,
      " ",
    )
    .replace(/\b(?:an?|the)\s+(?=\w)/gi, "")
    .replace(/\s+ho\s*$/i, "")
    .replace(/^\s*(?:an?|the)\s*$/i, "")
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
  larki: "girl",
  aurat: "woman",
  admi: "man",
  aadmi: "man",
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
  baitha: "sitting",
  baithi: "sitting",
  khelta: "playing",
  khelti: "playing",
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
  لڑکی: "girl",
  عورت: "woman",
  آدمی: "man",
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

export function imageModelPrompt(prompt) {
  let value = String(prompt || "");
  for (const [word, translation] of Object.entries(modelVocabulary)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    value = value.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"),
      translation,
    );
  }
  return value;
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

export function imageStylePrompt(
  prompt,
  style = imageStyle(prompt),
  format = imageFormat(prompt),
) {
  const value = String(prompt || "").trim();
  const direction = styleDirections[style] || styleDirections.realistic;
  const motion =
    format === "gif"
      ? " Smooth, coherent looping motion; preserve the same subject, features and scene between frames, with no flicker or abrupt jumps."
      : "";
  return value
    ? `${direction} Subject: ${value}.${motion}`
    : direction + motion;
}

export function imageNegativePrompt(style = "realistic") {
  const quality =
    "blurry, low quality, distorted, deformed, extra limbs, watermark, text artifacts";
  if (style === "realistic")
    return `${quality}, anime, manga, cartoon, 3d illustration, exaggerated features, plastic skin, flat colors, painterly rendering`;
  if (style === "anime") return `${quality}, photorealistic, photograph`;
  if (style === "animation")
    return `${quality}, photograph, photorealistic, flat 2d anime`;
  return quality;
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
    (imageNoun.test(value) && action.test(value)) ||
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
  return /^(?:(?:please|kindly|now|ab)\s+)*(?:(?:make|change|edit|turn|convert|render|create|generate|animate|draw)\s+)?(?:it|this|that|the (?:image|picture|pic|photo)|same (?:image|picture|pic|photo|one))\b/i.test(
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
  if (imageCapabilityRequest(value)) return null;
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
      /^(?:something|anything|one|it|this|that|kuch|koi|please|animations?|gifs?|animated gif|animate(?:\s+(?:it|this|that))?)$/i.test(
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
