if (window.__sismokonutContentScriptLoaded) {
  console.log("SismoKonut content script zaten çalışıyor.");
} else {
  window.__sismokonutContentScriptLoaded = true;

/* -------------------------------------------------------
   GENEL YARDIMCI FONKSİYONLAR
------------------------------------------------------- */

function normalizeText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c")
    .trim();
}

function cleanValue(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function getPageText() {
  return document.body.innerText || "";
}

function parseNumberFromValue(value) {
  if (!value) return null;
  const match = String(value).replaceAll(".", "").match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function parseBuildingAge(value) {
  if (!value) return null;
  const normalized = normalizeText(value);
  if (normalized.includes("0") || normalized.includes("sifir") || normalized.includes("oturuma hazir")) {
    return 0;
  }
  const rangeMatch = normalized.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return Math.round((min + max) / 2);
  }
  const singleMatch = normalized.match(/(\d+)/);
  return singleMatch ? Number(singleMatch[1]) : null;
}

/* -------------------------------------------------------
   SAHİBİNDEN ÖZEL VERİ ÇIKARMA (JSON-LD & DOM)
------------------------------------------------------- */

const SUPPORTED_DOMAINS = ["sahibinden.com", "emlakjet.com", "hepsiemlak.com", "zingat.com", "endeksa.com", "remax.com.tr"];

function isSahibindenListingPage() {
  const host = window.location.hostname;
  return host.includes("sahibinden.com") && (window.location.pathname.includes("/ilan/") || window.location.pathname.includes("/listing/"));
}

function detectPageContext() {
  const host = window.location.hostname.toLowerCase();
  const isSupportedDomain = SUPPORTED_DOMAINS.some(d => host.includes(d));
  
  if (!isSupportedDomain) {
    return "unsupported_site";
  }

  // Check if it's a listing page for known sites
  const path = window.location.pathname.toLowerCase();
  const isListing = path.includes("/ilan/") || path.includes("/listing/") || path.includes("/detay/") || path.includes("-ilani/");
  
  if (!isListing) {
    return "wrong_page";
  }

  return "listing";
}

function findCustomVarValue(vars, key) {
  const v = vars.find(v => v.name === key);
  return v ? v.value : null;
}

function extractSahibindenListingInfo() {
  const scripts = Array.from(document.querySelectorAll("script"));
  const configScript = scripts.find(s => s.textContent.includes("window.offlineConfig"));
  
  if (!configScript) return null;

  try {
    const text = configScript.textContent;
    const jsonMatch = text.match(/window\.offlineConfig\s*=\s*({.*?});/s);
    if (!jsonMatch) return null;

    const config = JSON.parse(jsonMatch[1]);
    const detail = config.detailView || {};
    const customVars = detail.customVars || [];

    const city = findCustomVarValue(customVars, "il");
    const district = findCustomVarValue(customVars, "ilce");
    const neighborhood = findCustomVarValue(customVars, "mahalle");
    const rawBuildingAge = findCustomVarValue(customVars, "bina_yasi");
    const rawFloorCount = findCustomVarValue(customVars, "kat_sayisi");
    
    const cat1 = findCustomVarValue(customVars, "cat1");
    const cat2 = findCustomVarValue(customVars, "cat2");
    
    // category1 is usually "emlak", category2 is usually "konut" or "is-yeri"
    const isRealEstateListing = normalizeText(cat1) === "emlak" || window.location.href.includes("/emlak-");
    const isHousingListing = isRealEstateListing && (normalizeText(cat2) === "konut" || normalizeText(cat2) === "yazlik");

    return {
      source: "sahibinden-json",
      pageTitle: document.title,
      url: window.location.href,
      city,
      district,
      neighborhood,
      neighborhoodLabel: neighborhood,
      buildingAge: parseBuildingAge(rawBuildingAge),
      floorCount: parseNumberFromValue(rawFloorCount),
      isSahibindenListing: true,
      isSupportedPage: true,
      isHousingListing
    };
  } catch (e) {
    console.error("SismoKonut: JSON parse error", e);
    return null;
  }
}

/* -------------------------------------------------------
   FALLBACK & MULTI-SITE DESTEĞİ
------------------------------------------------------- */

const IZMIR_LOCATION_MAP = {
  // ── Districts (İlçeler) ────────────────────────────────────────────────────
  "alsancak":    { label: "Alsancak",    district: "Konak"     },
  "bostanli":    { label: "Bostanlı",    district: "Karşıyaka" },
  "karsiyaka":   { label: "Karşıyaka",   district: "Karşıyaka" },
  "mavisehir":   { label: "Mavişehir",   district: "Karşıyaka" },
  "bayrakli":    { label: "Bayraklı",    district: "Bayraklı"  },
  "bornova":     { label: "Bornova",     district: "Bornova"   },
  "buca":        { label: "Buca",        district: "Buca"      },
  "cigli":       { label: "Çiğli",       district: "Çiğli"     },
  "konak":       { label: "Konak",       district: "Konak"     },
  "karabaglar":  { label: "Karabağlar",  district: "Karabağlar"},
  "gaziemir":    { label: "Gaziemir",    district: "Gaziemir"  },
  "narlidere":   { label: "Narlıdere",   district: "Narlıdere" },
  "guzelbahce":  { label: "Güzelbahçe",  district: "Güzelbahçe"},
  "balcova":     { label: "Balçova",     district: "Balçova"   },
  "aliaga":      { label: "Aliağa",      district: "Aliağa"    },
  "bergama":     { label: "Bergama",     district: "Bergama"   },
  "cesme":       { label: "Çeşme",       district: "Çeşme"     },
  "dikili":      { label: "Dikili",      district: "Dikili"    },
  "foca":        { label: "Foça",        district: "Foça"      },
  "kemalpasa":   { label: "Kemalpaşa",   district: "Kemalpaşa" },
  "menemen":     { label: "Menemen",     district: "Menemen"   },
  "odemis":      { label: "Ödemiş",      district: "Ödemiş"    },
  "seferihisar": { label: "Seferihisar", district: "Seferihisar"},
  "selcuk":      { label: "Selçuk",      district: "Selçuk"    },
  "tire":        { label: "Tire",        district: "Tire"      },
  "torbali":     { label: "Torbalı",     district: "Torbalı"   },
  "urla":        { label: "Urla",        district: "Urla"      },
  // ── Key neighborhoods / beldeler ──────────────────────────────────────────
  "hatay":       { label: "Hatay",       district: "Karabağlar"},
  "gundogdu":    { label: "Gündoğdu",    district: "Konak"     },
  "uckuyular":   { label: "Üçkuyular",   district: "Konak"     },
  "inciralti":   { label: "İnciraltı",   district: "Balçova"   },
  "guzelyali":   { label: "Güzelyalı",   district: "Konak"     },
  "bozyaka":     { label: "Bozyaka",     district: "Karabağlar"},
  "sirinyer":    { label: "Şirinyer",    district: "Buca"      },
  "uzundere":    { label: "Uzundere",    district: "Buca"      },
  "sasali":      { label: "Şaşalı",      district: "Çiğli"     },
  "evka":        { label: "Evka",        district: "Bornova"   },
  "atakent":     { label: "Atakent",     district: "Karabağlar"},
  "camlibel":    { label: "Çamlıbel",    district: "Bornova"   },
  "kordon":      { label: "Kordon",      district: "Konak"     },
  "pasaport":    { label: "Pasaport",    district: "Konak"     },
  "yamanlar":    { label: "Yamanlar",    district: "Bornova"   },
  "yesilova":    { label: "Yeşilova",    district: "Buca"      },
  "bosna":       { label: "Bosna",       district: "Buca"      },
};

const LOCATION_KEYS = Object.keys(IZMIR_LOCATION_MAP).sort((a,b) => b.length - a.length);

function extractFromJsonLd() {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent);
      const address = data?.address || data?.offers?.seller?.address || data?.location?.address;
      if (!address) continue;
      const text = normalizeText([address.addressLocality, address.addressRegion, address.streetAddress].filter(Boolean).join(" "));
      const found = LOCATION_KEYS.find(k => text.includes(k));
      if (found) return { key: found, source: "json-ld" };
    } catch (e) {}
  }
  return null;
}

