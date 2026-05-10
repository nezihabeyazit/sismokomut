if (window.__sismokonutContentScriptLoaded) {
  console.log("SismoKonut content script zaten çalışıyor.");
} else {
  window.__sismokonutContentScriptLoaded = true;

  console.log("SismoKonut content script çalışıyor.");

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

  if (!match) return null;

  return Number(match[1]);
}

function parseBuildingAge(value) {
  if (!value) return null;

  const normalized = normalizeText(value);

  if (
    normalized.includes("0") ||
    normalized.includes("sifir") ||
    normalized.includes("oturuma hazir")
  ) {
    const zeroMatch = normalized.match(/\b0\b/);

    if (zeroMatch || normalized.includes("oturuma hazir")) {
      return 0;
    }
  }

  const rangeMatch = normalized.match(/(\d+)\s*[-–]\s*(\d+)/);

  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return Math.round((min + max) / 2);
  }

  const singleMatch = normalized.match(/(\d+)/);

  if (singleMatch) {
    return Number(singleMatch[1]);
  }

  return null;
}

function extractVisibleSahibindenDetailValue(labelNames) {
  const normalizedLabels = labelNames.map(normalizeText);

  const rows = [
    ...document.querySelectorAll(".classifiedInfoList li"),
    ...document.querySelectorAll("li"),
    ...document.querySelectorAll("tr")
  ];

  for (const row of rows) {
    const rowText = cleanValue(row.innerText);
    const normalizedRowText = normalizeText(rowText);

    const matchedLabel = normalizedLabels.find((label) =>
      normalizedRowText.startsWith(label)
    );

    if (!matchedLabel) continue;

    const strong = row.querySelector("strong");
    const span = row.querySelector("span");

    if (strong && span) {
      return cleanValue(span.innerText);
    }

    let value = rowText;

    for (const originalLabel of labelNames) {
      value = value.replace(new RegExp(originalLabel, "i"), "");
    }

    return cleanValue(value);
  }

  return null;
}

/* -------------------------------------------------------
   SAHİBİNDEN JSON VERİSİNDEN ÇEKME
   Sayfada gördüğümüz:
   <div id="gaPageViewTrackingJson" data-json="..."></div>
------------------------------------------------------- */

function getSahibindenTrackingData() {
  const trackingElement = document.getElementById("gaPageViewTrackingJson");
  const isSahibindenHost = window.location.hostname.includes("sahibinden.com");

  if (!trackingElement) {
    if (isSahibindenHost) {
      console.warn("SismoKonut: gaPageViewTrackingJson bulunamadı.");
    }
    return null;
  }

  const rawJson = trackingElement.getAttribute("data-json");

  if (!rawJson) {
    if (isSahibindenHost) {
      console.warn("SismoKonut: gaPageViewTrackingJson içindeki data-json boş.");
    }
    return null;
  }

  try {
    return JSON.parse(rawJson);
  } catch (error) {
    console.error("SismoKonut: Sahibinden JSON parse edilemedi.", error);
    return null;
  }
}

function findCustomVarValue(customVars, name) {
  if (!Array.isArray(customVars)) return null;

  const found = customVars.find((item) => item.name === name);

  return found ? found.value : null;
}

function isSahibindenListingPage() {
  return (
    window.location.hostname.includes("sahibinden.com") &&
    window.location.pathname.includes("/ilan/") &&
    window.location.pathname.includes("/detay")
  );
}

