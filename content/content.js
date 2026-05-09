console.log("SismoKonut content script çalışıyor.");

function normalizeText(text) {
  return text
    .toLowerCase()
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c");
}

function extractListingText() {
  return document.body.innerText || "";
}

function extractNeighborhood(pageText) {
  const normalized = normalizeText(pageText);

  const neighborhoods = [
    "alsancak",
    "bornova",
    "bostanli",
    "karsiyaka",
    "buca",
    "cigli"
  ];

  const found = neighborhoods.find((neighborhood) =>
    normalized.includes(neighborhood)
  );

  return found || "unknown";
}

function extractBuildingAge(pageText) {
  const normalized = normalizeText(pageText);

  const patterns = [
    /bina yaşı\s*[:\-]?\s*(\d+)/i,
    /bina yasi\s*[:\-]?\s*(\d+)/i,
    /(\d+)\s*yaşında/i,
    /(\d+)\s*yasinda/i
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match && match[1]) {
      return Number(match[1]);
    }
  }

  return null;
}

function extractFloorCount(pageText) {
  const normalized = normalizeText(pageText);

  const patterns = [
    /kat sayısı\s*[:\-]?\s*(\d+)/i,
    /kat sayisi\s*[:\-]?\s*(\d+)/i,
    /(\d+)\s*katlı/i,
    /(\d+)\s*katli/i
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match && match[1]) {
      return Number(match[1]);
    }
  }

  return null;
}

function extractListingInfo() {
  const pageText = extractListingText();

  return {
    pageTitle: document.title,
    url: window.location.href,
    neighborhood: extractNeighborhood(pageText),
    buildingAge: extractBuildingAge(pageText),
    floorCount: extractFloorCount(pageText)
  };
}

function createRiskBadge(riskResult) {
  const existingBadge = document.getElementById("sismokonut-risk-badge");
  if (existingBadge) {
    existingBadge.remove();
  }

  const badge = document.createElement("div");
  badge.id = "sismokonut-risk-badge";

  badge.style.position = "fixed";
  badge.style.top = "90px";
  badge.style.right = "20px";
  badge.style.zIndex = "999999";
  badge.style.width = "260px";
  badge.style.padding = "16px";
  badge.style.borderRadius = "16px";
  badge.style.background = "#ffffff";
  badge.style.boxShadow = "0 8px 24px rgba(0,0,0,0.18)";
  badge.style.fontFamily = "Arial, sans-serif";
  badge.style.border = "2px solid #ef4444";

  badge.innerHTML = `
    <div style="font-weight:700; font-size:16px; color:#ef4444; margin-bottom:8px;">
      SismoKonut
    </div>
    <div style="font-size:14px; margin-bottom:8px;">
      Deprem Risk Skoru
    </div>
    <div style="font-size:32px; font-weight:800; color:#111827;">
      ${riskResult.finalScore}/100
    </div>
    <div style="font-size:15px; font-weight:700; color:${riskResult.color}; margin-top:4px;">
      ${riskResult.level}
    </div>
    <div style="font-size:12px; color:#6b7280; margin-top:10px;">
      Mahalle: ${riskResult.neighborhoodLabel}
    </div>
  `;

  document.body.appendChild(badge);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_LISTING_INFO") {
    const listingInfo = extractListingInfo();
    sendResponse({
      success: true,
      data: listingInfo
    });
  }

  if (message.type === "SHOW_RISK_BADGE") {
    createRiskBadge(message.payload);
    sendResponse({
      success: true
    });
  }

  return true;
});