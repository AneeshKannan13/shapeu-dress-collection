export interface DemoLookCard {
  id: string;
  undertone: "Cool" | "Warm" | "Olive" | "Neutral";
  image: string;
  swatchHex: string;
  colourEn: string;
  colourTa: string;
  outfitTitleTa: string;
  outfitTitleEn: string;
  undertoneBadgeTa: string;
  undertoneBadgeEn: string;
  bestDepthsTa: string;
  bestDepthsEn: string;
  jewelleryTa: string;
  jewelleryEn: string;
  explanationTa: string;
  explanationEn: string;
  shopQuery: string;
}

export const SKIN_TONE_TA: Record<string, { labelTa: string; shortDescTa: string }> = {
  Fair: {
    labelTa: "வெளிர் நிறம்",
    shortDescTa: "மென்மையான வெளிர் சரும நிறம்",
  },
  Light: {
    labelTa: "இளநிறம்",
    shortDescTa: "இளமையான வெளிர் சரும நிறம்",
  },
  Medium: {
    labelTa: "நடுத்தர நிறம்",
    shortDescTa: "சமநிலையான நடுத்தர சரும நிறம்",
  },
  Tan: {
    labelTa: "கோதுமை நிறம்",
    shortDescTa: "அழகான கோதுமை மற்றும் பொன்னிற சருமம்",
  },
  Deep: {
    labelTa: "ஆழமான நிறம்",
    shortDescTa: "வளமான ஆழமான சரும நிறம்",
  },
  "Very Deep": {
    labelTa: "அடர் நிறம்",
    shortDescTa: "கம்பீரமான அடர் சரும நிறம்",
  },
};

export const UNDERTONE_TA: Record<string, { labelTa: string; hintTa: string }> = {
  Warm: {
    labelTa: "வெப்பமான அண்டர்டோன்",
    hintTa: "தங்கம், மஞ்சள் அல்லது பீச் சாயல் கொண்ட சருமத் தன்மை",
  },
  Cool: {
    labelTa: "குளிர்ந்த அண்டர்டோன்",
    hintTa: "இளஞ்சிவப்பு, நீலம் அல்லது மென்மையான ரோஸ் சாயல்",
  },
  Neutral: {
    labelTa: "சமநிலை அண்டர்டோன்",
    hintTa: "வெப்பம் மற்றும் குளிர்ச்சி இரண்டும் சமமாக கலந்த தன்மை",
  },
  Olive: {
    labelTa: "ஆலிவ் அண்டர்டோன்",
    hintTa: "மென்மையான பச்சை-பழுப்பு சாயல் கொண்ட இயற்கை நிறம்",
  },
  Unsure: {
    labelTa: "உறுதியாகத் தெரியவில்லை",
    hintTa: "எந்த சரும நிறத்துக்கும் எளிதாகப் பொருந்தும் பல்துறை நிறங்கள்",
  },
};

export const CONTRAST_TA: Record<string, { labelTa: string; descTa: string }> = {
  Soft: {
    labelTa: "மென்மையான முரண்",
    descTa: "உங்கள் சரும நிறத்திற்கு நெருக்கமான, அமைதியான மற்றும் மென்மையான நிறச் சேர்க்கை.",
  },
  Balanced: {
    labelTa: "சமநிலை முரண்",
    descTa: "பகல் நேரத்திற்கும் மாலை நிகழ்ச்சிகளுக்கும் பொருந்தும் நேர்த்தியான நிறச் சேர்க்கை.",
  },
  Bold: {
    labelTa: "தெளிவான முரண்",
    descTa: "உடையும் உங்கள் சரும நிறமும் தனித்துப் பிரகாசமாகத் தெரியும் கவர்ச்சியான நிற வேறுபாடு.",
  },
};

export const TEMPERATURE_TA: Record<string, string> = {
  warm: "வெப்பமான நிறம் (Warm)",
  cool: "குளிர்ந்த நிறம் (Cool)",
  neutral: "சமநிலை நிறம் (Neutral)",
};

