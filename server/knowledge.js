import { httpFetch } from "./http.js";

const marvel = "https://www.marvel.com/movies/avengers-doomsday";
const disney = "https://movies.disney.com/avengers-doomsday";
const marvelGuide =
  "https://www.marvel.com/articles/movies/avengers-doomsday-everything-to-know";

const romanWords =
  /\b(?:yr|yar|mujhe|mujhay|muje|mujh|btao?|batao?|batado|bataye|batayen|bare|baare|baray|baaray|kya|kia|kaun|kahan|kab|hai|hy)\b|\b(?:kya|kaun|kahan|kab)\s+hay\b|\b(?:mein|main)\s+(?:btao?|batao?|batado|bataye|batayen)\b/i;

export function responseLanguage(prompt) {
  if (/[\u0600-\u06ff]/.test(prompt)) return "urdu";
  return romanWords.test(prompt) ? "roman" : "english";
}

function clean(prompt) {
  return prompt
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[?.!]+$/, "")
    .trim();
}

function workspaceRequest(prompt) {
  return /\b(?:files?|folders?|workspace|projects?|repos?|repository|commands?|terminal|websites?|web\s+site|passwords?|tokens?|api\s+keys?|private|secret)\b|\b(?:my|our)\s+(?:personal|medical|history|account|email|address|data)\b/i.test(
    prompt,
  );
}