function extractSahibindenListingInfo() {
  const trackingData = getSahibindenTrackingData();

  if (!trackingData || !Array.isArray(trackingData.customVars)) {
    return null;
  }

  const customVars = trackingData.customVars;

  const city = findCustomVarValue(customVars, "loc2");
  const district = findCustomVarValue(customVars, "loc3");
  const subDistrict = findCustomVarValue(customVars, "loc4");
  const neighborhood = findCustomVarValue(customVars, "loc5");

  const rawBuildingAge =
    findCustomVarValue(customVars, "bina_yasi") ||
    findCustomVarValue(customVars, "bina_yas") ||
    extractVisibleSahibindenDetailValue(["Bina Yaşı", "Bina Yasi"]);

  const rawFloorCount =
    findCustomVarValue(customVars, "kat_sayisi") ||
    findCustomVarValue(customVars, "kat_sayısı") ||
    extractVisibleSahibindenDetailValue(["Kat Sayısı", "Kat Sayisi"]);

  const rawCurrentFloor =
    findCustomVarValue(customVars, "bulundugu_kat") ||
    findCustomVarValue(customVars, "bulunduğu_kat") ||
    extractVisibleSahibindenDetailValue(["Bulunduğu Kat", "Bulundugu Kat"]);

  const grossSquareMeter = findCustomVarValue(customVars, "m2_brut");
  const netSquareMeter = findCustomVarValue(customVars, "m2_net");
  const roomCount = findCustomVarValue(customVars, "oda_sayisi");
  const price = findCustomVarValue(customVars, "fiyat");

  const category1 = findCustomVarValue(customVars, "cat1");
  const category2 = findCustomVarValue(customVars, "cat2");
  const category3 = findCustomVarValue(customVars, "cat3");
  const category4 = findCustomVarValue(customVars, "cat4");
  const category5 = findCustomVarValue(customVars, "cat5");

  const normalizedCategory4 = normalizeText(category4);

  const isRealEstateListing =
    normalizeText(category1) === "emlak" ||
    window.location.href.includes("/ilan/emlak-");

  const isHousingListing =
    normalizeText(category2) === "konut" ||
    normalizedCategory4.includes("daire") ||
    normalizedCategory4.includes("villa") ||
    normalizedCategory4.includes("mustakil") ||
    normalizedCategory4.includes("müstakil");

  const heating = findCustomVarValue(customVars, "isitma");
  const bathroomCount = findCustomVarValue(customVars, "banyo_sayisi");
  const balcony = findCustomVarValue(customVars, "balkon");
  const elevator = findCustomVarValue(customVars, "asansor");
  const furnished = findCustomVarValue(customVars, "esyali");
  const usageStatus = findCustomVarValue(customVars, "kullanim_durumu");
  const creditAvailable = findCustomVarValue(customVars, "krediye_uygun");
  const deedStatus = findCustomVarValue(customVars, "tapu_durumu");

  return {
    source: "sahibinden-json",

    pageTitle: document.title,
    url: window.location.href,

    city,
    district,
    subDistrict,
    neighborhood,

    rawBuildingAge,
    buildingAge: parseBuildingAge(rawBuildingAge),

    rawFloorCount,
    floorCount: parseNumberFromValue(rawFloorCount),

    rawCurrentFloor,
    currentFloor: parseNumberFromValue(rawCurrentFloor),

    grossSquareMeter: parseNumberFromValue(grossSquareMeter),
    netSquareMeter: parseNumberFromValue(netSquareMeter),

    roomCount,
    price: parseNumberFromValue(price),

    category1,
    category2,
    category3,
    category4,
    category5,

    isSahibindenListing: isSahibindenListingPage(),
    isRealEstateListing,
    isHousingListing,
    isSupportedPage: isRealEstateListing,

    heating,
    bathroomCount: parseNumberFromValue(bathroomCount),
    balcony,
    elevator,
    furnished,
    usageStatus,
    creditAvailable,
    deedStatus
  };
}

/* -------------------------------------------------------
   FALLBACK: SAYFA METNİNDEN ÇEKME
   Sahibinden JSON bulunamazsa kullanılır.
------------------------------------------------------- */

function extractValueByLabel(labelNames) {
  const normalizedLabels = labelNames.map(normalizeText);

  const possibleContainers = [
    ...document.querySelectorAll("li"),
    ...document.querySelectorAll("tr"),
    ...document.querySelectorAll("div")
  ];

  for (const container of possibleContainers) {
    const text = cleanValue(container.innerText);
    const normalizedText = normalizeText(text);

    const matchedLabel = normalizedLabels.find((label) => {
      return normalizedText.startsWith(label) || normalizedText.includes(label);
    });

    if (!matchedLabel) continue;

    let value = "";

    const strong = container.querySelector("strong");
    const span = container.querySelector("span");

    if (strong && span) {
      value = cleanValue(span.innerText);
    } else {
      value = text;

      for (const originalLabel of labelNames) {
        value = value.replace(new RegExp(originalLabel, "i"), "");
      }

      value = cleanValue(value);
    }

    if (value && normalizeText(value) !== matchedLabel) {
      return value;
    }
  }

  return null;
}