export const COLOUR_NAME_TA: Record<string, string> = {
  "Soft Lavender": "மென்மையான லாவெண்டர்",
  Lavender: "லாவெண்டர்",
  "Dusty Rose": "டஸ்டி ரோஸ்",
  "Blush Pink": "மென் இளஞ்சிவப்பு",
  "Emerald Green": "மரகதப் பச்சை",
  Emerald: "மரகதப் பச்சை",
  "Sage Green": "சேஜ் பச்சை",
  "Olive Green": "ஆலிவ் பச்சை",
  Terracotta: "டெரகோட்டா மண் நிறம்",
  "Warm Terracotta": "வெப்ப டெரகோட்டா",
  "Champagne Gold": "ஷாம்பெயின் தங்கம்",
  "Warm Gold": "பொன்னிற தங்கம்",
  Burgundy: "பர்கண்டி அரக்கு",
  "Deep Burgundy": "ஆழமான பர்கண்டி",
  Maroon: "மெரூன் சிவப்பு",
  "Midnight Navy": "அடர் நீலம்",
  "Royal Blue": "ராயல் நீலம்",
  "Powder Blue": "மென் நீலம்",
  "Mustard Yellow": "கடுகு மஞ்சள்",
  "Soft Ivory": "வெண்மை ஐவரி",
  "Warm Ivory": "மென் ஐவரி",
  Ivory: "ஐவரி வெண்மை",
  "Warm Cream": "கிரீம் வெண்மை",
  "Deep Plum": "ஆழமான பிளம் ஊதா",
  Teal: "டீல் நீலப்பச்சை",
  Coral: "பவளச் சிவப்பு",
  "Warm Coral": "வெப்ப பவள நிறம்",
  "Soft Peach": "மென் பீச் நிறம்",
  Charcoal: "கரி சாம்பல்",
  "Obsidian Black": "அடர் கருப்பு",
  "Soft Beige": "மென் பேஜ்",
  "Warm Sand": "மணல் பேஜ்",
  Rust: "துரு ஆரஞ்சு",
  Saffron: "குங்குமப்பூ ஆரஞ்சு",
  "Mauve": "மாவ் ஊதா",
  "Wine Red": "வைன் சிவப்பு",
};

export const RECOMMENDATION_LABEL_TA: Record<string, string> = {
  "Harmonious combination": "இணக்கமான நிறச் சேர்க்கை",
  "Soft contrast": "மென்மையான முரண்",
  "Balanced contrast": "சமநிலை முரண்",
  "Bold contrast": "தெளிவான முரண்",
  "Undertone complementary": "அண்டர்டோனுக்கு ஏற்ற நிறம்",
  "Versatile styling option": "அனைவருக்கும் பொருந்தும் நிறம்",
};

