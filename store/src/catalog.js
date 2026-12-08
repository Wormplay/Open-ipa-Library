const CATEGORY_RULES = [
  ["Games", /\b(game|games|arcade|puzzle|puzzles|rpg|racing|runner|casino|solitaire|chess|sudoku|mahjong|minecraft|roblox|fortnite|pubg|clash|pokemon|geometry dash|angry birds|candy crush|monopoly|uno|football|soccer|basketball|golf|tennis|farming|simulator|survival|adventure|8 ball pool|air force|tycoon|idle game|tower defense|match 3|word search|merge game|among us|racer|hunter|heist|odyssey|battle|wars|squad|arena|evo|ant colony|back wars|baseball 9|apex|archer|ship go|coloring|auto-battle)\b/i],
  ["Social", /\b(instagram|facebook|tiktok|snapchat|telegram|whatsapp|discord|reddit|x twitter|twitter|messenger|threads|tumblr|pinterest|wechat|line app|dating|bumble|tinder|hinge|linkedin|social)\b/i],
  ["Music & Audio", /\b(spotify|apple music|soundcloud|shazam|music|musician|audio|podcast|radio|equalizer| djay|djay|mp3|mp4 player|lyrics|bandcamp|deezer|tidal|audiobook|audiomack|bandlab|beat maker|audiorecorder|aum)\b/i],
  ["Video & Streaming", /\b(youtube|netflix|disney|hulu|prime video|twitch|video|streaming|player|iptv|plex|vlc|crunchyroll|peacock|paramount|hbo|max app|iplayer|vimeo)\b/i],
  ["Photo & Design", /\b(camera|photo|photos|image|images|picture|pictures|editor|editing|collage|filter|filters|retouch|lightroom|photoshop|canva|capcut|facetune|snapseed|procreate|draw|sketch|artwork|design|wallpaper|gif|scanner|adobe|airbrush|alight motion|art generator|eraser|fresco|premiere|b612|bazaart|beautycam|beautyplus|analogue|antique)\b/i],
  ["Productivity", /\b(productivity|notion|todo|to-do|task|tasks|calendar|planner|notes|note-taking|document|office|word|excel|pages|keynote|drive|dropbox|evernote|obsidian|trello|asana|slack|meeting|pdf|password|authenticator|vpn|keyboard|clipboard|automation|accounting|invoice|scanner|habits|habit tracker|autoCAD|calculator|accountit)\b/i],
  ["Utilities", /\b(blocker|adguard|cleaner|clean|browser|alarm|clock|calculator|converter|qr code|barcode|flashlight|widget|file manager|files|wifi|speedtest|battery|system|device|white noise|browser|airdrop|contacts|backup|compress|zip|unzip|font|launcher)\b/i],
  ["Education", /\b(learn|learning|education|educational|school|university|course|courses|language|dictionary|translate|translator|duolingo|quiz|flashcard|math|study|student|tutorial|grammar|dictionary)\b/i],
  ["Health & Fitness", /\b(health|fitness|workout|work out|gym|running|run tracker|yoga|meditation|sleep|calorie|nutrition|diet|step counter|pedometer|heart|period|pregnancy|wellness|training|cycling|exercise|75 day|challenge|alarmy|white noise)\b/i],
  ["Shopping & Finance", /\b(shop|shopping|store|marketplace|amazon|ebay|etsy|aliexpress|shein|temu|wallet|bank|banking|finance|budget|money|payment|pay|paypal|crypto|bitcoin|trading|invest|stock|invoice|coupon|deal|retail)\b/i],
  ["Travel & Navigation", /\b(travel|flight|flights|airline|hotel|booking|maps|map|navigation|gps|taxi|uber|lyft|train|transit|metro|bus|parking|trip|tourism|weather|weather forecast|compass|hiking|camping|radar|esim)\b/i],
  ["Sports", /\b(sports?|scores|scoreboard|365scores|espn|f1|formula 1|nba|nfl|mlb|nhl|ufc|cricket|rugby|cycling race|live score)\b/i],
  ["Food & Drink", /\b(food|recipe|recipes|cook|cooking|restaurant|delivery|coffee|drink|drinks|meal|meals|grocery|groceries|nutrition|baking|kitchen|doordash|ubereats|deliveroo|yelp)\b/i],
  ["Books & News", /\b(book|books|ebook|ebooks|reader|reading|kindle|comics|comic|manga|news|newspaper|magazine|journal|press|feedly|medium|substack)\b/i],
  ["Lifestyle", /\b(lifestyle|dating|home|smart home|shopping list|parent|parenting|baby|kids|pet|pets|fashion|beauty|makeup|hair|interior|astrology|horoscope|event|events|ticket|tickets|community)\b/i],
];

