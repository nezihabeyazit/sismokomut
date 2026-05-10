let lastRiskResult = null;

const analyzeBtn = document.getElementById("analyzeBtn");
const showOnPageBtn = document.getElementById("showOnPageBtn");
const resultBox = document.getElementById("result");
const errorBox = document.getElementById("errorBox");
const warningBox = document.getElementById("warningBox");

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

function getRiskLookupKey(value) {
  return normalizeText(value)
    .replace(/\bmahallesi\b/g, "")
    .replace(/\bmahalle\b/g, "")
    .replace(/\bmah\b/g, "")
    .replace(/\bmh\b/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findNeighborhoodRisk(riskData, neighborhoodKey) {
  if (!neighborhoodKey) return null;

  if (riskData[neighborhoodKey]) {
    return {
      key: neighborhoodKey,
      risk: riskData[neighborhoodKey]
    };
  }

  const matchedKey = Object.keys(riskData).find((riskKey) => {
    return neighborhoodKey.includes(riskKey) || riskKey.includes(neighborhoodKey);
  });

  return matchedKey
    ? {
        key: matchedKey,
        risk: riskData[matchedKey]
      }
    : null;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true
  });

  return tab;
}

function isSupportedTab(tab) {
  return Boolean(tab?.id && /^https?:\/\//i.test(tab.url || ""));
}

function isSahibindenDetailUrl(url) {
  return (
    String(url || "").includes("sahibinden.com/ilan/") &&
    String(url || "").includes("/detay")
  );
}

async function ensureContentScript(tab) {
  await chrome.scripting.executeScript({
    target: {
      tabId: tab.id
    },
    files: ["content/content.js"]
  });
}

async function sendMessageToActiveTab(message) {
  const tab = await getActiveTab();

  if (!isSupportedTab(tab)) {
    throw new Error("Bu sayfada ilan analizi çalıştırılamaz. Lütfen bir emlak ilanı sayfası aç.");
  }

  if (!isSahibindenDetailUrl(tab.url)) {
    throw new Error(
      "Bu sayfa bir Sahibinden ilan detay sayfası değil. Lütfen bir konut ilanı açıp tekrar deneyin."
    );
  }

  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (error) {
    await ensureContentScript(tab);
    return chrome.tabs.sendMessage(tab.id, message);
  }
}

async function getListingInfoFromPage() {
  const tab = await getActiveTab();

  if (!isSahibindenDetailUrl(tab?.url)) {
    throw new Error(
      "Bu sayfa bir Sahibinden ilan detay sayfası değil. Lütfen Sahibinden üzerinde bir İzmir konut ilanı açıp tekrar deneyin."
    );
  }

  let response;

  try {
    response = await chrome.tabs.sendMessage(tab.id, {
      type: "GET_LISTING_INFO"
    });
  } catch (error) {
    await chrome.scripting.executeScript({
      target: {
        tabId: tab.id
      },
      files: ["content/content.js"]
    });

    response = await chrome.tabs.sendMessage(tab.id, {
      type: "GET_LISTING_INFO"
    });
  }

  if (!response || !response.success) {
    throw new Error("İlan bilgileri okunamadı.");
  }

  return response.data;
}

function isSahibindenListingInfo(listingInfo) {
  const listingUrl = String(listingInfo?.url || "");

  return (
    listingInfo?.isSahibindenListing ||
    isSahibindenDetailUrl(listingUrl)
  );
}

function assertListingDetailPage(listingInfo) {
  const listingUrl = String(listingInfo?.url || "");

  if (!isSahibindenDetailUrl(listingUrl)) {
    throw new Error(
      "Bu sayfa bir ilan detay sayfası değil.\nLütfen Sahibinden üzerinde bir konut ilanı açıp tekrar deneyin."
    );
  }
}

function assertSupportedListingPage(listingInfo) {
  const listingUrl = String(listingInfo?.url || "");

  if (!listingInfo?.isSupportedPage && !listingUrl.includes("sahibinden.com/ilan/")) {
    throw new Error(
      "Bu sayfa desteklenen bir emlak ilanı sayfası değil. Lütfen Sahibinden üzerinde bir konut ilanı açın."
    );
  }

  if (
    listingInfo?.source === "fallback-text-extraction" &&
    !listingUrl.includes("sahibinden.com/ilan/")
  ) {
    throw new Error(
      "Bu sayfadan ilan bilgisi okunamadı. Lütfen desteklenen bir Sahibinden ilan sayfasında deneyin."
    );
  }
}

function assertSupportedCity(listingInfo) {
  if (listingInfo.city && normalizeText(listingInfo.city) !== "izmir") {
    throw new Error(
      "Bu MVP şu anda yalnızca İzmir konut ilanları için çalışmaktadır.\nLütfen İzmir'deki bir Sahibinden konut ilanı açın."
    );
  }
}

async function loadRiskData() {
  const url = chrome.runtime.getURL("data/izmir-risk-data.json");
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Risk veri dosyası okunamadı.");
  }

  return response.json();
}