function extractFromSelectors() {
  const selectors = [
    ".classifiedBreadcrumb a", ".classified-address", ".listing-location", ".address-info", 
    ".listing-detail-address", "nav[aria-label*='breadcrumb'] a", ".breadcrumb a", 
    '[itemtype*="BreadcrumbList"] [itemprop="name"]', 'meta[property="og:description"]'
  ];
  for (const sel of selectors) {
    const els = document.querySelectorAll(sel);
    for (const el of els) {
      const text = normalizeText(el.textContent || el.getAttribute("content") || "");
      const found = LOCATION_KEYS.find(k => text.includes(k));
      if (found) return { key: found, source: "dom-selector" };
    }
  }
  return null;
}

function extractFromTextPatterns(pageText) {
  const norm = normalizeText(pageText);
  const patterns = [
    /(?:mahalle|mah|ilce|semt|adres|konum|lokasyon|bolge)\s*[:\-–]?\s*([a-zğüşıöç\s]{3,30})/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(norm)) !== null) {
      const windowText = m[1].trim();
      const found = LOCATION_KEYS.find(k => windowText.includes(k));
      if (found) return { key: found, source: "text-pattern" };
    }
  }
  return null;
}

function extractNeighborhoodFallback(pageText) {
  const jsonLd = extractFromJsonLd();
  if (jsonLd) return { key: jsonLd.key, label: IZMIR_LOCATION_MAP[jsonLd.key].label, district: IZMIR_LOCATION_MAP[jsonLd.key].district, source: "json-ld" };

  const selectors = extractFromSelectors();
  if (selectors) return { key: selectors.key, label: IZMIR_LOCATION_MAP[selectors.key].label, district: IZMIR_LOCATION_MAP[selectors.key].district, source: "dom-selector" };

  const patterns = extractFromTextPatterns(pageText);
  if (patterns) return { key: patterns.key, label: IZMIR_LOCATION_MAP[patterns.key].label, district: IZMIR_LOCATION_MAP[patterns.key].district, source: "text-pattern" };

  const norm = normalizeText(pageText);
  const found = LOCATION_KEYS.find(k => norm.includes(k));
  if (found) {
    return { key: found, label: IZMIR_LOCATION_MAP[found].label, district: IZMIR_LOCATION_MAP[found].district, source: "full-text-scan" };
  }
  return { key: "unknown", label: "Tespit edilemedi", district: null, source: "none" };
}