function titleCase(value) {
  return value.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

export function knowledgeQuery(prompt) {
  if (typeof prompt !== "string" || workspaceRequest(prompt)) return null;
  if (/https?:\/\/|@/.test(prompt)) return null;
  const value = clean(prompt);
  const capital = value.match(
    /(?:\bcapital\s+(?:of|for)\s+(.+)|(.+?)\s+(?:ka|ki|ke)\s+(?:capital|darulhukumat|dar\s+ul\s+hukumat))/i,
  );
  if (capital) {
    const subject = (capital[1] || capital[2])
      .replace(/^(?:what is (?:the )?|tell me (?:about )?(?:the )?)/i, "")
      .replace(/\s+(?:kya|kia)\s+(?:hai|hy|hay).*$/i, "")
      .trim();
    return subject.length >= 2 && subject.length <= 100 ? subject : null;
  }
  let topic = null;
  const english = value.match(
    /^(?:(?:please|hey|hi)\s+)?(?:tell me (?:more )?about|explain|describe|give me (?:information|details) (?:about|on)|what (?:is|are|was|were)|who (?:is|was|are|were)|where (?:is|are|was|were)|when (?:did|was|is))\s+(.+)$/i,
  );
  if (english) topic = english[1];
  if (!topic) {
    const roman = value.match(
      /^(?:(?:yr|yar|hey|hi|please)\s+)?(?:(?:mujhe|mujhay|muje|mujh ko)\s+)?(?:na\s+)?(.+?)\s+(?:(?:ke|kay|k|ki)\s+(?:bare|baare|baray|baaray|mutalliq|hawale)(?:\s+(?:main|mein|me|may))?|(?:kya|kia)\s+(?:hai|hy|hay)|(?:kaun|kahan|kab)\s+(?:hai|hy|hay))(?:\s+.*)?$/i,
    );
    if (roman) topic = roman[1];
  }
  if (!topic) {
    const romanStart = value.match(
      /^(?:(?:mujhe|mujhay|muje)\s+)?(?:kya|kia|kaun|kahan|kab)\s+(?:hai|hy|hay)\s+(.+)$/i,
    );
    if (romanStart) topic = romanStart[1];
  }
  if (!topic && /\?$/.test(prompt.trim())) {
    const candidate = value.replace(/^(?:yr|yar)\s+/i, "");
    if (
      candidate.split(/\s+/).length <= 5 &&
      !/^(?:why|how|what|who|where|when|kya|kaun|kahan|kab)$/i.test(candidate)
    )
      topic = candidate;
  }
  if (!topic) return null;
  topic = topic
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(
      /\s+(?:please|btao?|batao?|batado|bataye|batayen|bata\s+(?:do|dein))$/i,
      "",
    )
    .replace(/["'`]/g, "")
    .trim();
  return topic.length >= 2 && topic.length <= 100 ? topic : null;
}

function avengersTopic(prompt) {
  return (
    /\bavengers?\b|ایونجرز/i.test(prompt) &&
    /\bdooms?\s*day\b|\bdoom['’]s\s*day\b|ڈومز\s*ڈے|ڈومس\s*ڈے/i.test(prompt)
  );
}

export function curatedKnowledge(prompt, messages = []) {
  if (workspaceRequest(prompt)) return null;
  const previous = [...messages]
    .reverse()
    .find(
      (message) =>
        message.role === "user" && avengersTopic(message.content || ""),
    );
  const followup =
    previous &&
    /\b(?:cast|actors?|release|story|plot|trailer|director|villain|btao?|batao?)\b/i.test(
      prompt,
    ) &&
    prompt.trim().split(/\s+/).length <= 9;
  if (!avengersTopic(prompt) && !followup) return null;
  const language = responseLanguage(prompt);
  const roman =
    language === "roman" ||
    (followup && responseLanguage(previous.content) === "roman");
  if (language === "urdu")
    return `**Avengers: Doomsday** مارول اسٹوڈیوز کی ایک سپر ہیرو فلم ہے جو **18 دسمبر 2026** کو ریلیز ہوئی۔ اس میں Avengers، Fantastic Four اور X-Men تین مختلف کائناتوں سے ایک بڑے خطرے کا سامنا کرتے ہیں۔ **Robert Downey Jr.** اس بار Iron Man نہیں بلکہ **Doctor Doom (Victor von Doom)** ہیں۔ Chris Evans، Chris Hemsworth اور Pedro Pascal بھی شامل ہیں۔ فلم **Anthony اور Joe Russo** نے ڈائریکٹ کی ہے۔\n\nیہ بغیر اسپوائلر کے جائزہ ہے۔ [Marvel](${marvel}) · [Disney](${disney})`;
  if (roman)
    return `**Avengers: Doomsday** Marvel Studios ki superhero film hai. Iski official release date **18 December 2026** thi.\n\n- **Kahani:** Avengers, Fantastic Four aur X-Men teen alag universes se ek bohat bare khatre ka samna karte hain.\n- **Villain:** **Robert Downey Jr.** is baar Iron Man nahi, **Doctor Doom (Victor von Doom)** hain.\n- **Cast:** Chris Evans (Steve Rogers), Chris Hemsworth (Thor), Pedro Pascal (Reed Richards), Anthony Mackie aur Florence Pugh bhi shamil hain.\n- **Directors:** Anthony aur Joe Russo, jinhon ne *Infinity War* aur *Endgame* bhi direct ki thi.\n\nYe spoiler-free overview hai. [Marvel ki official film page](${marvel}) · [Disney](${disney}) · [Marvel ki cast guide](${marvelGuide})`;
  return `**Avengers: Doomsday** is a Marvel Studios superhero film released on **December 18, 2026**.\n\n- **Story:** The Avengers, Fantastic Four and X-Men face a major threat across three different universes.\n- **Villain:** **Robert Downey Jr.** plays **Doctor Doom (Victor von Doom)**, not Iron Man.\n- **Cast:** Chris Evans, Chris Hemsworth, Pedro Pascal, Anthony Mackie and Florence Pugh are among the returning stars.\n- **Directors:** Anthony and Joe Russo, who also directed *Infinity War* and *Endgame*.\n\nThis is a spoiler-free overview. [Marvel](${marvel}) · [Disney](${disney}) · [Marvel cast guide](${marvelGuide})`;
}

function escapeMarkdown(value) {
  return value.replace(/[\\`*_[\]<>]/g, "\\$&");
}

function excerpt(value) {
  if (value.length <= 700) return value;
  const shortened = value.slice(0, 700);
  const lastSpace = shortened.lastIndexOf(" ");
  return `${shortened.slice(0, lastSpace > 0 ? lastSpace : 700)}…`;
}

export async function lookupReference(
  query,
  { signal, fetcher = httpFetch } = {},
) {
  if (!query || query.length > 100) return null;
  const title = titleCase(query.trim().replace(/\s+/g, " "));
  const encoded = encodeURIComponent(title.replace(/ /g, "_"));
  try {
    const response = await fetcher(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`,
      {
        headers: { Accept: "application/json", "User-Agent": "Orbit/1.0" },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(5_000)])
          : AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) return null;
    const data = await response.json();
    if (
      data.type !== "standard" ||
      typeof data.title !== "string" ||
      typeof data.extract !== "string" ||
      !data.extract.trim()
    )
      return null;
    return {
      title: data.title.slice(0, 150),
      extract: data.extract.slice(0, 3_000),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(data.title.replace(/ /g, "_"))}`,
    };
  } catch {
    return null;
  }
}

export async function referenceAnswer(prompt, options = {}) {
  const query = knowledgeQuery(prompt);
  if (!query) return null;
  const result = await lookupReference(query, options);
  if (!result) return null;
  const capital = /\bcapital\b|darulhukumat|dar\s+ul\s+hukumat/i.test(prompt);
  const capitalSentence = capital
    ? result.extract.match(/[^.!?]*(?:capital|capital city)[^.!?]*[.!?]/i)?.[0]
    : null;
  const text = escapeMarkdown(
    excerpt((capitalSentence || result.extract).trim()),
  );
  const title = escapeMarkdown(result.title);
  const language = responseLanguage(prompt);
  const intro =
    language === "roman"
      ? `**${title}** ke bare mein mujhe yeh reference mila (English mein):`
      : language === "urdu"
        ? `**${title}** کے بارے میں یہ حوالہ ملا (انگریزی میں):`
        : `Here’s what I found about **${title}**:`;
  return `${intro}\n\n> ${text}\n\n[${title} — Wikipedia](${result.url})`;
}

export function unavailableKnowledge(prompt) {
  const language = responseLanguage(prompt);
  if (language === "urdu")
    return "اس سوال کا قابلِ اعتماد جواب ابھی تصدیق نہیں ہو سکا۔ مکمل گفتگو کے لیے Settings میں Claude یا کوئی اور AI ماڈل کنفیگر کریں۔";
  if (language === "roman")
    return "Is sawal ka reliable jawab abhi verify nahi ho saka. Open-ended AI jawab ke liye Settings mein Claude ya koi aur model configure karein.";
  return "I couldn’t verify a reliable answer to that question from the built-in reference. Connect Claude or another AI model in Settings for open-ended answers.";
}
