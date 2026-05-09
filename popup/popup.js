let lastRiskResult = null;

const analyzeBtn          = document.getElementById("analyzeBtn");
const showOnPageBtn       = document.getElementById("showOnPageBtn");
const resultBox           = document.getElementById("result");
const errorBox            = document.getElementById("errorBox");
const contextWarningBox   = document.getElementById("contextWarning");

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

// ─── Browser tab helpers ───────────────────────────────────────────────────────
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function getListingInfoFromPage() {
  const tab = await getActiveTab();
  const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_LISTING_INFO" });

  // Content script not injected (e.g. chrome:// pages)
  if (!response) {
    throw { contextStatus: "unsupported_site", host: new URL(tab.url).hostname };
  }

  // Content script returned a context error
  if (!response.success) {
    throw { contextStatus: response.contextStatus, host: response.host };
  }

  return response.data;
}

// ─── Risk data loader ──────────────────────────────────────────────────────────
async function loadRiskData() {
  const url = chrome.runtime.getURL("data/izmir-risk-data.json");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Risk veri dosyası okunamadı.");
  return response.json();
}

// ─── Scoring functions ─────────────────────────────────────────────────────────
function calculateAgeScore(buildingAge) {
  if (buildingAge === null || Number.isNaN(buildingAge)) return 50;
  if (buildingAge >= 40) return 90;
  if (buildingAge >= 25) return 75;
  if (buildingAge >= 15) return 55;
  if (buildingAge >= 5)  return 35;
  return 20;
}

function calculateFloorScore(floorCount) {
  if (floorCount === null || Number.isNaN(floorCount)) return 50;
  if (floorCount >= 15) return 85;
  if (floorCount >= 10) return 70;
  if (floorCount >= 6)  return 50;
  if (floorCount >= 3)  return 35;
  return 20;
}

function getRiskLevel(score) {
  if (score >= 70) {
    return {
      level: "Yüksek Risk",
      color: "#ef4444",
      description: "Bu ilan için deprem riski yüksek görünüyor. Detaylı yapı incelemesi ve zemin etüdü önerilir."
    };
  }
  if (score >= 45) {
    return {
      level: "Orta Risk",
      color: "#f59e0b",
      description: "Bu ilan için orta seviyede risk sinyali var. Bina bilgileri ve deprem sigortası kontrol edilmeli."
    };
  }
  return {
    level: "Düşük Risk",
    color: "#10b981",
    description: "Mevcut verilere göre risk seviyesi düşük görünüyor. Yine de bina denetim raporunu isteyin."
  };
}

// ─── Actionable warnings generator ────────────────────────────────────────────
function generateWarnings(listingInfo, data) {
  const warnings = [];

  if (listingInfo.buildingAge != null && listingInfo.buildingAge >= 25) {
    warnings.push("1999 öncesi yapım yılı tespit edildi. Güçlendirme raporu talep edilmesi önerilir.");
  }

  if (listingInfo.floorCount != null && listingInfo.floorCount >= 10) {
    warnings.push("Yüksek katlı yapı. Zemin sıvılaşması ve dinamik yükleme riski artabilir.");
  }

  if (data.hazardScore >= 80) {
    warnings.push("Bu bölge yüksek PGA (tepe yer ivmesi) zonunda yer almaktadır.");
  }

  if (data.groundClassScore != null && data.groundClassScore >= 75) {
    warnings.push("Zemin sınıfı olumsuz. Zemin etüdü yapılmadan karar verilmemeli.");
  }

  if (listingInfo.buildingType === "kagir") {
    warnings.push("Yığma (kagir) yapı tipi tespit edildi. Bu yapı türü depremlerde yüksek hasar riski taşır.");
  }

  return warnings;
}