function extractListingInfo() {
  const context = detectPageContext();
  if (context !== "listing") {
    return {
      source: context, // unsupported_site or wrong_page
      pageTitle: document.title,
      url: window.location.href,
      isSupportedPage: false
    };
  }

  // Try Sahibinden specific logic first
  if (isSahibindenListingPage()) {
    const info = extractSahibindenListingInfo();
    if (info) return info;
  }

  // General Fallback (for other sites or if Sahibinden JSON fails)
  const pageText = getPageText();
  const loc = extractNeighborhoodFallback(pageText);
  
  // Basic building age/floor regexes
  const ageMatch = normalizeText(pageText).match(/bina yasi\s*[:\-]?\s*(\d+)/);
  const floorMatch = normalizeText(pageText).match(/kat sayisi\s*[:\-]?\s*(\d+)/);

  const normUrl = window.location.href.toLowerCase();
  const isHousingListing = normUrl.includes("konut") || normUrl.includes("emlak") || normUrl.includes("daire") || normUrl.includes("villa") || ageMatch != null;

  return {
    source: isSahibindenListingPage() ? "sahibinden-fallback" : "general-extraction",
    pageTitle: document.title,
    url: window.location.href,
    city: normalizeText(pageText).includes("izmir") ? "İzmir" : null,
    district: loc.district,
    neighborhood: loc.key,
    neighborhoodLabel: loc.label,
    buildingAge: ageMatch ? parseInt(ageMatch[1]) : null,
    floorCount: floorMatch ? parseInt(floorMatch[1]) : null,
    isSupportedPage: true,
    isHousingListing
  };
}

/* -------------------------------------------------------
   MESSAGE LISTENER
------------------------------------------------------- */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_LISTING_INFO") {
    const info = extractListingInfo();
    sendResponse({ success: true, data: info });
  }

  if (message.type === "SHOW_RISK_BADGE") {
    // We can keep the existing badge creation logic or adopt neziha's.
    // For now, let's keep it simple as the user focused on parsing.
    console.log("SHOW_RISK_BADGE not implemented in this simplified script yet, use popup.");
    sendResponse({ success: true });
  }
  return true;
});

}