// News Rewrite Worker (Rule-based, NO AI) — open-source, zero dependencies.
//
// Rewrites an RSS news article into a textually unique article with purely
// deterministic rules: simultaneous phrase/word synonym replacement,
// Bengali digit conversion, clause rotation and paragraph reordering.
// Runs on Cloudflare Workers' free plan — no Workers AI, no API keys,
// no external calls at all.
//
// Deploy:
//   cd cloudflare/news-rewrite-rule-worker
//   npm i -g wrangler        (or use npx wrangler)
//   wrangler login
//   wrangler secret put REWRITE_SECRET   (optional shared secret)
//   wrangler deploy
//
// …or push this folder to GitHub and connect it in
// Cloudflare Dashboard > Workers & Pages > Import a repository
// (Workers Builds deploys on every push, free tier).
//
// Request (POST /rewrite):
//   Authorization: Bearer <REWRITE_SECRET>     (only if the secret is set)
//   { "title": "…", "content": "…plain text or HTML…", "strong": false }
// Response:
//   { "title": "…", "content": "<p>…</p><p>…</p>", "mode": "rule" }

// ---------------------------------------------------------------------------
// Dictionaries. Applied in a SINGLE simultaneous pass (longest phrases
// first) so replacements never chain back into their own source word.
// ---------------------------------------------------------------------------

const PHRASES_BN = [
  ["বলে জানা গেছে", "বলে সূত্রে জানা গেছে"],
  ["উল্লেখ করে বলেন", "জানিয়ে বলেন"],
  ["উল্লেখ করে জানান", "বলে জানান"],
  ["সিদ্ধান্ত নেওয়া হয়েছে", "সিদ্ধান্ত গৃহীত হয়েছে"],
  ["ঘোষণা করা হয়েছে", "ঘোষণা দেওয়া হয়েছে"],
  ["স্থানীয় বাসিন্দারা", "স্থানীয়রা"],
  ["প্রত্যক্ষদর্শীরা জানিয়েছেন", "প্রত্যক্ষদর্শীরা বলেছেন"],
  ["জানিয়েছেন যে", "বলেছেন যে"],
  ["বলেছেন যে", "জানিয়েছেন যে"],
  ["বলে জানিয়েছেন", "বলে উল্লেখ করেছেন"],
  ["অনুষ্ঠিত হয়েছে", "আয়োজন করা হয়েছে"],
  ["অনুষ্ঠিত হবে", "আয়োজন করা হবে"],
  ["বৃদ্ধি পেয়েছে", "বেড়ে গেছে"],
  ["বেড়ে গেছে", "বৃদ্ধি পেয়েছে"],
  ["হ্রাস পেয়েছে", "কমে গেছে"],
  ["কমে গেছে", "হ্রাস পেয়েছে"],
  ["খবর পাওয়া গেছে", "জানা গেছে"],
  ["জানা গেছে", "সূত্র মারফত জানা গেছে"],
  ["শুরু হয়েছে", "আরম্ভ হয়েছে"],
  ["শেষ হবে", "সমাপ্ত হবে"],
  ["জানান যে", "বলেন যে"],
  ["বলেন যে", "জানান যে"],
  ["বলে জানান", "বলে বলেন"],
  ["এই বিষয়ে", "এই ব্যাপারে"],
  ["এ বিষয়ে", "এ ব্যাপারে"],
  ["দাম বেড়েছে", "দর বেড়েছে"],
  ["দাম কমেছে", "দর নেমেছে"],
  ["দেখা দিয়েছে", "সৃষ্টি হয়েছে"],
  ["সতর্ক করা হচ্ছে", "সতর্ক করে দেওয়া হচ্ছে"],
  ["খোলা হবে", "খুলে দেওয়া হবে"],
  ["তৈরি করা হচ্ছে", "প্রস্তুত করা হচ্ছে"],
  ["পরিদর্শন করছে", "ঘুরে দেখছে"],
  ["অংশ নিয়েছে", "যোগ দিয়েছে"],
  ["চলে যেতে", "সরে যেতে"],
];

