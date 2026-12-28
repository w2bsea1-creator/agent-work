import { httpFetch } from "./http.js";

const marvel = "https://www.marvel.com/movies/avengers-doomsday";
const disney = "https://movies.disney.com/avengers-doomsday";
const marvelGuide =
  "https://www.marvel.com/articles/movies/avengers-doomsday-everything-to-know";
const avengersTeam =
  "https://www.marvel.com/teams-and-groups/avengers/on-screen";
const avengersMovie = "https://www.marvel.com/movies/the-avengers";
const avengersUltron = "https://www.marvel.com/movies/avengers-age-of-ultron";
const avengersInfinity = "https://www.marvel.com/movies/avengers-infinity-war";
const avengersEndgame = "https://www.marvel.com/movies/avengers-endgame";
const avengersSecretWars = "https://www.marvel.com/movies/avengers-secret-wars";

const romanWords =
  /\b(?:yr|yar|mujhe|mujhay|muje|mujh|btao?|batao?|batado|bataye|batayen|bare|baare|baray|baaray|kya|kia|kaun|kahan|kab|hai|hy|mai|salam|salaam|assalamualaikum|shukriya|acha|achha|aur|isko|iske|uske|yeh|ye|nahi|nahin|banao|bana|banado|tasveer(?:en|ain|on)?|tasvir|taswe(er|ir)|billi|phool|rang|dobara|dubara|dikhao|chahiye|chahie)\b|\b(?:kya|kaun|kahan|kab)\s+hay\b|\b(?:mein|main)\s+(?:btao?|batao?|batado|bataye|batayen)\b/i;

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
  return /\b(?:files?|folders?|workspace|projects?|repos?|repository|commands?|terminal|websites?|web\s+site|passwords?|tokens?|api\s+keys?|private)\b|\bsecret\s+(?:key|token|password|file|folder|project|data|credential)\b|\b(?:my|our)\s+(?:personal|medical|history|account|email|address|data)\b/i.test(
    prompt,
  );
}