const TERM_TRANSLATIONS_TA: Record<string, string> = {
  // Jewellery
  "Antique Gold": "பழமையான தங்கம்",
  "Yellow Gold": "மஞ்சள் தங்கம்",
  "Warm Gold": "பொன்னிற தங்கம்",
  "Champagne Gold": "ஷாம்பெயின் கோல்டு",
  "Brushed Champagne Gold": "மென் ஷாம்பெயின் கோல்டு",
  "Rose Gold": "ரோஸ் கோல்டு",
  Silver: "வெள்ளி",
  "Oxidised Silver": "ஆக்ஸிடைஸ் வெள்ளி",
  "Oxidized Silver": "ஆக்ஸிடைஸ் வெள்ளி",
  Pearl: "முத்து நகைகள்",
  Pearls: "முத்து நகைகள்",
  "Pearl & Silver": "முத்து மற்றும் வெள்ளி",
  "Kundan / Polki": "குந்தன் / போல்கி",
  Kundan: "குந்தன் நகைகள்",
  Copper: "செப்பு நகைகள்",
  Bronze: "வெண்கல நகைகள்",
  Platinum: "பிளாட்டினம்",
  // Footwear
  "Nude Beige": "நியூட் பேஜ் காலணி",
  "Metallic Gold": "தங்க நிற காலணி",
  "Metallic Silver": "வெள்ளி நிற காலணி",
  "Champagne Heels": "ஷாம்பெயின் ஹீல்ஸ்",
  "Tan Leather": "டான் லெதர் காலணி",
  "Warm Tan": "டான் காலணி",
  "Ivory Flats": "ஐவரி தட்டைக் காலணி",
  "Ivory Juttis": "ஐவரி ஜுத்தி",
  "Embroidered Juttis": "எம்பிராய்டரி ஜுத்தி",
  "Gold Kolhapuris": "தங்க கோலாப்புரி",
  "Black Strappy Heels": "கருப்பு ஹீல்ஸ்",
  "Rose Gold Sandals": "ரோஸ் கோல்டு செருப்பு",
  "Neutral Beige": "பேஜ் காலணி",
  // Accessories
  "Ivory Potli": "ஐவரி பொட்லி பை",
  "Gold Clutch": "தங்க கிளட்ச் பை",
  "Silver Clutch": "வெள்ளி கிளட்ச் பை",
  "Champagne Clutch": "ஷாம்பெயின் கிளட்ச்",
  "Beige Tote": "பேஜ் ஹேண்ட்பேக்",
  "Woven Tan Bag": "டான் லெதர் பை",
  "Pearl Clutch": "முத்து கிளட்ச் பை",
  "Organza Dupatta": "ஆர்கன்சா துப்பட்டா",
  "Sheer Ivory Dupatta": "மென் ஐவரி துப்பட்டா",
  // Occasions
  "Daytime Gatherings": "பகல் நேர நிகழ்ச்சிகள்",
  "Festive Celebrations": "பண்டிகை கொண்டாட்டங்கள்",
  "Festive Wear": "பண்டிகை உடை",
  "Evening Dinners": "மாலை விருந்துகள்",
  "Evening Events": "மாலை நேர நிகழ்ச்சிகள்",
  "Casual Outings": "தினசரி & சாதாரண பயணங்கள்",
  "Work & Smart Casual": "அலுவலகம் & ஸ்மார்ட் கேஷுவல்",
  "Office Wear": "அலுவலக உடை",
  "Wedding Functions": "திருமண நிகழ்ச்சிகள்",
  "Brunch & Coffee Dates": "பகல் சந்திப்புகள்",
  "Family Celebrations": "குடும்ப விழாக்கள்",
};