// ─── Main score calculator ─────────────────────────────────────────────────────
function calculateRiskScore(listingInfo, riskData) {
  const neighborhoodKey = normalizeText(listingInfo.neighborhood);
  const neighborhoodRisk = riskData[neighborhoodKey];

  const defaultRisk = {
    district: "Bilinmiyor",
    hazardScore: 60,
    damageHistoryScore: 50,
    groundClassScore: 55,
    populationDensityScore: 50,
    buildingDensityScore: 50,
    source: "Varsayılan (mahalle tanımlanamadı)"
  };

  const data = neighborhoodRisk || defaultRisk;

  const ageScore   = calculateAgeScore(listingInfo.buildingAge);
  const floorScore = calculateFloorScore(listingInfo.floorCount);

  // Weights: Seismic Hazard 30%, Damage History 20%, Ground Class 20%,
  //          Building Age 15%, Floor Count 8%, Density 7%
  const finalScore = Math.round(
    data.hazardScore          * 0.30 +
    data.damageHistoryScore   * 0.20 +
    data.groundClassScore     * 0.20 +
    ageScore                  * 0.15 +
    floorScore                * 0.08 +
    data.populationDensityScore * 0.04 +
    data.buildingDensityScore   * 0.03
  );

  const levelInfo  = getRiskLevel(finalScore);
  const warnings   = generateWarnings(listingInfo, data);

  return {
    finalScore,
    level:       levelInfo.level,
    color:       levelInfo.color,
    description: levelInfo.description,
    warnings,
    neighborhood:      listingInfo.neighborhood,
    neighborhoodLabel: listingInfo.neighborhood === "unknown" ? "Tespit edilemedi" : listingInfo.neighborhood,
    buildingAge:  listingInfo.buildingAge,
    floorCount:   listingInfo.floorCount,
    buildingType: listingInfo.buildingType,
    hazardScore:             data.hazardScore,
    damageHistoryScore:      data.damageHistoryScore,
    groundClassScore:        data.groundClassScore,
    populationDensityScore:  data.populationDensityScore,
    buildingDensityScore:    data.buildingDensityScore,
    ageScore,
    floorScore,
    dataSource: data.source || null
  };
}

// ─── UI helpers ────────────────────────────────────────────────────────────────
function setBar(id, value) {
  const fill = document.getElementById(id);
  if (!fill) return;
  // Animate width after a frame
  requestAnimationFrame(() => {
    fill.style.width = `${value}%`;
    // Dynamic colour
    if (value >= 70) fill.style.background = "#ef4444";
    else if (value >= 45) fill.style.background = "#f59e0b";
    else fill.style.background = "#10b981";
  });
}

function animateScoreNumber(targetEl, target) {
  let current = 0;
  const step = Math.ceil(target / 30);
  const interval = setInterval(() => {
    current = Math.min(current + step, target);
    targetEl.textContent = current;
    if (current >= target) clearInterval(interval);
  }, 30);
}

function renderResult(riskResult) {
  resultBox.classList.remove("hidden");

  // Score circle
  const scoreSpan = document.getElementById("riskScore");
  animateScoreNumber(scoreSpan, riskResult.finalScore);

  const scoreCircle = document.querySelector(".score-circle");
  scoreCircle.style.borderColor = riskResult.color;
  scoreCircle.style.transition = "border-color 0.4s ease";

  document.getElementById("riskLevel").textContent = riskResult.level;
  document.getElementById("riskLevel").style.color  = riskResult.color;
  document.getElementById("riskDescription").textContent = riskResult.description;

  // Metadata
  document.getElementById("neighborhood").textContent =
    riskResult.neighborhoodLabel;
  document.getElementById("buildingAge").textContent =
    riskResult.buildingAge != null ? `${riskResult.buildingAge} yıl` : "—";
  document.getElementById("floorCount").textContent =
    riskResult.floorCount != null ? riskResult.floorCount : "—";

  // Bars (animated)
  setTimeout(() => {
    setBar("hazardBar",      riskResult.hazardScore);
    setBar("damageBar",      riskResult.damageHistoryScore);
    setBar("groundBar",      riskResult.groundClassScore);
    setBar("ageBar",         riskResult.ageScore);
    setBar("floorBar",       riskResult.floorScore);
  }, 80);

  // Warnings
  const warningsContainer = document.getElementById("warningsContainer");
  warningsContainer.innerHTML = "";
  if (riskResult.warnings && riskResult.warnings.length > 0) {
    warningsContainer.classList.remove("hidden");
    riskResult.warnings.forEach(w => {
      const item = document.createElement("div");
      item.className = "warning-item";
      item.innerHTML = `<span class="warning-icon">⚠️</span><span>${w}</span>`;
      warningsContainer.appendChild(item);
    });
  } else {
    warningsContainer.classList.add("hidden");
  }

  // Data source note
  const sourceEl = document.getElementById("dataSource");
  if (sourceEl && riskResult.dataSource) {
    sourceEl.textContent = `Veri kaynağı: ${riskResult.dataSource}`;
    sourceEl.classList.remove("hidden");
  }
}