function titleCase(value) {
  return value.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

function stripConversationalPrefix(value) {
  let text = value.trim();
  let previous;
  do {
    previous = text;
    text = text
      .replace(
        /^(?:(?:hello|hey|hi|yo|yr|yar|salam|salaam|assalamualaikum|aoa|please)[!,.:\s-]+)+/i,
        "",
      )
      .replace(
        /^(?:mujhe|mujhay|muje|mujh ko|mujh se|mere liye)\s+(?:(?:na|zara|thoda|please)\s+)*/i,
        "",
      )
      .trim();
  } while (text !== previous);
  return text;
}

export function knowledgeQuery(prompt) {
  if (typeof prompt !== "string" || workspaceRequest(prompt)) return null;
  if (/https?:\/\/|@/.test(prompt)) return null;
  const value = stripConversationalPrefix(clean(prompt));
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

const avengersWords =
  /\baveng(?:e|a)?r(?:s|z)?\b|\bavengers?\b|ایونجر[زس]?|اونجرز/i;

function avengersSubject(prompt) {
  if (!avengersWords.test(prompt)) return null;
  if (/\bdooms?\s*day\b|\bdoom['’]s\s*day\b|ڈومز\s*ڈے|ڈومس\s*ڈے/i.test(prompt))
    return "doomsday";
  if (/\bend\s*game\b|اینڈ\s*گیم/i.test(prompt)) return "endgame";
  if (/\binfinity\s*war\b|انفنیٹی\s*وار/i.test(prompt)) return "infinity";
  if (/\bultron\b|الٹرون/i.test(prompt)) return "ultron";
  if (/\bsecret\s*wars?\b|سیکرٹ\s*وارز/i.test(prompt)) return "secret";
  if (
    /\b(?:first|original|2012)\b|پہلی/i.test(prompt) &&
    /\b(?:movie|film)\b|فلم/i.test(prompt)
  )
    return "first";
  return "team";
}

function priorAvengers(messages, prompt) {
  const history =
    messages.at(-1)?.role === "user" && messages.at(-1)?.content === prompt
      ? messages.slice(0, -1)
      : messages;
  const recent = history.slice(-6).reverse();
  for (const message of recent) {
    if (message.role !== "user") continue;
    const subject = avengersSubject(message.content || "");
    if (subject) return { subject, content: message.content };
    if (
      message.content &&
      !/^(?:hi|hello|hey|thanks|thank you|shukriya)[!.?\s]*$/i.test(
        message.content,
      )
    )
      break;
  }
  return null;
}

function avengersOverview(language) {
  if (language === "urdu")
    return `**Avengers** مارول کے سپر ہیروز کی ٹیم ہے۔ Nick Fury نے انہیں پہلی بار اکٹھا کیا تاکہ وہ Loki اور اس کی Chitauri فوج سے زمین کو بچا سکیں۔ اصل ٹیم میں **Iron Man (Tony Stark)، Captain America (Steve Rogers)، Thor، Hulk (Bruce Banner)، Black Widow (Natasha Romanoff) اور Hawkeye (Clint Barton)** شامل ہیں۔ بعد میں Scarlet Witch، Vision، Spider-Man اور دوسرے ہیروز بھی شامل ہوئے۔\n\nفلموں کا ترتیب وار تعارف: **The Avengers (2012) → Age of Ultron (2015) → Infinity War (2018) → Endgame (2019) → Doomsday (2026)**۔ *Doomsday* میں Robert Downey Jr. اس بار Iron Man نہیں بلکہ **Doctor Doom** ہیں۔\n\n[Marvel: ٹیم کی تفصیل](${avengersTeam}) · [پہلی فلم](${avengersMovie}) · [Doomsday](${marvel})`;
  if (language === "roman")
    return `**Avengers** Marvel ke superheroes ki team hai. Nick Fury ne unhein pehli baar ikattha kiya taake woh Loki aur uski Chitauri army se Earth ko bacha saken.\n\n- **Asli team:** Iron Man (Tony Stark), Captain America (Steve Rogers), Thor, Hulk (Bruce Banner), Black Widow (Natasha Romanoff) aur Hawkeye (Clint Barton).\n- **Baad mein:** Scarlet Witch, Vision, Spider-Man aur doosre heroes bhi shamil hue. Thanos *Infinity War* aur *Endgame* ka bara villain hai.\n- **Movies ka order:** *The Avengers* (2012) → *Age of Ultron* (2015) → *Infinity War* (2018) → *Endgame* (2019) → *Doomsday* (2026).\n- **Doomsday:** Is film mein Robert Downey Jr. Iron Man nahi, **Doctor Doom** hain.\n\n[Marvel: Avengers team](${avengersTeam}) · [Pehli film](${avengersMovie}) · [Doomsday](${marvel})`;
  return `**The Avengers** are Marvel’s superhero team. Nick Fury first assembles them to defend Earth from Loki and his Chitauri army.\n\n- **Original team:** Iron Man (Tony Stark), Captain America (Steve Rogers), Thor, Hulk (Bruce Banner), Black Widow (Natasha Romanoff), and Hawkeye (Clint Barton).\n- **Later members:** Scarlet Witch, Vision, Spider-Man and other heroes join the team. Thanos is the main villain of *Infinity War* and *Endgame*.\n- **Movie order:** *The Avengers* (2012) → *Age of Ultron* (2015) → *Infinity War* (2018) → *Endgame* (2019) → *Doomsday* (2026).\n- **Doomsday:** Robert Downey Jr. plays **Doctor Doom**, not Iron Man.\n\n[Marvel: Avengers team](${avengersTeam}) · [First film](${avengersMovie}) · [Doomsday](${marvel})`;
}

function avengersFilm(subject, language) {
  const data = {
    first: {
      title: "The Avengers (2012)",
      roman:
        "Nick Fury superheroes ko ikattha karta hai jab Loki Earth par hamla karta hai. Iron Man, Captain America, Thor, Hulk, Black Widow aur Hawkeye pehli baar ek team bante hain. Joss Whedon ne film direct ki.",
      english:
        "Nick Fury brings the heroes together when Loki attacks Earth. Iron Man, Captain America, Thor, Hulk, Black Widow and Hawkeye become a team for the first time. Directed by Joss Whedon.",
      urdu: "Nick Fury ہیروز کو اکٹھا کرتا ہے جب Loki زمین پر حملہ کرتا ہے۔ Iron Man، Captain America، Thor، Hulk، Black Widow اور Hawkeye پہلی بار ٹیم بنتے ہیں۔ فلم Joss Whedon نے ڈائریکٹ کی۔",
      url: avengersMovie,
    },
    ultron: {
      title: "Avengers: Age of Ultron (2015)",
      roman:
        "Tony Stark ka peacekeeping program Ultron ban jata hai, jo insaniyat ke liye khatra ban jata hai. Avengers usay rokne ke liye milte hain. Joss Whedon ne film direct ki.",
      english:
        "Tony Stark’s peacekeeping program becomes Ultron, a threat to humanity. The Avengers reunite to stop him. Directed by Joss Whedon.",
      urdu: "Tony Stark کا امن پروگرام Ultron بن جاتا ہے جو انسانیت کے لیے خطرہ ہے۔ Avengers اسے روکنے کے لیے اکٹھے ہوتے ہیں۔ فلم Joss Whedon نے ڈائریکٹ کی۔",
      url: avengersUltron,
    },
    infinity: {
      title: "Avengers: Infinity War (2018)",
      roman:
        "Thanos chhe Infinity Stones ikattha karna chahta hai. Avengers aur unke allies usay rokne ki koshish karte hain. Anthony aur Joe Russo ne film direct ki.",
      english:
        "Thanos seeks all six Infinity Stones. The Avengers and their allies try to stop him. Directed by Anthony and Joe Russo.",
      urdu: "Thanos چھ Infinity Stones حاصل کرنا چاہتا ہے۔ Avengers اور ان کے ساتھی اسے روکنے کی کوشش کرتے ہیں۔ فلم Anthony اور Joe Russo نے ڈائریکٹ کی۔",
      url: avengersInfinity,
    },
    endgame: {
      title: "Avengers: Endgame (2019)",
      roman:
        "Infinity War ke baad bache hue Avengers Thanos ki tabahi ka samna karte hain aur ek aakhri koshish karte hain. Anthony aur Joe Russo ne film direct ki.",
      english:
        "After Infinity War, the remaining Avengers face the devastation caused by Thanos and make one final stand. Directed by Anthony and Joe Russo.",
      urdu: "Infinity War کے بعد باقی Avengers، Thanos کی تباہی کا سامنا کرتے ہیں اور ایک آخری کوشش کرتے ہیں۔ فلم Anthony اور Joe Russo نے ڈائریکٹ کی۔",
      url: avengersEndgame,
    },
    secret: {
      title: "Avengers: Secret Wars",
      roman:
        "Marvel ne iski release date 17 December 2027 announce ki hai. Anthony aur Joe Russo film direct kar rahe hain. Robert Downey Jr. ko cast mein announce kiya gaya hai; story ke bare mein official tafseel abhi kam hai.",
      english:
        "Marvel lists December 17, 2027 as the release date. Anthony and Joe Russo are directing, and Robert Downey Jr. has been announced in the cast. Official story details are limited.",
      urdu: "Marvel نے اس کی ریلیز 17 دسمبر 2027 بتائی ہے۔ Anthony اور Joe Russo ڈائریکٹ کر رہے ہیں اور Robert Downey Jr. کاسٹ میں شامل ہیں۔ کہانی کی سرکاری تفصیل محدود ہے۔",
      url: avengersSecretWars,
    },
  }[subject];
  if (!data) return null;
  return `**${data.title}**\n\n${data[language]}\n\n[Marvel](${data.url})`;
}

export function curatedKnowledge(prompt, messages = []) {
  if (workspaceRequest(prompt)) return null;
  const direct = avengersSubject(prompt);
  const previous = priorAvengers(messages, prompt);
  const followup =
    previous &&
    /\b(?:cast|actors?|release|story|plot|trailer|director|villain|characters?|members?|movies?|films?|order|btao?|batao?|aur|isko|iske|uske|yeh|ye)\b|کاسٹ|کہانی|بتاؤ/i.test(
      prompt,
    ) &&
    prompt.trim().split(/\s+/).length <= 9 &&
    !/\b(?:about|tell|explain|describe|what is|who is|where is)\s+(?!it\b|this\b|that\b|the (?:cast|story|movie|film|release|plot|trailer|director|villain)\b)/i.test(
      prompt,
    );
  const subject = direct || (followup ? previous.subject : null);
  if (!subject) return null;
  const detected = responseLanguage(prompt);
  const language =
    detected === "english" && previous && followup
      ? responseLanguage(previous.content)
      : detected;
  if (subject === "team") return avengersOverview(language);
  if (subject !== "doomsday") return avengersFilm(subject, language);
  if (language === "urdu")
    return `**Avengers: Doomsday** مارول اسٹوڈیوز کی ایک سپر ہیرو فلم ہے جو **18 دسمبر 2026** کو ریلیز ہوئی۔ اس میں Avengers، Fantastic Four اور X-Men تین مختلف کائناتوں سے ایک بڑے خطرے کا سامنا کرتے ہیں۔ **Robert Downey Jr.** اس بار Iron Man نہیں بلکہ **Doctor Doom (Victor von Doom)** ہیں۔ Chris Evans، Chris Hemsworth اور Pedro Pascal بھی شامل ہیں۔ فلم **Anthony اور Joe Russo** نے ڈائریکٹ کی ہے۔\n\nیہ بغیر اسپوائلر کے جائزہ ہے۔ [Marvel](${marvel}) · [Disney](${disney})`;
  if (language === "roman")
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
    return "اس سوال کا قابلِ اعتماد جواب ابھی تصدیق نہیں ہو سکا۔ میں نے کوئی غیر تصدیق شدہ جواب نہیں دیا؛ آپ اسے دوبارہ بھیج سکتے ہیں۔";
  if (language === "roman")
    return "Is sawal ka reliable jawab abhi verify nahi ho saka. Main ne koi bina tasdeeq jawab nahi diya; aap isi sawal ko dobara bhej sakte hain.";
  return "I couldn’t verify a reliable answer to that question right now, so I won’t guess. You can resend it in a moment.";
}
