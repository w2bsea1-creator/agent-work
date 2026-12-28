const imageNoun =
  /\b(?:images?|pictures?|photos?|photographs?|illustrations?|artworks?|drawings?|paintings?|posters?|logos?|wallpapers?|banners?|icons?|avatars?|graphics?|tasveer(?:en|ain|on|s)?|tasvir(?:en|ain|on|s)?|taswe(er|ir)|tasaveer|tasaveeren)\b|تصویر|تصاویر|فوٹو|نقش|پوسٹر|لوگو/iu;
const action =
  /\b(?:generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|banao|banao|bana|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|kar do|karna|banani|bana do|bana den|generate karo|draw karo)\b|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں/iu;
const question =
  /^(?:what|how|why|who|where|when|which|is it|are there|do you|does it|can (?:you|it|i) (?:really|actually)?\s*(?:generate|create|make|draw|produce)\s+(?:an?\s+|any\s+|the\s+)?(?:images?|pictures?|photos?|artwork|illustrations?)\s*[?!.]*$|kya (?:aap|tum|ye|yeh|you)|kya (?:image|tasveer)|kese|kaise|کیسے|کیا)/iu;
const followup =
  /\b(?:make (?:it|this|that)|change (?:it|this|that|the)|edit (?:it|this|that|the)|same (?:image|picture|photo|one)|another (?:one|version|variation|image|picture)|(?:a )?(?:new|different) (?:version|variation)|try (?:again|another)|(?:do|make|generate|create) (?:it|one|another) again|again|regenerate|variation|background|foreground|color|colour|palette|style|more|less|add|remove|replace|now (?:make|change|add)|turn (?:it|this|that)|is(?:ko|e|ki|ka|s? ko|s? ki|s? ka)|usko|us (?:ko|ki|ka)|dobara|dubara|phir|ab is|rang|badlo|badal|aur (?:ek|aik)|wapis)\b|اس کو|اس کا|اس کی|دوبارہ|پھر|رنگ|تبدیل/iu;

const leading =
  /^(?:(?:please|kindly|hey|hi|hello|can you|could you|would you|will you|i want|i'd like|i would like|i need|help me|now|ab|mujhe|mere liye|mery liye|meri liye|mujhay|aap|plz|pls|meharbani|brah e meharbani)\s+)+/iu;
const command =
  /\b(?:generate|create|make|draw|paint|design|produce|render|illustrate|sketch|show|give|imagine|banao|banao|bana|banado|banaye|banayen|banai|bnao|bna|dikhao|dikha|dikhado|chahiye|chahie|chahi|karo|kar do|karna|banani|bana do|bana den)\b|بناؤ|بناو|بنائیں|بنا|دکھاؤ|دکھاو|چاہیے|چاہئے|کریں/giu;

function cleanPrompt(value) {
  let prompt = String(value || "")
    .replace(/\n\nAttached files?:.*$/is, "")
    .replace(
      /\s+(?:and\s+)?(?:then\s+)?(?:save|download|export)\s+(?:it|this|that|the image|the picture)?\s*(?:as|to|in)?\s*[^\n;]*$/i,
      "",
    )
    .replace(leading, "")
    .replace(
      /^\s*(?:an?\s+)?(?:image|picture|photo|illustration|artwork|drawing|poster|logo|wallpaper|graphic)\s*:\s*/i,
      "",
    )
    .replace(command, " ")
    .replace(imageNoun, " ")
    .replace(
      /\b(?:for me|to me|for us|please|kindly|plz|pls|of|depicting|showing|featuring|that shows|with (?:the )?subject|mere liye|mery liye|meri liye|mujhe|mujhay|me|ek|aik|ik|ki|ka|ke|ki ek|ka ek|ek aisi|aisi|aisa|aap|ab|now|do)\b|ایک|کی|کا|کے|مجھے|میرے لیے|براہ کرم/giu,
      " ",
    )
    .replace(/\b(?:an?|the)\s+(?=\w)/gi, "")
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

export function imageCapabilityRequest(value) {
  const text = String(value || "").trim();
  return Boolean(
    imageNoun.test(text) &&
      /\b(?:limit(?:s|ed|less)?|unlimited|uncensored|unfiltered|quota|censor(?:ship|ed)?|restriction(?:s)?|can you|do you|are you able|able to|available|what (?:can|do)|kya (?:aap|tum|ye)|bina (?:limit|had)|had|limit na|koi limit|kya (?:image|tasveer))\b|کیا|حد|بغیر/i.test(
        text,
      ) &&
      !/\b(?:of|depicting|showing|featuring|with|for)\s+(?:an?\s+|the\s+)?[a-z]{3,}/i.test(
        text,
      ) &&
      !/\b(?:cat|dog|fox|lion|dragon|robot|flower|mountain|city|forest|beach|car|sunset|astronaut|billi|phool|pahar|samandar|sher|gari)\b/i.test(
        text,
      ),
  );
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
    !/\b(?:image|picture|photo|logo|poster|artwork)\s+(?:for|of|with)\s+(?:an?\s+|the\s+)?(?:website|web site|landing page|project|app)\b/i.test(
      value,
    )
  )
    return null;
  if (
    /\b(?:file|folder|workspace)\b/i.test(value) &&
    !/\b(?:image|picture|photo|artwork|logo|poster)\s+file\b/i.test(value) &&
    !/\b(?:generate|create|draw|make)\s+(?:an?\s+)?(?:image|picture|photo|artwork|logo|poster)\b/i.test(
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
  const explicit =
    (imageNoun.test(value) && action.test(value)) ||
    /^(?:(?:please|kindly|now|ab|mujhe|mere liye|plz|pls|can you|could you|would you|will you)\s+)*(?:draw|paint|illustrate|sketch|imagine|render)\s+(?!how\b|why\b|what\b|if\b).{2,}/i.test(
      value,
    ) ||
    /^\s*(?:image|picture|photo|illustration|poster|logo|wallpaper)\s*:\s*\S/i.test(
      value,
    );
  if (explicit) {
    const prompt = cleanPrompt(value);
    if (
      !prompt ||
      /^(?:something|anything|one|it|this|that|kuch|koi|please)$/i.test(prompt)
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
  const previous = [...messages.slice(0, -1)].reverse().find((message) => {
    if (message?.role !== "user" || typeof message.content !== "string")
      return false;
    if (imageCapabilityRequest(message.content)) return false;
    return (
      (imageNoun.test(message.content) && action.test(message.content)) ||
      /^(?:draw|paint|illustrate|sketch|imagine|render)\s+/i.test(
        message.content,
      )
    );
  });
  if (!previous) return null;
  const original = cleanPrompt(previous.content);
  if (!original) return null;
  const modification = value
    .replace(leading, "")
    .replace(
      /\b(?:please|kindly|plz|pls|now|ab|same (?:image|picture|photo|one)|the (?:image|picture|photo)|this (?:image|picture|photo)|that (?:image|picture|photo))\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  return {
    prompt: `${original}. Revised request: ${modification || "another variation"}`,
    needsSubject: false,
    followup: true,
  };
}