// ─── Context warning renderer ─────────────────────────────────────────────────
const CONTEXT_MESSAGES = {
  unsupported_site: {
    icon: "🌐",
    title: "Desteklenmeyen Site",
    body: "SismoKonut yalnızca Türkiye'deki emlak platformlarında çalışır (sahibinden.com, emlakjet.com, hepsiemlak.com ve diğerleri).",
    hint: "Bir emlak sitesine gidin ve bir konut ilanını açın."
  },
  wrong_page: {
    icon: "🔍",
    title: "İlan Sayfasına Gidin",
    body: "Bu sitenin ana sayfasında veya arama sonuçlarında bulunuyorsunuz.",
    hint: "Analiz etmek istediğiniz konuta ait ilan detay sayfasını açın."
  },
  wrong_category: {
    icon: "🏘️",
    title: "Konut İlanı Değil",
    body: "Bu sayfa bir emlak/konut ilanı değil gibi görünüyor (araç, elektronik vb.).",
    hint: "Satılık veya kiralık daire/villa/arsa gibi bir konut ilanına gidin."
  },
};

function showContextWarning(status, host) {
  const msg = CONTEXT_MESSAGES[status] || CONTEXT_MESSAGES["unsupported_site"];
  resultBox.classList.add("hidden");
  errorBox.classList.add("hidden");
  contextWarningBox.innerHTML = `
    <div class="ctx-icon">${msg.icon}</div>
    <div class="ctx-title">${msg.title}</div>
    <div class="ctx-body">${msg.body}</div>
    <div class="ctx-hint">${msg.hint}</div>
  `;
  contextWarningBox.classList.remove("hidden");
}

function hideContextWarning() {
  contextWarningBox.classList.add("hidden");
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
}

function clearError() {
  errorBox.textContent = "";
  errorBox.classList.add("hidden");
}

// ─── Event listeners ───────────────────────────────────────────────────────────
analyzeBtn.addEventListener("click", async () => {
  try {
    clearError();
    hideContextWarning();
    analyzeBtn.textContent = "Analiz ediliyor…";
    analyzeBtn.disabled = true;

    const listingInfo = await getListingInfoFromPage();
    const riskData    = await loadRiskData();
    const riskResult  = calculateRiskScore(listingInfo, riskData);

    lastRiskResult = riskResult;
    renderResult(riskResult);
  } catch (error) {
    // Context errors (not on a listing page) are shown differently
    if (error && error.contextStatus) {
      showContextWarning(error.contextStatus, error.host);
    } else {
      showError(error.message || "Beklenmeyen bir hata oluştu.");
    }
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
    const tab = await getActiveTab();
    await chrome.tabs.sendMessage(tab.id, {
      type: "SHOW_RISK_BADGE",
      payload: lastRiskResult
    });
  } catch (error) {
    showError("Risk kartı sayfaya eklenemedi.");
  }
});