const WORDS_BN = {
  "জানিয়েছেন": "বলেছেন",
  "জানিয়েছে": "বলেছে",
  "জানান": "বলেন",
  "বলেন": "জানান",
  "বলেছেন": "জানিয়েছেন",
  "বলেছে": "জানিয়েছে",
  "অনুষ্ঠিত": "আয়োজিত",
  "বেড়েছে": "বৃদ্ধি পেয়েছে",
  "বাড়ছে": "বেড়ে চলেছে",
  "কমেছে": "হ্রাস পেয়েছে",
  "আশঙ্কা": "শঙ্কা",
  "উদ্বেগ": "উৎকণ্ঠা",
  "আতঙ্ক": "ভয়",
  "দুশ্চিন্তা": "উৎকণ্ঠা",
  "ক্রেতারা": "ভোক্তারা",
  "বিক্রেতারা": "ব্যবসায়ীরা",
  "তদারকি": "নজরদারি",
  "ব্যবস্থা": "পদক্ষেপ",
  "পদক্ষেপ": "ব্যবস্থা",
  "আছে": "রয়েছে",
  "এছাড়া": "পাশাপাশি",
  "এছাড়াও": "এর পাশাপাশি",
  "তবুও": "তারপরও",
  "শীঘ্রই": "দ্রুত",
  "দ্রুত": "শীঘ্রই",
  "কাছাকাছি": "আশপাশে",
  "বিষয়ে": "ব্যাপারে",
  "আগামী": "আসন্ন",
  "লোকজন": "মানুষজন",
  "মানুষজন": "লোকজন",
  "এবং": "ও",
  "কিন্তু": "তবে",
  "এতে": "এর ফলে",
  "দাম": "দর",
  "ভিড়েছে": "নোঙর করেছে",
  "কাছে": "নিকটে",
  "ভিতরে": "মধ্যে",
  "মধ্যে": "ভিতরে",
  "জন্য": "উদ্দেশ্যে",
  "সাথে": "সঙ্গে",
  "সঙ্গে": "সাথে",
  "সকল": "সব",
  "সবাই": "সকলে",
  "সকলে": "সবাই",
  "এলাকা": "অঞ্চল",
  "অঞ্চল": "এলাকা",
  "শহর": "নগরী",
  "নগরী": "শহর",
  "এখন": "বর্তমানে",
  "বড়": "বৃহৎ",
  "বৃহৎ": "বড়",
  "ছোট": "ক্ষুদ্র",
  "প্রধান": "মুখ্য",
  "মুখ্য": "প্রধান",
  "নতুন": "নতুনতর",
  "প্রস্তুত": "তৈরি",
  "দুয়ার": "দরজা",
  "দরজা": "দুয়ার",
  "বেশি": "অতিরিক্ত",
};

const PHRASES_EN = [
  ["according to", "as per"],
  ["has announced", "has declared"],
  ["was announced", "was declared"],
  ["have said", "have stated"],
  ["said that", "stated that"],
  ["in the meantime", "meanwhile"],
];