function calculateAgeScore(buildingAge) {
  if (buildingAge === null || Number.isNaN(buildingAge)) {
    return 50;
  }

  if (buildingAge >= 40) return 90;
  if (buildingAge >= 25) return 75;
  if (buildingAge >= 15) return 55;
  if (buildingAge >= 5) return 35;
  return 20;
}

function calculateFloorScore(floorCount) {
  if (floorCount === null || Number.isNaN(floorCount)) {
    return 50;
  }

  if (floorCount >= 15) return 85;
  if (floorCount >= 10) return 70;
  if (floorCount >= 6) return 50;
  if (floorCount >= 3) return 35;
  return 20;
}

function getRiskLevel(score) {
  if (score >= 70) {
    return {
      level: "Yüksek Risk",
      color: "#ef4444",
      description: "Bu ilan için deprem riski yüksek görünüyor. Detaylı inceleme önerilir."
    };
  }

  if (score >= 45) {
    return {
      level: "Orta Risk",
      color: "#f59e0b",
      description: "Bu ilan için orta seviyede risk sinyali var. Bina bilgileri kontrol edilmeli."
    };
  }

  return {
    level: "Düşük Risk",
    color: "#10b981",
    description: "Bu ilan için mevcut verilere göre risk seviyesi düşük görünüyor."
  };
}

function calculateRiskScore(listingInfo, riskData) {
  const neighborhoodKey = getRiskLookupKey(listingInfo.neighborhood);
  const neighborhoodMatch = findNeighborhoodRisk(riskData, neighborhoodKey);
  const neighborhoodRisk = neighborhoodMatch?.risk;

  const defaultRisk = {
    district: "Bilinmiyor",
    hazardScore: 60,
    damageHistoryScore: 50,
    populationDensityScore: 50,
    buildingDensityScore: 50
  };

  const data = neighborhoodRisk || defaultRisk;
  const hasNeighborhoodRisk = Boolean(neighborhoodRisk);

  const ageScore = calculateAgeScore(listingInfo.buildingAge);
  const floorScore = calculateFloorScore(listingInfo.floorCount);

  const finalScore = Math.round(
    data.hazardScore * 0.35 +
    data.damageHistoryScore * 0.25 +
    data.populationDensityScore * 0.10 +
    data.buildingDensityScore * 0.10 +
    ageScore * 0.12 +
    floorScore * 0.08
  );

  const levelInfo = getRiskLevel(finalScore);

  return {
    finalScore,
    level: levelInfo.level,
    color: levelInfo.color,
    description: levelInfo.description,
    district: data.district || listingInfo.district || "Bilinmiyor",
    neighborhood: listingInfo.neighborhood,
    neighborhoodLabel:
      !listingInfo.neighborhood || listingInfo.neighborhood === "unknown"
        ? "Tespit edilemedi"
        : listingInfo.neighborhood,
    neighborhoodKey: neighborhoodMatch?.key || neighborhoodKey,
    hasNeighborhoodRisk,
    warningMessage: listingInfo.warningMessage || null,
    category1: listingInfo.category1,
    category2: listingInfo.category2,
    category3: listingInfo.category3,
    category4: listingInfo.category4,
    category5: listingInfo.category5,
    isHousingListing: Boolean(listingInfo.isHousingListing),
    isSupportedPage: Boolean(listingInfo.isSupportedPage),
    categoryLabel: [listingInfo.category1, listingInfo.category2, listingInfo.category3, listingInfo.category4]
      .filter(Boolean)
      .join(" / "),
    buildingAge: listingInfo.buildingAge,
    floorCount: listingInfo.floorCount,
    hazardScore: data.hazardScore,
    damageHistoryScore: data.damageHistoryScore,
    populationDensityScore: data.populationDensityScore,
    buildingDensityScore: data.buildingDensityScore,
    ageScore,
    floorScore
  };
}

