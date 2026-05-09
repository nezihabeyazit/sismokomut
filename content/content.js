// ─── Supported real estate sites & listing page detection ─────────────────────
//
// Each entry defines:
//   listingPatterns  — URL patterns that identify a *property detail* page
//   realestatePaths  — URL keywords that confirm this is the real-estate section
//                      (some sites like sahibinden serve cars, electronics, etc.)
const SUPPORTED_SITES = {
  "sahibinden.com": {
    // Sahibinden listing detail pages always have /ilan/ in the path
    // AND must contain an emlak/konut/daire/arsa keyword (not cars, electronics)
    listingPatterns: [/\/ilan\//],
    realEstateKeywords: ["emlak", "konut", "daire", "villa", "arsa", "mustakil", "residence", "rezidans"],
  },
  "emlakjet.com": {
    listingPatterns: [/\/ilan\//, /\/konut\//, /\/arsa\//],
    realEstateKeywords: [], // all pages are real-estate
  },
  "hepsiemlak.com": {
    listingPatterns: [/\/ilan\//, /\/konut-/, /\/arsa-/],
    realEstateKeywords: [],
  },
  "hurriyet.com.tr": {
    listingPatterns: [/\/emlak\/ilan\//],
    realEstateKeywords: [],
  },
  "remax.com.tr": {
    listingPatterns: [/\/listing\//, /\/ilan\//],
    realEstateKeywords: [],
  },
  "zingat.com": {
    listingPatterns: [/\/ilan\//],
    realEstateKeywords: [],
  },
  "endeksa.com": {
    listingPatterns: [/\/ilan\//, /\/konut\//],
    realEstateKeywords: [],
  },
};

/**
 * Determines whether the current page is a supported real-estate listing.
 * Returns one of:
 *   "listing"          — valid property detail page, go ahead
 *   "wrong_page"       — on a supported site but not a listing detail page
 *   "wrong_category"   — on sahibinden/similar but in vehicles/electronics section
 *   "unsupported_site" — not on any known real-estate site
 */
function detectPageContext() {
  const url  = window.location.href;
  const host = window.location.hostname.replace(/^www\./, "");
  const path = window.location.pathname;

  const siteConfig = Object.entries(SUPPORTED_SITES).find(([domain]) =>
    host === domain || host.endsWith("." + domain)
  );

  if (!siteConfig) {
    return { status: "unsupported_site", host };
  }

  const [domain, config] = siteConfig;

  // Check if this is a listing detail URL
  const isListingUrl = config.listingPatterns.some(p => p.test(path));
  if (!isListingUrl) {
    return { status: "wrong_page", host: domain };
  }

  // For sites with multiple categories (sahibinden), check real-estate keywords in URL
  if (config.realEstateKeywords.length > 0) {
    const urlNorm = normalizeText(url);
    const isRealEstate = config.realEstateKeywords.some(kw => urlNorm.includes(kw));
    if (!isRealEstate) {
      return { status: "wrong_category", host: domain };
    }
  }

  return { status: "listing", host: domain };
}

// ─── Text utilities ────────────────────────────────────────────────────────────
function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c");
}

// ─── Inject badge stylesheet ───────────────────────────────────────────────────
(function injectStyles() {
  if (document.getElementById("sismokonut-styles")) return;
  const link = document.createElement("link");
  link.id = "sismokonut-styles";
  link.rel = "stylesheet";
  link.href = chrome.runtime.getURL("content/content.css");
  document.head.appendChild(link);
})();

// ─── Location data — clean, deduplicated, normalized map ──────────────────────
//
// Keys are already normalized (no Turkish chars). Values carry the display label
// and district. Longer / more specific names come first so the scan finds them
// before a shorter prefix would match.
//
// DELIBERATELY EXCLUDED: generic words that appear on every page regardless of
// real-estate context ("ataturk", "cumhuriyet", "istiklal", etc.)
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

// Pre-sorted: longer keys first to avoid short-prefix false matches
const LOCATION_KEYS_SORTED = Object.keys(IZMIR_LOCATION_MAP)
  .sort((a, b) => b.length - a.length);

// ─── Structured data extraction (JSON-LD) ─────────────────────────────────────
function extractFromJsonLd() {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent);
      const address =
        data?.address ||
        data?.offers?.seller?.address ||
        data?.location?.address;
      if (!address) continue;
      const addressText = normalizeText(
        [address.addressLocality, address.addressRegion, address.streetAddress]
          .filter(Boolean).join(" ")
      );
      const found = LOCATION_KEYS_SORTED.find(k => addressText.includes(k));
      if (found) return { key: found, source: "json-ld" };
    } catch {
      // malformed JSON-LD, skip
    }
  }
  return null;
}

// ─── Site-specific structured DOM selectors ───────────────────────────────────
const SITE_LOCATION_SELECTORS = [
  // sahibinden — breadcrumb contains district/neighborhood
  ".classifiedBreadcrumb a",
  ".classified-address",
  // emlakjet
  ".listing-location",
  ".address-info",
  // hepsiemlak
  ".listing-detail-address",
  // generic breadcrumbs
  "nav[aria-label*='breadcrumb'] a",
  ".breadcrumb a",
  '[itemtype*="BreadcrumbList"] [itemprop="name"]',
  // open graph
  'meta[property="og:description"]',
];

function extractFromSelectors() {
  for (const selector of SITE_LOCATION_SELECTORS) {
    const elements = document.querySelectorAll(selector);
    for (const el of elements) {
      const text = normalizeText(el.textContent || el.getAttribute("content") || "");
      const found = LOCATION_KEYS_SORTED.find(k => text.includes(k));
      if (found) return { key: found, source: "dom-selector" };
    }
  }
  return null;
}

// ─── Text pattern extraction (context-aware) ──────────────────────────────────
//
// Only looks for location names *after* an explicit address label.
// This avoids false positives from page chrome (nav links, footers, etc.)
function extractFromTextPatterns(pageText) {
  const norm = normalizeText(pageText);

  // Patterns that introduce an address value
  const ADDRESS_LABEL_RE = /(?:mahalle|ilce|ilcesi|semt|adres|konum|lokasyon|bolge)\s*[:\-–]?\s*/g;

  let match;
  while ((match = ADDRESS_LABEL_RE.exec(norm)) !== null) {
    // Look at the 60 chars after the label
    const window60 = norm.slice(match.index + match[0].length, match.index + match[0].length + 60);
    const found = LOCATION_KEYS_SORTED.find(k => window60.includes(k));
    if (found) return { key: found, source: "text-pattern" };
  }

  return null;
}

// ─── Fallback: whole-page keyword scan ────────────────────────────────────────
//
// Intentionally last resort. Uses sorted keys (longer first) to prefer
// specific names (e.g. "mavisehir") over district names (e.g. "karsiyaka").
function extractFromFullText(pageText) {
  const norm = normalizeText(pageText);
  const found = LOCATION_KEYS_SORTED.find(k => norm.includes(k));
  return found ? { key: found, source: "full-text-scan" } : null;
}

// ─── Master neighborhood extractor ────────────────────────────────────────────
function extractNeighborhood(pageText) {
  const result =
    extractFromJsonLd()           ||
    extractFromSelectors()        ||
    extractFromTextPatterns(pageText) ||
    extractFromFullText(pageText);

  if (!result) return { key: "unknown", label: "Tespit edilemedi", source: "none" };

  const meta = IZMIR_LOCATION_MAP[result.key];
  return {
    key:      result.key,
    label:    meta?.label    || result.key,
    district: meta?.district || null,
    source:   result.source,
  };
}

// ─── Building age extraction ───────────────────────────────────────────────────
function extractBuildingAge(pageText) {
  const norm = normalizeText(pageText);
  const currentYear = new Date().getFullYear();

  const patterns = [
    // "Bina Yaşı: 12"  or  "bina yaşı 12"
    { re: /bina yasi\s*[:\-]?\s*(\d{1,3})(?!\d)/, type: "age" },
    // "12 yaşında"
    { re: /(\d{1,3})\s*yasinda/, type: "age" },
    // "Yapım Yılı: 2005"  /  "inşaat yılı 2005"
    { re: /(?:yapim|insaat|yapi)\s*yili\s*[:\-]?\s*((?:19|20)\d{2})/, type: "year" },
    // standalone 4-digit year next to a build keyword
    { re: /(?:yapildi|uretildi|tarihli)[^\d]{0,10}((?:19|20)\d{2})/, type: "year" },
    // sahibinden: "2005 model" style (less reliable, try last)
    { re: /\b((?:19|20)\d{2})\s*(?:yili|yapim|insaat)/, type: "year" },
  ];

  for (const { re, type } of patterns) {
    const m = norm.match(re);
    if (!m || !m[1]) continue;
    const val = parseInt(m[1], 10);
    if (type === "year") {
      if (val >= 1900 && val <= currentYear) return currentYear - val;
    } else {
      if (val >= 0 && val <= 150) return val;
    }
  }
  return null;
}

// ─── Floor count extraction ────────────────────────────────────────────────────
function extractFloorCount(pageText) {
  const norm = normalizeText(pageText);

  const patterns = [
    /kat\s*sayisi\s*[:\-]?\s*(\d{1,3})/,
    /toplam\s*kat\s*[:\-]?\s*(\d{1,3})/,
    /(\d{1,3})\s*katli/,
    /(\d{1,3})\s*kat(?:\s+bina|\s+yapi)/,
  ];

  for (const re of patterns) {
    const m = norm.match(re);
    if (m && m[1]) {
      const val = Number(m[1]);
      // Sanity check: buildings don't realistically exceed 100 floors
      if (val >= 1 && val <= 100) return val;
    }
  }
  return null;
}

// ─── Building type extraction ──────────────────────────────────────────────────
function extractBuildingType(pageText) {
  const norm = normalizeText(pageText);
  if (norm.includes("betonarme")) return "betonarme";
  if (norm.includes("kagir"))     return "kagir";
  if (norm.includes("ahsap"))     return "ahsap";
  if (norm.includes("prefabrik")) return "prefabrik";
  if (norm.includes("celik"))     return "celik";
  return null;
}

// ─── Aggregate listing info ────────────────────────────────────────────────────
function extractListingInfo() {
  const pageText   = document.body.innerText || "";
  const locationResult = extractNeighborhood(pageText);

  return {
    pageTitle:    document.title,
    url:          window.location.href,
    neighborhood: locationResult.key,
    neighborhoodLabel: locationResult.label,
    neighborhoodDistrict: locationResult.district,
    locationSource: locationResult.source,
    buildingAge:  extractBuildingAge(pageText),
    floorCount:   extractFloorCount(pageText),
    buildingType: extractBuildingType(pageText),
  };
}

// ─── Bar color helper ──────────────────────────────────────────────────────────
function riskColor(value) {
  if (value >= 70) return "#ef4444";
  if (value >= 45) return "#f59e0b";
  return "#10b981";
}

// ─── Risk badge renderer ───────────────────────────────────────────────────────
function createRiskBadge(riskResult) {
  const existing = document.getElementById("sismokonut-risk-badge");
  if (existing) existing.remove();

  const badge = document.createElement("div");
  badge.id = "sismokonut-risk-badge";

  const warningHTML = (riskResult.warnings || [])
    .map(w => `
      <div class="sismokonut-warning">
        <span class="sismokonut-warning-icon">⚠️</span>
        <span class="sismokonut-warning-text">${w}</span>
      </div>`).join("");

  const factors = [
    { name: "Sismik Tehlike", value: riskResult.hazardScore },
    { name: "Hasar Geçmişi",  value: riskResult.damageHistoryScore },
    { name: "Zemin Sınıfı",   value: riskResult.groundClassScore },
    { name: "Bina Yaşı",      value: riskResult.ageScore },
  ].filter(f => f.value != null);

  badge.innerHTML = `
    <div class="sismokonut-badge-header">
      <span class="sismokonut-badge-logo">🏠 SismoKonut</span>
      <button class="sismokonut-badge-close" id="sismokonut-close-btn" title="Kapat">×</button>
    </div>
    <div class="sismokonut-badge-body">
      <div class="sismokonut-score-row">
        <div class="sismokonut-score-circle" id="sismokonut-circle">
          <span class="sismokonut-score-number" id="sismokonut-score-num">0</span>
          <span class="sismokonut-score-label">Risk/100</span>
        </div>
        <div class="sismokonut-risk-info">
          <p class="sismokonut-risk-level" style="color:${riskResult.color}">${riskResult.level}</p>
          <p class="sismokonut-risk-description">${riskResult.description}</p>
        </div>
      </div>

      <div class="sismokonut-meta">
        <div class="sismokonut-meta-item">
          <span class="sismokonut-meta-label">Mahalle</span>
          <span class="sismokonut-meta-value">${riskResult.neighborhoodLabel || "—"}</span>
        </div>
        <div class="sismokonut-meta-item">
          <span class="sismokonut-meta-label">Bina Yaşı</span>
          <span class="sismokonut-meta-value">${riskResult.buildingAge != null ? riskResult.buildingAge + " yıl" : "—"}</span>
        </div>
        <div class="sismokonut-meta-item">
          <span class="sismokonut-meta-label">Kat</span>
          <span class="sismokonut-meta-value">${riskResult.floorCount != null ? riskResult.floorCount : "—"}</span>
        </div>
      </div>

      <div class="sismokonut-divider"></div>

      <div class="sismokonut-factors-title">Risk Faktörleri</div>
      ${factors.map(f => `
        <div class="sismokonut-factor">
          <div class="sismokonut-factor-row">
            <span class="sismokonut-factor-name">${f.name}</span>
            <span class="sismokonut-factor-value">${f.value}</span>
          </div>
          <div class="sismokonut-bar">
            <div class="sismokonut-bar-fill" data-value="${f.value}" style="background:${riskColor(f.value)}"></div>
          </div>
        </div>`).join("")}

      ${warningHTML}
    </div>
  `;

  document.body.appendChild(badge);

  // Animate score
  const scoreEl = document.getElementById("sismokonut-score-num");
  const circle  = document.getElementById("sismokonut-circle");
  circle.style.borderColor = riskResult.color;
  let current = 0;
  const target = riskResult.finalScore;
  const step = Math.ceil(target / 30);
  const iv = setInterval(() => {
    current = Math.min(current + step, target);
    scoreEl.textContent = current;
    if (current >= target) clearInterval(iv);
  }, 30);

  // Animate bars
  setTimeout(() => {
    badge.querySelectorAll(".sismokonut-bar-fill").forEach(fill => {
      fill.style.width = `${fill.dataset.value}%`;
    });
  }, 100);

  document.getElementById("sismokonut-close-btn").addEventListener("click", () => badge.remove());
}

// ─── Message listener ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_LISTING_INFO") {
    const context = detectPageContext();
    if (context.status !== "listing") {
      // Communicate the context status so the popup can show the right message
      sendResponse({ success: false, contextStatus: context.status, host: context.host });
      return true;
    }
    const listingInfo = extractListingInfo();
    sendResponse({ success: true, data: listingInfo });
  }

  if (message.type === "SHOW_RISK_BADGE") {
    createRiskBadge(message.payload);
    sendResponse({ success: true });
  }

  return true;
});