function extractFromBreadcrumb() {
  const breadcrumbSelectors = [
    ".classifiedBreadCrumb",
    ".breadcrumb",
    "[class*='breadcrumb']",
    "[class*='BreadCrumb']"
  ];

  for (const selector of breadcrumbSelectors) {
    const element = document.querySelector(selector);

    if (!element) continue;

    const parts = cleanValue(element.innerText)
      .split(/[\n>\/]/)
      .map(cleanValue)
      .filter(Boolean);

    return parts;
  }

  return [];
}

function getIzmirDistricts() {
  return [
    "Aliağa",
    "Balçova",
    "Bayındır",
    "Bayraklı",
    "Bergama",
    "Beydağ",
    "Bornova",
    "Buca",
    "Çeşme",
    "Çiğli",
    "Dikili",
    "Foça",
    "Gaziemir",
    "Güzelbahçe",
    "Karabağlar",
    "Karaburun",
    "Karşıyaka",
    "Kemalpaşa",
    "Kınık",
    "Kiraz",
    "Konak",
    "Menderes",
    "Menemen",
    "Narlıdere",
    "Ödemiş",
    "Seferihisar",
    "Selçuk",
    "Tire",
    "Torbalı",
    "Urla"
  ];
}

function findDistrictFromBreadcrumb(parts) {
  const izmirDistricts = getIzmirDistricts();

  return (
    parts.find((part) =>
      izmirDistricts.some(
        (district) => normalizeText(district) === normalizeText(part)
      )
    ) || null
  );
}

function findNeighborhoodFromBreadcrumb(parts) {
  const neighborhoodPart = parts.find((part) => {
    const normalized = normalizeText(part);

    return (
      normalized.includes("mah") ||
      normalized.includes("mh") ||
      normalized.includes("mahalle") ||
      normalized.includes("mahallesi")
    );
  });

  return neighborhoodPart || null;
}

function extractLocationFromText() {
  const pageText = getPageText();
  const normalizedPageText = normalizeText(pageText);
  const izmirDistricts = getIzmirDistricts();

  const district = izmirDistricts.find((districtName) =>
    normalizedPageText.includes(normalizeText(districtName))
  );

  return {
    city: normalizedPageText.includes("izmir") ? "İzmir" : null,
    district: district || null,
    neighborhood: null
  };
}

function extractLocationFallback() {
  const city = extractValueByLabel(["İl", "İli", "Şehir"]) || null;

  const district = extractValueByLabel(["İlçe", "İlçesi"]) || null;

  const neighborhood =
    extractValueByLabel(["Mahalle", "Mahallesi", "Semt"]) || null;

  const breadcrumbParts = extractFromBreadcrumb();
  const fallbackLocation = extractLocationFromText();

  return {
    city: city || fallbackLocation.city || "İzmir",
    district:
      district ||
      fallbackLocation.district ||
      findDistrictFromBreadcrumb(breadcrumbParts),
    neighborhood:
      neighborhood || findNeighborhoodFromBreadcrumb(breadcrumbParts)
  };
}

function extractBuildingInfoFallback() {
  const rawBuildingAge = extractValueByLabel([
    "Bina Yaşı",
    "Bina Yasi",
    "Yaş",
    "Yas"
  ]);

  const rawFloorCount = extractValueByLabel([
    "Kat Sayısı",
    "Kat Sayisi",
    "Toplam Kat",
    "Kat adedi"
  ]);

  const rawCurrentFloor = extractValueByLabel([
    "Bulunduğu Kat",
    "Bulundugu Kat"
  ]);

  return {
    rawBuildingAge,
    buildingAge: parseBuildingAge(rawBuildingAge),

    rawFloorCount,
    floorCount: parseNumberFromValue(rawFloorCount),

    rawCurrentFloor,
    currentFloor: parseNumberFromValue(rawCurrentFloor)
  };
}