const TOP_APP_RULES = [
  /\bminecraft\b/i, /\byoutube\b/i, /\btiktok\b/i, /\binstagram\b/i,
  /\bwhatsapp\b/i, /\btelegram\b/i, /\bspotify\b/i, /\bcapcut\b/i,
  /\broblox\b/i, /\bdiscord\b/i, /\bsnapchat\b/i, /\bnetflix\b/i,
  /\bfacebook\b/i, /\bchatgpt\b/i, /\bgoogle maps\b/i, /\bgmail\b/i,
  /\bpinterest\b/i, /\breddit\b/i, /\bx\b|\btwitter\b/i, /\bshazam\b/i,
];

export const CATEGORY_NAMES = ["All apps", "Top Apps", ...CATEGORY_RULES.map(([name]) => name), "Other"];

export function isTopApp(app) {
  const names = [app.name || "", ...(app.variants || []).map((variant) => variant.name || "")];
  return TOP_APP_RULES.some((rule) => names.some((name) => rule.test(name)));
}

export function getAppCategory(app) {
  const text = [app.name || "", app.bundleID || "", ...(app.variants || []).map((variant) => variant.name || "")].join(" ").replace(/[._-]+/g, " ");
  for (const [category, pattern] of CATEGORY_RULES) {
    if (pattern.test(text)) return category;
  }
  return "Other";
}

export function getAppKey(app) {
  const match = String(app.link || "").match(/[?&]id=([a-f0-9-]{36})/i);
  return match?.[1] || [app.bundleID, app.name, app.version].filter(Boolean).join("|").toLowerCase();
}

export function deduplicateApps(apps) {
  const groups = new Map();
  for (const app of apps) {
    if (!app?.name || !app?.link) continue;
    const variantKey = getAppKey(app);
    const groupKey = String(app.bundleID || app.name || variantKey).trim().toLowerCase();
    if (!groups.has(groupKey)) groups.set(groupKey, new Map());
    groups.get(groupKey).set(variantKey, app);
  }

  return [...groups.entries()].map(([groupKey, variantsById]) => {
    const variants = [...variantsById.values()];
    const nameCounts = new Map();
    for (const variant of variants) {
      const name = String(variant.name || "").trim();
      nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
    }
    const canonicalName = [...nameCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]))[0]?.[0];
    const versionCompare = (a, b) => {
      const aa = String(a || "").match(/\d+/g)?.map(Number) || [];
      const bb = String(b || "").match(/\d+/g)?.map(Number) || [];
      for (let i = 0; i < Math.max(aa.length, bb.length); i++) {
        const delta = (aa[i] || 0) - (bb[i] || 0);
        if (delta) return delta;
      }
      return String(a || "").localeCompare(String(b || ""));
    };
    const latest = [...variants].sort((a, b) => versionCompare(b.version, a.version))[0];
    const representative = {
      ...latest,
      id: groupKey,
      name: canonicalName || latest.name,
      variants: variants.sort((a, b) => versionCompare(b.version, a.version)),
    };
    representative.category = getAppCategory(representative);
    representative.isTopApp = isTopApp(representative);
    return representative;
  }).sort((a, b) => a.name.localeCompare(b.name));
}
