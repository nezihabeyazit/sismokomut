let lastRiskResult = null;

const analyzeBtn = document.getElementById("analyzeBtn");
const showOnPageBtn = document.getElementById("showOnPageBtn");
const resultBox = document.getElementById("result");
const errorBox = document.getElementById("errorBox");

function normalizeText(text) {
  return String(text || "")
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

  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (error) {
    await ensureContentScript(tab);
    return chrome.tabs.sendMessage(tab.id, message);
  }
}

async function getListingInfoFromPage() {
  const response = await sendMessageToActiveTab({
    type: "GET_LISTING_INFO"
  });

  if (!response || !response.success) {
    throw new Error("İlan bilgileri okunamadı.");
  }

  return response.data;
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
}

function clearError() {
  errorBox.textContent = "";
  errorBox.classList.add("hidden");
}

analyzeBtn.addEventListener("click", async () => {
  try {
    clearError();
    analyzeBtn.textContent = "Analiz ediliyor...";
    analyzeBtn.disabled = true;

    const listingInfo = await getListingInfoFromPage();
    const riskData = await loadRiskData();
    const riskResult = calculateRiskScore(listingInfo, riskData);

    lastRiskResult = riskResult;
    renderResult(riskResult);
  } catch (error) {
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