/* -------------------------------------------------------
   ANA VERİ ÇIKARMA FONKSİYONU
------------------------------------------------------- */

function extractListingInfo() {
  if (!isSahibindenListingPage()) {
    console.log("SismoKonut: Desteklenmeyen sayfa, veri çıkarma yapılmadı.");

    return {
      source: "unsupported-page",

      pageTitle: document.title,
      url: window.location.href,

      city: null,
      district: null,
      subDistrict: null,
      neighborhood: null,

      rawBuildingAge: null,
      buildingAge: null,

      rawFloorCount: null,
      floorCount: null,

      rawCurrentFloor: null,
      currentFloor: null,

      grossSquareMeter: null,
      netSquareMeter: null,
      roomCount: null,
      price: null,

      category1: null,
      category2: null,
      category3: null,
      category4: null,
      category5: null,

      isSahibindenListing: false,
      isRealEstateListing: false,
      isHousingListing: false,
      isSupportedPage: false
    };
  }

  const sahibindenInfo = extractSahibindenListingInfo();

  if (sahibindenInfo) {
    console.log("SismoKonut: Sahibinden JSON verisi bulundu.", sahibindenInfo);
    return sahibindenInfo;
  }

  console.warn(
    "SismoKonut: Sahibinden JSON bulunamadı. Fallback extraction kullanılacak."
  );

  const location = extractLocationFallback();
  const building = extractBuildingInfoFallback();
  const normalizedUrl = normalizeText(window.location.href);
  const normalizedPageText = normalizeText(getPageText());
  const isSahibindenListing = isSahibindenListingPage();
  const isRealEstateListing =
    isSahibindenListing && normalizedUrl.includes("/ilan/emlak-");
  const isHousingListing =
    isRealEstateListing &&
    (normalizedUrl.includes("konut") ||
      normalizedUrl.includes("daire") ||
      normalizedUrl.includes("villa") ||
      normalizedUrl.includes("mustakil") ||
      normalizedPageText.includes("bina yasi") ||
      normalizedPageText.includes("kat sayisi"));

  const fallbackInfo = {
    source: "fallback-text-extraction",

    pageTitle: document.title,
    url: window.location.href,

    city: location.city,
    district: location.district,
    subDistrict: null,
    neighborhood: location.neighborhood,

    rawBuildingAge: building.rawBuildingAge,
    buildingAge: building.buildingAge,

    rawFloorCount: building.rawFloorCount,
    floorCount: building.floorCount,

    rawCurrentFloor: building.rawCurrentFloor,
    currentFloor: building.currentFloor,

    grossSquareMeter: null,
    netSquareMeter: null,
    roomCount: null,
    price: null,

    category1: null,
    category2: null,
    category3: null,
    category4: null,
    category5: null,

    isSahibindenListing,
    isRealEstateListing,
    isHousingListing,
    isSupportedPage: isRealEstateListing
  };

  console.log("SismoKonut: Fallback veri sonucu:", fallbackInfo);

  return fallbackInfo;
}

/* -------------------------------------------------------
   SAYFA ÜZERİNE RİSK KARTI EKLEME
------------------------------------------------------- */