const WORDS_EN = {
  said: "stated",
  says: "states",
  announced: "declared",
  officials: "authorities",
  residents: "locals",
  increased: "rose",
  decreased: "fell",
  reported: "stated",
  added: "noted",
  told: "informed",
  recently: "lately",
  expected: "anticipated",
  meanwhile: "in the meantime",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Deterministic PRNG (mulberry32) seeded from the text, so the same input
// always rewrites the same way, but different sentences vary.
function seededRng(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function convertBnDigits(text, rng, probability) {
  return text.replace(/[০-৯]+/g, (num) => {
    if (rng() > probability) return num;
    return num.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  });
}

// Single simultaneous pass for a phrase/word map.
function applyMap(text, entries, rng, probability) {
  if (!entries.length) return text;
  const sorted = [...entries].sort((a, b) => b[0].length - a[0].length);
  const pattern = new RegExp(
    sorted.map(([from]) => escapeRegExp(from)).join("|"),
    "gu"
  );
  const lookup = new Map(sorted.map(([k, v]) => [k.toLowerCase(), v]));
  return text.replace(pattern, (match) => {
    if (rng() > probability) return match;
    const replacement = lookup.get(match.toLowerCase());
    if (!replacement) return match;
    // Preserve a capital first letter (English sentence starts).
    if (match[0] !== match[0].toLowerCase() && replacement[0] === replacement[0].toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  });
}

function applyWordMap(text, map, rng, probability) {
  const entries = Object.entries(map).map(([k, v]) => [k, v]);
  // Word-ish boundaries that also work for Bengali (non-ASCII) text.
  const wrapped = entries.map(([k, v]) => [
    k,
    v,
  ]);
  const sorted = wrapped.sort((a, b) => b[0].length - a[0].length);
  const pattern = new RegExp(
    sorted.map(([from]) => `(?<![\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`).join("|"),
    "gu"
  );
  const lookup = new Map(sorted.map(([k, v]) => [k.toLowerCase(), v]));
  return text.replace(pattern, (match) => {
    if (rng() > probability) return match;
    const replacement = lookup.get(match.toLowerCase());
    if (!replacement) return match;
    if (match[0] !== match[0].toLowerCase() && replacement[0] === replacement[0].toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  });
}

function replaceAll(text, rng, probability) {
  let out = applyMap(text, PHRASES_BN, rng, probability);
  out = applyMap(out, PHRASES_EN, rng, probability);
  out = applyWordMap(out, WORDS_BN, rng, probability);
  out = applyWordMap(out, WORDS_EN, rng, probability);
  return out;
}

// Rotate comma clauses: "Intro, main clause, extra" -> "main clause, extra, intro"
function rotateClauses(sentence, rng, probability) {
  const m = sentence.match(/^(.*?)([.!?।]?)$/s);
  if (!m) return sentence;
  const body = m[1];
  const punct = m[2] || "";
  const parts = body.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return sentence;
  // Only rotate when the first segment is a real clause (>= 4 words),
  // not a short appositive fragment — avoids dangling clause endings.
  if (parts[0].split(/\s+/).filter(Boolean).length < 4) return sentence;
  if (rng() > probability) return sentence;
  const first = parts.shift();
  parts.push(first);
  return parts.join(", ") + punct;
}

function transformSentence(sentence, rng, strong, isLead) {
  const probability = strong ? 0.95 : 0.75;
  let out = replaceAll(sentence, rng, probability);
  out = convertBnDigits(out, rng, strong ? 0.85 : 0.5);
  const rotateProbability = isLead ? (strong ? 0.5 : 0) : strong ? 0.65 : 0.45;
  if (rotateProbability > 0) {
    out = rotateClauses(out, rng, rotateProbability);
  }
  return out;
}

function splitSentences(paragraph) {
  const matches = paragraph.match(/[^.!?।]+[.!?।]*/g) || [paragraph];
  return matches.map((s) => s.trim()).filter(Boolean);
}

const CONNECTORS_BN = ["পাশাপাশি,", "এছাড়া,", "এদিকে,", "অন্যদিকে,"];
const CONNECTORS_EN = ["Meanwhile,", "Additionally,", "On the other hand,"];

// Split long "X এবং Y" sentences into two, merge short neighbouring
// sentences with "এবং", and occasionally front a connector. These break
// up long runs of identical 5-word sequences without touching word order
// inside a clause.
function restructureSentences(sentences, rng, strong) {
  const isBengali = sentences.some((s) => /[\u0980-\u09FF]/.test(s));
  const endPunct = isBengali ? "।" : ".";
  const joiner = isBengali ? " এবং " : " and ";
  const connectors = isBengali ? CONNECTORS_BN : CONNECTORS_EN;

  const split = [];
  for (const sentence of sentences) {
    const wordCount = sentence.split(/\s+/).filter(Boolean).length;
    const idx = sentence.indexOf(joiner);
    if (wordCount > 16 && idx > 10 && rng() < (strong ? 0.85 : 0.45)) {
      const left = sentence.slice(0, idx).trim().replace(/[.!?।]+$/, "");
      let right = sentence.slice(idx + joiner.length).trim();
      if (!isBengali) right = right.charAt(0).toUpperCase() + right.slice(1);
      split.push(left + endPunct, right);
    } else {
      split.push(sentence);
    }
  }

  const merged = [];
  for (let i = 0; i < split.length; i++) {
    const current = split[i];
    const next = split[i + 1];
    const count = (s) => s.split(/\s+/).filter(Boolean).length;
    if (
      next &&
      count(current) < 11 &&
      count(next) < 11 &&
      rng() < (strong ? 0.5 : 0.25)
    ) {
      const left = current.replace(/[.!?।]+$/, "");
      let right = next;
      if (!isBengali) right = right.charAt(0).toLowerCase() + right.slice(1);
      merged.push(left + joiner + right);
      i++;
    } else {
      merged.push(current);
    }
  }

  return merged.map((sentence, index) => {
    if (index === 0) return sentence;
    if (rng() < (strong ? 0.45 : 0.2)) {
      const connector = connectors[Math.floor(rng() * connectors.length)];
      return connector + " " + sentence;
    }
    return sentence;
  });
}

function rewriteBody(plainText, strong) {
  const rng = seededRng(plainText);
  const paragraphs = plainText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let rewritten = paragraphs.map((paragraph, pIndex) => {
    const sentences = splitSentences(paragraph);
    const transformed = sentences.map((sentence, sIndex) =>
      transformSentence(sentence, rng, strong, pIndex === 0 && sIndex === 0)
    );
    const out = restructureSentences(transformed, rng, strong).join(" ");
    return out;
  });

  // Swap middle paragraphs (keep the lead paragraph first).
  if (rewritten.length >= 3 && (strong || rng() < 0.5)) {
    const tmp = rewritten[1];
    rewritten[1] = rewritten[2];
    rewritten[2] = tmp;
  }

  return rewritten.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
}

function rewriteHeadline(title, rng, strong) {
  let out = replaceAll(title, rng, strong ? 1 : 0.9);
  out = convertBnDigits(out, rng, strong ? 0.85 : 0.5);

  // Swap comma-separated headline clauses.
  if (out.includes(",") && rng() < 0.6) {
    const parts = out.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      parts.reverse();
      out = parts.join(", ");
    }
  }

  return out.replace(/[.!?।]+$/, "").trim();
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" || url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "news-rewrite-rule-worker", mode: "rule" });
    }

    if (url.pathname !== "/rewrite" || request.method !== "POST") {
      return jsonResponse({ error: "Not found. POST /rewrite expected." }, 404);
    }

    if (env.REWRITE_SECRET) {
      const auth = request.headers.get("Authorization") || "";
      if (auth !== `Bearer ${env.REWRITE_SECRET}`) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }
    }

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const title = String(body.title || "").trim();
    const content = String(body.content || "").trim();
    if (!title || !content) {
      return jsonResponse({ error: "title and content are required" }, 400);
    }

    const strong = body.strong === true;
    const rng = seededRng(title + content);

    try {
      return jsonResponse({
        title: rewriteHeadline(title, rng, strong),
        content: rewriteBody(content, strong),
        mode: "rule",
      });
    } catch (e) {
      return jsonResponse({ error: `Rewrite failed: ${e.message}` }, 502);
    }
  },
};