export const COLOUR_DEMO_LOOKS: DemoLookCard[] = [
  {
    id: "cool-lavender",
    undertone: "Cool",
    image: "/demo-looks/cool-lavender-kurta.webp",
    swatchHex: "#C4B3D6",
    colourEn: "Soft Lavender",
    colourTa: "மென்மையான லாவெண்டர்",
    outfitTitleTa: "லாவெண்டர் 3-பீஸ் குர்த்தா தொகுப்பு",
    outfitTitleEn: "Soft Lavender 3-Piece Kurta Set",
    undertoneBadgeTa: "குளிர்ந்த & சமநிலை அண்டர்டோன்",
    undertoneBadgeEn: "Cool & Neutral Undertones",
    bestDepthsTa: "அனைத்து சரும நிறங்களுக்கும் — வெளிர் நிறத்தில் மென்மையாகவும், ஆழமான நிறத்தில் பிரகாசமாகவும் தோன்றும்",
    bestDepthsEn: "Soft harmony on Fair/Light depths; luminous contrast on Tan/Deep skin tones",
    jewelleryTa: "வெள்ளி & முத்து நகைகள் · ஐவரி ஜுத்தி",
    jewelleryEn: "Silver & Pearl jewellery · Ivory juttis",
    explanationTa:
      "மென்மையான லாவெண்டர் நிறம் குளிர்ந்த மற்றும் சமநிலை சருமத் தன்மையுடன் இயல்பாகப் பொருந்தி, அமைதியான மற்றும் நேர்த்தியான தோற்றத்தைத் தரும்.",
    explanationEn:
      "Soft Lavender harmonises effortlessly with Cool and Neutral undertones, creating a refined, airy boutique look for daytime and festive wear.",
    shopQuery: "Lavender",
  },
  {
    id: "warm-terracotta",
    undertone: "Warm",
    image: "/demo-looks/warm-terracotta-kurti.webp",
    swatchHex: "#B85D43",
    colourEn: "Warm Terracotta",
    colourTa: "டெரகோட்டா மண் நிறம்",
    outfitTitleTa: "டெரகோட்டா காட்டன்-லினன் குர்த்தி",
    outfitTitleEn: "Warm Terracotta Cotton-Linen Kurti",
    undertoneBadgeTa: "வெப்பமான அண்டர்டோன்",
    undertoneBadgeEn: "Warm Undertones",
    bestDepthsTa: "நடுத்தர, கோதுமை மற்றும் ஆழமான சரும நிறங்களில் இயற்கையான பொலிவைத் தரும்",
    bestDepthsEn: "Natural warmth across Medium, Tan, and Deep skin depths",
    jewelleryTa: "பழமையான தங்க ஜிமிக்கி · டான் காலணி",
    jewelleryEn: "Antique Gold jhumkas · Tan sandals",
    explanationTa:
      "மண் சாயல் கொண்ட டெரகோட்டா நிறம் வெப்பமான சரும அண்டர்டோனில் உள்ள பொன்னிறப் பிரகாசத்தை அழகாக வெளிப்படுத்தும்.",
    explanationEn:
      "Earthy Terracotta brings out golden warmth in Warm undertones and pairs seamlessly with antique gold accessories.",
    shopQuery: "Terracotta",
  },
  {
    id: "olive-emerald",
    undertone: "Olive",
    image: "/demo-looks/olive-emerald-coord.webp",
    swatchHex: "#1B6B50",
    colourEn: "Emerald Green",
    colourTa: "மரகதப் பச்சை",
    outfitTitleTa: "மரகதப் பச்சை 2-பீஸ் கோ-ஆர்ட்",
    outfitTitleEn: "Emerald Green 2-Piece Co-ord Set",
    undertoneBadgeTa: "ஆலிவ் & ஆழமான சரும நிறம்",
    undertoneBadgeEn: "Olive & Rich Undertones",
    bestDepthsTa: "ஆலிவ், கோதுமை, ஆழமான மற்றும் அடர் சரும நிறங்களுக்கு மிக நேர்த்தியான ரத்தின நிறம்",
    bestDepthsEn: "Striking jewel-tone balance across Olive, Tan, Deep, and Very Deep tones",
    jewelleryTa: "ஷாம்பெயின் கோல்டு · பேஜ் ஹீல்ஸ்",
    jewelleryEn: "Champagne Gold accents · Beige heels",
    explanationTa:
      "ஆழமான மரகதப் பச்சை நிறம் ஆலிவ் மற்றும் சமநிலை அண்டர்டோன்களுடன் சேரும்போது பண்டிகை மற்றும் மாலை நேரங்களுக்குக் கம்பீரமான தோற்றத்தை அளிக்கும்.",
    explanationEn:
      "Rich Emerald Green complements Olive and Neutral undertones beautifully, offering poised presence for evening and festive gatherings.",
    shopQuery: "Emerald",
  },
  {
    id: "neutral-dustyrose",
    undertone: "Neutral",
    image: "/demo-looks/neutral-dustyrose-maxi.webp",
    swatchHex: "#C69B98",
    colourEn: "Dusty Rose",
    colourTa: "டஸ்டி ரோஸ்",
    outfitTitleTa: "டஸ்டி ரோஸ் பிளீட்டட் மேக்ஸி உடை",
    outfitTitleEn: "Dusty Rose Pleated Maxi Dress",
    undertoneBadgeTa: "சமநிலை அண்டர்டோன் (அனைவருக்கும் ஏற்றது)",
    undertoneBadgeEn: "Neutral & Versatile All-Tone Pick",
    bestDepthsTa: "வெளிர் முதல் அடர் வரை அனைத்து சரும நிறங்களுக்கும் இணக்கமான நிறம்",
    bestDepthsEn: "Universally balanced from Fair through Very Deep skin depths",
    jewelleryTa: "முத்து & ரோஸ் கோல்டு · ஷாம்பெயின் ஹீல்ஸ்",
    jewelleryEn: "Pearl & Rose Gold · Champagne heels",
    explanationTa:
      "டஸ்டி ரோஸ் ஒரு சமநிலை நிறம் என்பதால், எந்த அண்டர்டோனாக இருந்தாலும் மென்மையான மற்றும் நவீன புட்டிக் அழகை எளிதாகத் தரும்.",
    explanationEn:
      "Dusty Rose sits cleanly between warm and cool tones, delivering effortless editorial elegance across every skin undertone.",
    shopQuery: "Dusty Rose",
  },
];