function setBar(id, value) {
  const bar = document.getElementById(id);
  const safeValue = Math.max(0, Math.min(100, Number(value) || 0));
  bar.style.width = `${safeValue}%`;
}

function renderResult(riskResult) {
  resultBox.classList.remove("hidden");

  document.getElementById("riskScore").textContent = riskResult.finalScore;
  document.getElementById("riskLevel").textContent = riskResult.level;
  document.getElementById("riskLevel").style.color = riskResult.color;
  document.getElementById("riskDescription").textContent = riskResult.description;
  const warningBox = document.getElementById("warningBox");

  if (riskResult.warningMessage) {
    warningBox.textContent = riskResult.warningMessage;
    warningBox.classList.remove("hidden");
  } else {
    warningBox.textContent = "";
    warningBox.classList.add("hidden");
  }

  document.getElementById("dataStatus").textContent = riskResult.hasNeighborhoodRisk
    ? "Mahalle bazlı veri eşleşti."
    : "Mahalle verisi bulunamadı; varsayılan İzmir risk profili kullanıldı.";

  document.getElementById("neighborhood").textContent = riskResult.neighborhoodLabel;
  document.getElementById("buildingAge").textContent =
    riskResult.buildingAge === null ? "-" : riskResult.buildingAge;
  document.getElementById("floorCount").textContent =
    riskResult.floorCount === null ? "-" : riskResult.floorCount;

  setBar("hazardBar", riskResult.hazardScore);
  setBar("damageBar", riskResult.damageHistoryScore);
  setBar("ageBar", riskResult.ageScore);
  setBar("floorBar", riskResult.floorScore);

  const scoreCircle = document.querySelector(".score-circle");
  scoreCircle.style.borderColor = riskResult.color;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");

  if (resultBox) {
    resultBox.classList.add("hidden");
  }

  lastRiskResult = null;
}

function clearError() {
  errorBox.textContent = "";
  errorBox.classList.add("hidden");
}

function clearWarning() {
  warningBox.textContent = "";
  warningBox.classList.add("hidden");
}

function resetResult() {
  lastRiskResult = null;
  resultBox.classList.add("hidden");
}

analyzeBtn.addEventListener("click", async () => {
  try {
    clearError();
    clearWarning();
    analyzeBtn.textContent = "Analiz ediliyor...";
    analyzeBtn.disabled = true;

    const listingInfo = await getListingInfoFromPage();
    assertListingDetailPage(listingInfo);
    assertSupportedListingPage(listingInfo);
    assertSupportedCity(listingInfo);

    if (isSahibindenListingInfo(listingInfo) && !listingInfo.isHousingListing) {
      listingInfo.warningMessage =
        "Bu ilan konut/daire ilanı gibi görünmüyor. Bazı bina bilgileri eksik olabilir.";
    }

    const riskData = await loadRiskData();
    const riskResult = calculateRiskScore(listingInfo, riskData);

    lastRiskResult = riskResult;
    renderResult(riskResult);
  } catch (error) {
    resetResult();
    showError(error.message || "Beklenmeyen bir hata oluştu.");
  } finally {
    analyzeBtn.textContent = "İlanı Analiz Et";
    analyzeBtn.disabled = false;
  }
});

showOnPageBtn.addEventListener("click", async () => {
  try {
    if (!lastRiskResult) {
      showError("Önce ilanı analiz etmelisin.");
      return;
    }

    await sendMessageToActiveTab({
      type: "SHOW_RISK_BADGE",
      payload: lastRiskResult
    });
  } catch (error) {
    showError("Risk kartı sayfaya eklenemedi.");
  }
});