function createRiskBadge(riskResult) {
  const existingBadge = document.getElementById("sismokonut-risk-badge");

  if (existingBadge) {
    existingBadge.remove();
  }

  const badge = document.createElement("div");
  badge.id = "sismokonut-risk-badge";

  Object.assign(badge.style, {
    position: "fixed",
    top: "90px",
    right: "20px",
    zIndex: "999999",
    width: "280px",
    padding: "16px",
    borderRadius: "16px",
    background: "#ffffff",
    boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
    fontFamily: "Arial, sans-serif",
    border: `2px solid ${riskResult.color || "#ef4444"}`
  });

  const header = document.createElement("div");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "10px"
  });

  const title = document.createElement("div");
  title.textContent = "SismoKonut";
  Object.assign(title.style, {
    fontWeight: "900",
    fontSize: "16px",
    color: "#ef4444"
  });

  const closeButton = document.createElement("button");
  closeButton.id = "sismokonut-close-badge";
  closeButton.type = "button";
  closeButton.textContent = "×";
  Object.assign(closeButton.style, {
    border: "none",
    background: "#f3f4f6",
    color: "#111827",
    borderRadius: "999px",
    width: "24px",
    height: "24px",
    cursor: "pointer",
    fontWeight: "700"
  });

  header.append(title, closeButton);

  const label = document.createElement("div");
  label.textContent = "Deprem Risk Skoru";
  Object.assign(label.style, {
    fontSize: "13px",
    color: "#6b7280",
    marginBottom: "6px"
  });

  const score = document.createElement("div");
  score.textContent = `${riskResult.finalScore}/100`;
  Object.assign(score.style, {
    fontSize: "34px",
    fontWeight: "900",
    color: "#111827"
  });

  const level = document.createElement("div");
  level.textContent = riskResult.level || "-";
  Object.assign(level.style, {
    fontSize: "15px",
    fontWeight: "800",
    color: riskResult.color || "#ef4444",
    marginTop: "4px"
  });

  const details = document.createElement("div");
  Object.assign(details.style, {
    fontSize: "12px",
    color: "#4b5563",
    marginTop: "10px",
    lineHeight: "1.5"
  });

  const rows = [
    ["Konum", `${riskResult.district || "-"} / ${riskResult.neighborhoodLabel || "-"}`],
    ["Bina Yaşı", riskResult.buildingAge ?? "-"],
    ["Kat Sayısı", riskResult.floorCount ?? "-"]
  ];

  rows.forEach(([rowLabel, value], index) => {
    const strong = document.createElement("strong");
    strong.textContent = `${rowLabel}: `;
    details.append(strong, document.createTextNode(String(value)));

    if (index < rows.length - 1) {
      details.append(document.createElement("br"));
    }
  });

  let dataStatus = null;

  if (riskResult.hasNeighborhoodRisk === false) {
    dataStatus = document.createElement("div");
    dataStatus.textContent =
      "Mahalle verisi bulunamadı; varsayılan İzmir risk profili kullanıldı.";
    Object.assign(dataStatus.style, {
      fontSize: "11px",
      color: "#9a3412",
      marginTop: "10px",
      padding: "8px",
      background: "#fff7ed",
      borderLeft: "3px solid #f59e0b",
      borderRadius: "8px"
    });
  }

  let suitabilityStatus = null;

  if (riskResult.isHousingListing === false) {
    suitabilityStatus = document.createElement("div");
    suitabilityStatus.textContent =
      "Bu ilan konut/daire ilanı gibi görünmüyor. Bazı bina bilgileri eksik olabilir.";
    Object.assign(suitabilityStatus.style, {
      fontSize: "11px",
      color: "#9a3412",
      marginTop: "10px",
      padding: "8px",
      background: "#fff7ed",
      borderLeft: "3px solid #f59e0b",
      borderRadius: "8px"
    });
  }

  const disclaimer = document.createElement("div");
  disclaimer.textContent =
    "Bu skor bilgilendirme amaçlıdır. Resmi deprem, zemin veya yapı güvenliği raporu yerine geçmez.";
  Object.assign(disclaimer.style, {
    fontSize: "11px",
    color: "#6b7280",
    marginTop: "10px",
    padding: "8px",
    background: "#fef2f2",
    borderLeft: "3px solid #ef4444",
    borderRadius: "8px"
  });

  badge.append(header, label, score, level, details);

  if (dataStatus) {
    badge.append(dataStatus);
  }

  if (suitabilityStatus) {
    badge.append(suitabilityStatus);
  }

  badge.append(disclaimer);

  document.body.appendChild(badge);

  if (closeButton) {
    closeButton.addEventListener("click", () => {
      badge.remove();
    });
  }
}

/* -------------------------------------------------------
   POPUP İLE MESAJLAŞMA
------------------------------------------------------- */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_LISTING_INFO") {
    const listingInfo = extractListingInfo();

    console.log("SismoKonut extracted listing info:", listingInfo);

    sendResponse({
      success: true,
      data: listingInfo
    });

    return true;
  }

  if (message.type === "SHOW_RISK_BADGE") {
    createRiskBadge(message.payload);

    sendResponse({
      success: true
    });

    return true;
  }

  return true;
});
}