export function translateColourNameTa(name: string): string {
  if (!name) return "";
  if (COLOUR_NAME_TA[name]) return COLOUR_NAME_TA[name];
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(COLOUR_NAME_TA)) {
    if (k.toLowerCase() === lower) return v;
  }
  if (lower.includes("lavender") || lower.includes("lilac")) return "லாவெண்டர் நிறம்";
  if (lower.includes("rose") || lower.includes("pink") || lower.includes("blush")) return "ரோஸ் / இளஞ்சிவப்பு";
  if (lower.includes("green") || lower.includes("emerald") || lower.includes("sage") || lower.includes("olive"))
    return "பச்சை நிறம்";
  if (lower.includes("blue") || lower.includes("navy") || lower.includes("teal")) return "நீல நிறம்";
  if (lower.includes("terracotta") || lower.includes("rust") || lower.includes("orange") || lower.includes("coral"))
    return "டெரகோட்டா / ஆரஞ்சு நிறம்";
  if (lower.includes("gold") || lower.includes("yellow") || lower.includes("mustard")) return "தங்கம் / மஞ்சள் நிறம்";
  if (lower.includes("red") || lower.includes("maroon") || lower.includes("burgundy") || lower.includes("wine"))
    return "அரக்கு / மெரூன் சிவப்பு";
  if (lower.includes("ivory") || lower.includes("cream") || lower.includes("white") || lower.includes("beige"))
    return "ஐவரி / பேஜ் நிறம்";
  if (lower.includes("black") || lower.includes("charcoal")) return "கருப்பு / சாம்பல் நிறம்";
  if (lower.includes("purple") || lower.includes("plum") || lower.includes("mauve")) return "ஊதா நிறம்";
  return name;
}

export function translateTermTa(term: string): string {
  if (TERM_TRANSLATIONS_TA[term]) return TERM_TRANSLATIONS_TA[term];
  const lower = term.toLowerCase();
  if (lower.includes("antique gold")) return "பழமையான தங்க நகைகள்";
  if (lower.includes("champagne gold")) return "ஷாம்பெயின் கோல்டு";
  if (lower.includes("rose gold")) return "ரோஸ் கோல்டு";
  if (lower.includes("gold")) return "தங்க நிறம்";
  if (lower.includes("silver")) return "வெள்ளி நிறம்";
  if (lower.includes("pearl")) return "முத்து நகைகள்";
  if (lower.includes("ivory")) return "ஐவரி நிறம்";
  if (lower.includes("beige") || lower.includes("nude")) return "பேஜ் / நியூட் நிறம்";
  if (lower.includes("tan")) return "டான் பழுப்பு";
  if (lower.includes("festive")) return "பண்டிகை கொண்டாட்டங்கள்";
  if (lower.includes("evening")) return "மாலை நேர நிகழ்ச்சிகள்";
  if (lower.includes("day") || lower.includes("brunch")) return "பகல் நேர நிகழ்ச்சிகள்";
  if (lower.includes("office") || lower.includes("work")) return "அலுவலக உடை";
  if (lower.includes("casual")) return "தினசரி உடை";
  return term;
}

export function buildTamilProductExplanation(
  dominantName: string,
  temperature: string,
  undertones: string[]
): string {
  const colTa = translateColourNameTa(dominantName);
  const utListTa = (undertones || [])
    .map((u) => UNDERTONE_TA[u]?.labelTa || u)
    .join(" மற்றும் ");

  if (temperature === "cool") {
    return `${colTa} ஒரு குளிர்ந்த தன்மை கொண்ட நிறம். இது ${utListTa || "குளிர்ந்த மற்றும் சமநிலை அண்டர்டோன்களுக்கு"} மென்மையான இணக்கத்தைத் தரும்; வெள்ளி அல்லது முத்து நகைகளுடன் அணிந்தால் இன்னும் நேர்த்தியாகத் தோன்றும்.`;
  }
  if (temperature === "warm") {
    return `${colTa} ஒரு வெப்பமான தன்மை கொண்ட நிறம். இது ${utListTa || "வெப்பமான மற்றும் சமநிலை அண்டர்டோன்களுக்கு"} இயற்கையான பொலிவைத் தரும்; தங்கம் அல்லது ஷாம்பெயின் கோல்டு நகைகளுடன் மிக அழகாகப் பொருந்தும்.`;
  }
  return `${colTa} ஒரு சமநிலை நிறம் என்பதால் ${utListTa || "அனைத்து அண்டர்டோன்களுக்கும்"} எளிதாகப் பொருந்தும். தங்கம் மற்றும் வெள்ளி என இரு வகை நகைகளுடனும் இதனை அழகாக அணியலாம்.`;
}

export function buildTamilSkinDepthGuidance(
  depth: string,
  dominantName: string,
  labelEn: string
): { labelTa: string; guidanceTa: string } {
  const depthTa = SKIN_TONE_TA[depth]?.labelTa || depth;
  const colTa = translateColourNameTa(dominantName);
  const labelTa = RECOMMENDATION_LABEL_TA[labelEn] || "இணக்கமான நிறச் சேர்க்கை";

  if (labelEn.toLowerCase().includes("soft")) {
    return {
      labelTa,
      guidanceTa: `${depthTa} கொண்டவர்களுக்கு ${colTa} மென்மையான, அமைதியான நிறச் சேர்க்கையை உருவாக்கும். மெலிதான தங்கம் அல்லது முத்து நகைகள் கூடுதல் அழகு சேர்க்கும்.`,
    };
  }
  if (labelEn.toLowerCase().includes("bold")) {
    return {
      labelTa,
      guidanceTa: `${depthTa} கொண்டவர்களுக்கு ${colTa} தெளிவான மற்றும் கவர்ச்சியான முரணை (Contrast) அளிக்கும். உடையும் சருமப் பொலிவும் தனித்துத் தெரியும்.`,
    };
  }
  return {
    labelTa,
    guidanceTa: `${depthTa} கொண்டவர்களுக்கு ${colTa} சமநிலையான, எளிதாக அணியக்கூடிய நேர்த்தியான தோற்றத்தைத் தரும். பகல் மற்றும் மாலை நிகழ்ச்சிகளுக்குப் பொருந்தும்.`,
  };
}

export function buildTamilPaletteNote(
  skinTone: string,
  undertone: string,
  contrast: string
): string {
  const stTa = SKIN_TONE_TA[skinTone]?.labelTa || skinTone;
  const utTa = UNDERTONE_TA[undertone]?.labelTa || undertone;
  const ctTa = CONTRAST_TA[contrast]?.labelTa || contrast;
  return `உங்கள் தேர்வு (${stTa} · ${utTa} · ${ctTa}) அடிப்படையில் கீழே உள்ள ஆடை நிறங்களும் நகைப் பரிந்துரைகளும் தொகுக்கப்பட்டுள்ளன. இவை விருப்பத் தேர்வு ஆலோசனைகள் மட்டுமே—உங்களுக்கு தன்னம்பிக்கை தரும் எந்த நிறத்தையும் மகிழ்ச்சியுடன் அணியலாம்.`;
}

export function getDemoLookForProduct(
  temperature: string,
  recommendedUndertones: string[],
  dominantName: string
): DemoLookCard {
  const lower = (dominantName || "").toLowerCase();
  if (lower.includes("emerald") || lower.includes("green") || lower.includes("sage") || lower.includes("olive")) {
    return COLOUR_DEMO_LOOKS[2]; // Olive / Emerald
  }
  if (lower.includes("rose") || lower.includes("pink") || lower.includes("blush") || lower.includes("ivory")) {
    return COLOUR_DEMO_LOOKS[3]; // Neutral / Dusty Rose
  }
  if (lower.includes("lavender") || lower.includes("blue") || lower.includes("plum") || lower.includes("lilac")) {
    return COLOUR_DEMO_LOOKS[0]; // Cool / Lavender
  }
  if (lower.includes("terracotta") || lower.includes("mustard") || lower.includes("gold") || lower.includes("rust") || lower.includes("coral")) {
    return COLOUR_DEMO_LOOKS[1]; // Warm / Terracotta
  }
  if (recommendedUndertones?.includes("Olive")) return COLOUR_DEMO_LOOKS[2];
  if (temperature === "cool") return COLOUR_DEMO_LOOKS[0];
  if (temperature === "warm") return COLOUR_DEMO_LOOKS[1];
  return COLOUR_DEMO_LOOKS[3];
}
