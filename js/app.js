const VEHICLES = window.VEHICLES || [];
const BI_PROJECT_DATA = window.BI_PROJECT_DATA || {};

// ============================================================================
// APPLICATION STATE
// ============================================================================

const state = {
  inventory: [...VEHICLES],
  activeView: "buy",
  filters: {
    keyword: "",
    condition: "All",
    make: "All",
    bodyType: "All",
    minPrice: 0,
    maxPrice: 400000,
    maxMileage: 30000,
    fuels: [],
    drivetrains: [],
    deals: []
  },
  sortBy: "featured",
  savedIds: loadStorage("mg_saved_ids", ["mg-101", "mg-103"]),
  compareIds: [],
  surveyVotes: loadStorage("mg_survey_votes", {
    total: BI_PROJECT_DATA.fieldResearch ? BI_PROJECT_DATA.fieldResearch.sampleSize : 184,
    userChoice: null,
    counts: [158, 149, 136, 123, 109]
  }),
  revealTimers: {}
};

function loadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

// ============================================================================
// UTILITIES & FINANCIAL MATH
// ============================================================================

const fmtUSD = (num) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(num);

const fmtNum = (num) => new Intl.NumberFormat("en-US").format(num);

function calcMonthlyPayment(price, down = 0, trade = 0, aprPct = 6.49, termMonths = 60, taxPct = 0) {
  const taxablePrice = Math.max(0, price - trade);
  const tax = taxablePrice * (taxPct / 100);
  const principal = Math.max(0, price + tax - down - trade);
  if (principal <= 0) return { monthly: 0, principal: 0, totalInterest: 0, totalCost: price + tax };

  const monthlyRate = aprPct / 100 / 12;
  let monthly = 0;
  if (monthlyRate === 0) {
    monthly = principal / termMonths;
  } else {
    const factor = Math.pow(1 + monthlyRate, termMonths);
    monthly = (principal * (monthlyRate * factor)) / (factor - 1);
  }
  const totalPayments = monthly * termMonths;
  const totalInterest = Math.max(0, totalPayments - principal);
  const totalCost = down + trade + totalPayments;
  return {
    monthly: Math.round(monthly),
    principal: Math.round(principal),
    totalInterest: Math.round(totalInterest),
    totalCost: Math.round(totalCost)
  };
}

let toastTimeout;
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.add("hidden"), 3200);
}

// ============================================================================
// NAVIGATION & VIEW SWITCHING
// ============================================================================

function switchView(viewName, scrollTargetId = null) {
  state.activeView = viewName;
  ["buy", "sell", "finance", "project"].forEach((v) => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.toggle("hidden", v !== viewName);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.nav === viewName);
  });

  document.getElementById("mainNav").classList.remove("open");

  if (scrollTargetId) {
    setTimeout(() => {
      const target = document.getElementById(scrollTargetId);
      if (target) target.scrollIntoView({ behavior: "smooth" });
    }, 60);
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

// ============================================================================
// MARKETPLACE FILTERING & RENDERING
// ============================================================================

function populateMakeDropdown() {
  const select = document.getElementById("heroMake");
  const current = select.value;
  const makes = [...new Set(state.inventory.map((c) => c.make))].sort();
  select.innerHTML =
    `<option value="All">All Makes (${makes.length})</option>` +
    makes.map((m) => `<option value="${m}">${m}</option>`).join("");
  if (makes.includes(current)) select.value = current;
}

function getFilteredVehicles() {
  const f = state.filters;
  const kw = f.keyword.trim().toLowerCase();

  let list = state.inventory.filter((car) => {
    if (f.condition !== "All" && car.condition !== f.condition) return false;
    if (f.make !== "All" && car.make !== f.make) return false;
    if (f.bodyType !== "All" && car.bodyType !== f.bodyType) return false;
    if (car.price < f.minPrice) return false;
    if (car.price > f.maxPrice) return false;
    if (f.maxMileage < 30000 && car.mileage > f.maxMileage) return false;
    if (f.fuels.length > 0 && !f.fuels.includes(car.fuelType)) return false;
    if (f.drivetrains.length > 0 && !f.drivetrains.includes(car.drivetrain)) return false;
    if (f.deals.length > 0 && !f.deals.includes(car.dealRating)) return false;

    if (kw) {
      const haystack = `${car.year} ${car.make} ${car.model} ${car.trim} ${car.bodyType} ${car.fuelType} ${car.city} ${car.exteriorColor}`.toLowerCase();
      if (!haystack.includes(kw)) return false;
    }
    return true;
  });

  switch (state.sortBy) {
    case "price-asc":
      list.sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      list.sort((a, b) => b.price - a.price);
      break;
    case "savings-desc":
      list.sort((a, b) => (b.marketAvg - b.price) - (a.marketAvg - a.price));
      break;
    case "mileage-asc":
      list.sort((a, b) => a.mileage - b.mileage);
      break;
    case "year-desc":
      list.sort((a, b) => b.year - a.year || a.mileage - b.mileage);
      break;
    default:
      list.sort((a, b) => Number(b.featured) - Number(a.featured) || (b.marketAvg - b.price) - (a.marketAvg - a.price));
  }

  return list;
}

function renderActiveChips() {
  const container = document.getElementById("activeFilterChips");
  const f = state.filters;
  const chips = [];

  if (f.keyword) chips.push({ label: `Search: "${f.keyword}"`, clear: () => { f.keyword = ""; document.getElementById("heroKeyword").value = ""; } });
  if (f.condition !== "All") chips.push({ label: f.condition, clear: () => { f.condition = "All"; syncConditionTabs(); } });
  if (f.make !== "All") chips.push({ label: `Make: ${f.make}`, clear: () => { f.make = "All"; document.getElementById("heroMake").value = "All"; } });
  if (f.bodyType !== "All") chips.push({ label: `Body: ${f.bodyType}`, clear: () => { f.bodyType = "All"; document.getElementById("heroBody").value = "All"; syncBodyPills(); } });
  if (f.minPrice > 0) chips.push({ label: `Luxury & Exotics (${fmtUSD(f.minPrice)}+)`, clear: () => { f.minPrice = 0; syncBodyPills(); } });
  if (f.maxPrice < 400000) chips.push({ label: `Max ${fmtUSD(f.maxPrice)}`, clear: () => { f.maxPrice = 400000; document.getElementById("priceRange").value = 400000; document.getElementById("heroMaxPrice").value = "400000"; updateSliderLabels(); } });
  if (f.maxMileage < 30000) chips.push({ label: `Under ${fmtNum(f.maxMileage)} mi`, clear: () => { f.maxMileage = 30000; document.getElementById("mileageRange").value = 30000; updateSliderLabels(); } });

  f.fuels.forEach((val) => {
    chips.push({ label: val, clear: () => { f.fuels = f.fuels.filter((x) => x !== val); syncCheckboxes(); syncBodyPills(); } });
  });
  f.drivetrains.forEach((val) => {
    chips.push({ label: val, clear: () => { f.drivetrains = f.drivetrains.filter((x) => x !== val); syncCheckboxes(); } });
  });
  f.deals.forEach((val) => {
    chips.push({ label: val, clear: () => { f.deals = f.deals.filter((x) => x !== val); syncCheckboxes(); } });
  });

  if (chips.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = "";
  chips.forEach((chip) => {
    const el = document.createElement("span");
    el.className = "filter-chip";
    el.innerHTML = `${chip.label} <button type="button" aria-label="Remove filter">&times;</button>`;
    el.querySelector("button").addEventListener("click", () => {
      chip.clear();
      renderMarketplace();
    });
    container.appendChild(el);
  });
}

function renderMarketplace() {
  const list = getFilteredVehicles();
  const grid = document.getElementById("vehicleGrid");
  const heading = document.getElementById("resultsCountHeading");
  const heroCount = document.getElementById("heroInventoryCount");

  heroCount.textContent = `${state.inventory.length}+`;
  heading.textContent = `${list.length} Verified ${list.length === 1 ? "Vehicle" : "Vehicles"} Available`;

  renderActiveChips();

  if (list.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No matching vehicles found</h3>
        <p>Try widening your budget, clearing a drivetrain filter, or resetting all filters to view our full US inventory.</p>
        <button class="btn btn-primary" id="emptyResetBtn" type="button">Reset All Filters</button>
      </div>
    `;
    document.getElementById("emptyResetBtn").addEventListener("click", resetAllFilters);
    return;
  }

  grid.innerHTML = list
    .map((car) => {
      const savings = Math.max(0, car.marketAvg - car.price);
      const estMonthly = calcMonthlyPayment(car.price, Math.round(car.price * 0.15), 0, 6.49, 60).monthly;
      const isSaved = state.savedIds.includes(car.id);
      const isCompared = state.compareIds.includes(car.id);
      const dealClass = car.dealRating === "Great Deal" ? "badge-great" : "badge-good";
      const fuelBadge = car.fuelType === "Electric" ? `<span class="badge badge-ev">EV</span>` : "";

      return `
        <article class="car-card" data-car-id="${car.id}">
          <div class="car-img-wrap" data-open-detail="${car.id}">
            <img src="${car.image}" alt="${car.year} ${car.make} ${car.model}" loading="lazy" />
            <div class="car-img-badges">
              <span class="badge ${dealClass}">${car.dealRating}${savings > 0 ? ` · Save ${fmtUSD(savings)}` : ""}</span>
              ${fuelBadge}
            </div>
            <button class="car-save-btn ${isSaved ? "saved" : ""}" data-toggle-save="${car.id}" type="button" aria-label="${isSaved ? "Remove from Saved" : "Save Vehicle"}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>

          <div class="car-body">
            <div class="car-condition-row">
              <span class="car-condition">${car.condition}</span>
              <span style="font-size:0.74rem; color:var(--slate-500); font-weight:600">${car.owners === 0 ? "Brand New" : `${car.owners} Owner · Clean Title`}</span>
            </div>

            <h3 class="car-title" data-open-detail="${car.id}">${car.year} ${car.make} ${car.model}</h3>
            <p class="car-trim">${car.trim}</p>

            <div class="car-price-row">
              <span class="car-price">${fmtUSD(car.price)}</span>
              <span class="car-monthly">Est. ${fmtUSD(estMonthly)}/mo</span>
            </div>

            <div class="car-specs-grid">
              <div class="car-spec-item" title="Mileage">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                ${fmtNum(car.mileage)} mi
              </div>
              <div class="car-spec-item" title="Powertrain">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
                ${car.fuelType} · ${car.drivetrain}
              </div>
              <div class="car-spec-item" title="Economy / Range">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                ${car.mpg}
              </div>
              <div class="car-spec-item" title="Location">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                ${car.city}
              </div>
            </div>

            <div class="car-footer">
              <label class="compare-toggle">
                <input type="checkbox" data-toggle-compare="${car.id}" ${isCompared ? "checked" : ""} />
                Compare
              </label>
              <button class="btn btn-outline btn-sm" data-open-detail="${car.id}" type="button">View Details &rarr;</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function resetAllFilters() {
  state.filters = {
    keyword: "",
    condition: "All",
    make: "All",
    bodyType: "All",
    minPrice: 0,
    maxPrice: 400000,
    maxMileage: 30000,
    fuels: [],
    drivetrains: [],
    deals: []
  };
  document.getElementById("heroKeyword").value = "";
  document.getElementById("heroMake").value = "All";
  document.getElementById("heroBody").value = "All";
  document.getElementById("heroMaxPrice").value = "400000";
  document.getElementById("priceRange").value = 400000;
  document.getElementById("mileageRange").value = 30000;
  syncConditionTabs();
  syncBodyPills();
  syncCheckboxes();
  updateSliderLabels();
  renderMarketplace();
}

function syncConditionTabs() {
  document.querySelectorAll("#heroConditionTabs .search-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.condition === state.filters.condition);
  });
}

function syncBodyPills() {
  document.querySelectorAll("#bodyStylePills .body-pill").forEach((pill) => {
    if (pill.dataset.luxuryQuick) {
      pill.classList.toggle("active", state.filters.minPrice >= 120000);
    } else if (pill.dataset.body) {
      const active = pill.dataset.body === state.filters.bodyType && state.filters.fuels.length === 0 && state.filters.minPrice === 0;
      pill.classList.toggle("active", active);
    } else if (pill.dataset.fuelQuick) {
      const active = state.filters.fuels.length === 1 && state.filters.fuels[0] === pill.dataset.fuelQuick && state.filters.minPrice === 0;
      pill.classList.toggle("active", active);
    }
  });
}

function syncCheckboxes() {
  document.querySelectorAll("#fuelCheckboxes input").forEach((cb) => {
    cb.checked = state.filters.fuels.includes(cb.value);
  });
  document.querySelectorAll("#drivetrainCheckboxes input").forEach((cb) => {
    cb.checked = state.filters.drivetrains.includes(cb.value);
  });
  document.querySelectorAll("#dealCheckboxes input").forEach((cb) => {
    cb.checked = state.filters.deals.includes(cb.value);
  });
}

function updateSliderLabels() {
  const p = Number(document.getElementById("priceRange").value);
  const m = Number(document.getElementById("mileageRange").value);
  document.getElementById("priceSliderValue").textContent = p >= 400000 ? "Any price" : `Up to ${fmtUSD(p)}`;
  document.getElementById("mileageSliderValue").textContent = m >= 30000 ? "Any mileage" : `Under ${fmtNum(m)} mi`;
}

// ============================================================================
// VEHICLE DETAIL MODAL (INSPECTION, EMBEDDED LOAN CALC, BOOK TEST DRIVE)
// ============================================================================

function openVehicleDetail(carId) {
  const car = state.inventory.find((c) => c.id === carId);
  if (!car) return;

  const savings = Math.max(0, car.marketAvg - car.price);
  const defaultDown = Math.round(car.price * 0.15);
  const loanInit = calcMonthlyPayment(car.price, defaultDown, 0, 6.49, 60);

  document.getElementById("detailModalTitle").textContent = `${car.year} ${car.make} ${car.model} ${car.trim}`;
  document.getElementById("detailModalSubtitle").textContent = `${car.condition} · Stock #${car.stockNumber} · VIN ${car.vin} · ${car.city}`;

  const body = document.getElementById("detailModalBody");
  body.innerHTML = `
    <div class="detail-top-grid">
      <div>
        <img class="detail-photo" src="${car.image}" alt="${car.year} ${car.make} ${car.model}" />
        <p style="margin-top:14px; color:var(--slate-700); font-size:0.92rem">${car.description}</p>
      </div>

      <div class="detail-summary-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px">
          <span class="badge ${car.dealRating === "Great Deal" ? "badge-great" : "badge-good"}">${car.dealRating}</span>
          <span style="font-size:0.8rem; font-weight:700; color:var(--slate-600)">★ ${car.dealerRating} Verified Hub</span>
        </div>
        <div class="detail-price">${fmtUSD(car.price)}</div>
        <div class="detail-savings">
          ${savings > 0 ? `✓ ${fmtUSD(savings)} below US market avg (${fmtUSD(car.marketAvg)})` : `Fair market value verified`}
        </div>
        <div style="font-size:0.84rem; color:var(--slate-600); margin:10px 0 16px; padding-bottom:14px; border-bottom:1px solid var(--slate-200)">
          <strong>${car.dealer}</strong><br />
          ${car.city} &middot; ${car.accidents === 0 ? "0 Accidents Reported" : `${car.accidents} Accident`} &middot; 150-Pt Inspected
        </div>

        <form id="detailLeadForm" style="display:flex; flex-direction:column; gap:10px">
          <div style="font-size:0.82rem; font-weight:700; color:var(--navy-900)">Schedule Test Drive or Reserve Online</div>
          <input class="input" type="text" id="leadName" required placeholder="Your Full Name" style="height:40px" />
          <input class="input" type="email" id="leadEmail" required placeholder="Email Address" style="height:40px" />
          <select class="select" id="leadType" style="height:40px">
            <option value="Test Drive">Book In-Person Test Drive (${car.city})</option>
            <option value="Home Delivery">Reserve with 7-Day Home Delivery</option>
            <option value="Make Offer">Submit Direct Purchase Offer</option>
          </select>
          <button class="btn btn-primary" type="submit" style="margin-top:4px">Confirm Request — No Obligation</button>
        </form>
        <div id="detailLeadConfirm" class="hidden" style="margin-top:12px; padding:12px; border-radius:10px; background:var(--emerald-50); border:1px solid var(--emerald-200); color:var(--emerald-700); font-size:0.84rem; font-weight:600"></div>
      </div>
    </div>

    <div class="specs-grid">
      <div class="spec-box"><span>Mileage</span><strong>${fmtNum(car.mileage)} miles</strong></div>
      <div class="spec-box"><span>Engine</span><strong>${car.engine}</strong></div>
      <div class="spec-box"><span>Horsepower</span><strong>${car.horsepower} HP</strong></div>
      <div class="spec-box"><span>Transmission</span><strong>${car.transmission}</strong></div>
      <div class="spec-box"><span>Drivetrain</span><strong>${car.drivetrain}</strong></div>
      <div class="spec-box"><span>Fuel / Range</span><strong>${car.mpg}</strong></div>
      <div class="spec-box"><span>Exterior Color</span><strong>${car.exteriorColor}</strong></div>
      <div class="spec-box"><span>Interior</span><strong>${car.interiorColor}</strong></div>
    </div>

    <div class="detail-bottom-grid">
      <div class="card-box" style="padding:20px">
        <h4 style="margin-bottom:12px; color:var(--navy-900)">150-Point Inspection &amp; Key Highlights</h4>
        <ul class="highlights-list">
          ${car.highlights.map((h) => `<li>${h}</li>`).join("")}
        </ul>
      </div>

      <div class="card-box" style="padding:20px; background:var(--slate-50)">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px">
          <h4 style="color:var(--navy-900)">Monthly Payment Estimator</h4>
          <span style="font-family:var(--font-display); font-size:1.35rem; font-weight:800; color:var(--blue-600)" id="modalCalcOut">${fmtUSD(loanInit.monthly)}/mo</span>
        </div>
        <div class="form-grid-2" style="margin-bottom:10px">
          <div class="field-group">
            <label for="mCalcDown">Down Payment ($)</label>
            <input class="input" id="mCalcDown" type="number" value="${defaultDown}" min="0" max="${car.price}" step="500" style="height:38px" />
          </div>
          <div class="field-group">
            <label for="mCalcApr">APR (%)</label>
            <input class="input" id="mCalcApr" type="number" value="6.49" min="0" max="20" step="0.25" style="height:38px" />
          </div>
        </div>
        <div class="field-group">
          <label for="mCalcTerm">Loan Term</label>
          <select class="select" id="mCalcTerm" style="height:38px">
            <option value="36">36 Months</option>
            <option value="48">48 Months</option>
            <option value="60" selected>60 Months</option>
            <option value="72">72 Months</option>
          </select>
        </div>
        <p style="font-size:0.78rem; color:var(--slate-500); margin-top:10px" id="modalCalcNote">
          Amount financed: ${fmtUSD(loanInit.principal)} &middot; Est. total interest: ${fmtUSD(loanInit.totalInterest)}
        </p>
      </div>
    </div>
  `;

  // Wire live payment calculator inside modal
  const updateModalCalc = () => {
    const down = Number(document.getElementById("mCalcDown").value) || 0;
    const apr = Number(document.getElementById("mCalcApr").value) || 0;
    const term = Number(document.getElementById("mCalcTerm").value) || 60;
    const res = calcMonthlyPayment(car.price, down, 0, apr, term);
    document.getElementById("modalCalcOut").textContent = `${fmtUSD(res.monthly)}/mo`;
    document.getElementById("modalCalcNote").textContent = `Amount financed: ${fmtUSD(res.principal)} · Est. total interest: ${fmtUSD(res.totalInterest)}`;
  };
  ["mCalcDown", "mCalcApr", "mCalcTerm"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateModalCalc);
  });

  // Wire lead submission form
  document.getElementById("detailLeadForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("leadName").value.trim();
    const type = document.getElementById("leadType").value;
    const confirm = document.getElementById("detailLeadConfirm");
    confirm.textContent = `✓ Request confirmed for ${name}! Your ${type} for the ${car.year} ${car.make} ${car.model} is reserved with ${car.dealer}. Reference #MG-${Math.floor(100000 + Math.random() * 900000)}.`;
    confirm.classList.remove("hidden");
    showToast(`${type} confirmed for ${car.year} ${car.make} ${car.model}`);
  });

  document.getElementById("detailModal").classList.remove("hidden");
}

// ============================================================================
// SAVED GARAGE & SIDE-BY-SIDE COMPARISON
// ============================================================================

function toggleSaved(carId) {
  if (state.savedIds.includes(carId)) {
    state.savedIds = state.savedIds.filter((id) => id !== carId);
    showToast("Removed vehicle from Saved Garage");
  } else {
    state.savedIds.push(carId);
    showToast("Saved vehicle to your Garage");
  }
  saveStorage("mg_saved_ids", state.savedIds);
  updateSavedBadge();
  renderMarketplace();
  renderSavedDrawer();
}

function updateSavedBadge() {
  document.getElementById("savedCountBadge").textContent = state.savedIds.length;
}

function renderSavedDrawer() {
  const body = document.getElementById("savedDrawerBody");
  const savedCars = state.inventory.filter((c) => state.savedIds.includes(c.id));

  if (savedCars.length === 0) {
    body.innerHTML = `<p style="color:var(--slate-500); font-size:0.9rem; text-align:center; margin-top:40px">No saved vehicles yet. Click the heart icon on any listing to save it here.</p>`;
    return;
  }

  body.innerHTML = savedCars
    .map(
      (car) => `
      <div class="saved-item">
        <img src="${car.image}" alt="${car.make} ${car.model}" />
        <div style="flex:1; min-width:0">
          <div style="font-weight:700; font-size:0.9rem; color:var(--navy-900); white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${car.year} ${car.make} ${car.model}</div>
          <div style="font-weight:800; color:var(--blue-600); font-size:0.92rem">${fmtUSD(car.price)}</div>
          <div style="font-size:0.76rem; color:var(--slate-500)">${fmtNum(car.mileage)} mi &middot; ${car.city}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px">
          <button class="btn btn-outline btn-sm" data-drawer-view="${car.id}" type="button">View</button>
          <button class="btn btn-ghost btn-sm" data-drawer-remove="${car.id}" type="button" style="color:var(--rose-600)">Remove</button>
        </div>
      </div>
    `
    )
    .join("");
}

function toggleCompare(carId) {
  if (state.compareIds.includes(carId)) {
    state.compareIds = state.compareIds.filter((id) => id !== carId);
  } else {
    if (state.compareIds.length >= 3) {
      showToast("You can compare up to 3 vehicles at once.");
      renderMarketplace();
      return;
    }
    state.compareIds.push(carId);
  }
  renderCompareBar();
  renderMarketplace();
}

function renderCompareBar() {
  const bar = document.getElementById("compareBar");
  const count = document.getElementById("compareCount");
  const thumbs = document.getElementById("compareThumbs");

  if (state.compareIds.length === 0) {
    bar.classList.add("hidden");
    return;
  }

  bar.classList.remove("hidden");
  count.textContent = state.compareIds.length;

  const selected = state.compareIds.map((id) => state.inventory.find((c) => c.id === id)).filter(Boolean);
  thumbs.innerHTML = selected
    .map(
      (car) => `
      <span class="compare-thumb-pill">
        <img src="${car.image}" alt="${car.model}" />
        ${car.year} ${car.make} ${car.model}
        <button type="button" data-remove-compare="${car.id}" aria-label="Remove">&times;</button>
      </span>
    `
    )
    .join("");
}

function openCompareModal() {
  const cars = state.compareIds.map((id) => state.inventory.find((c) => c.id === id)).filter(Boolean);
  if (cars.length < 2) {
    showToast("Select at least 2 vehicles to compare side-by-side.");
    return;
  }

  const lowestPrice = Math.min(...cars.map((c) => c.price));
  const lowestMiles = Math.min(...cars.map((c) => c.mileage));
  const highestHp = Math.max(...cars.map((c) => c.horsepower));

  const rows = [
    { label: "Motor Gate Price", render: (c) => `<strong style="color:${c.price === lowestPrice ? "var(--emerald-700)" : "var(--navy-900)"}">${fmtUSD(c.price)} ${c.price === lowestPrice ? "★ Lowest" : ""}</strong>` },
    { label: "Market Savings", render: (c) => `<span style="color:var(--emerald-700); font-weight:600">${fmtUSD(Math.max(0, c.marketAvg - c.price))} below avg</span>` },
    { label: "Condition", render: (c) => c.condition },
    { label: "Mileage", render: (c) => `<span style="font-weight:${c.mileage === lowestMiles ? "700" : "400"}; color:${c.mileage === lowestMiles ? "var(--emerald-700)" : "inherit"}">${fmtNum(c.mileage)} mi</span>` },
    { label: "Powertrain", render: (c) => `${c.engine}` },
    { label: "Horsepower", render: (c) => `<span style="font-weight:${c.horsepower === highestHp ? "700" : "400"}; color:${c.horsepower === highestHp ? "var(--blue-600)" : "inherit"}">${c.horsepower} HP</span>` },
    { label: "Fuel / Range", render: (c) => `${c.fuelType} · ${c.mpg}` },
    { label: "Drivetrain", render: (c) => c.drivetrain },
    { label: "Transmission", render: (c) => c.transmission },
    { label: "Location", render: (c) => c.city }
  ];

  document.getElementById("compareModalBody").innerHTML = `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:180px">Attribute</th>
            ${cars
              .map(
                (c) => `
                <th>
                  <img src="${c.image}" alt="${c.model}" style="width:100%; height:110px; object-fit:cover; border-radius:8px; margin-bottom:8px" />
                  <div style="font-size:0.95rem; text-transform:none; color:#f8f5ee">${c.year} ${c.make} ${c.model}</div>
                  <div style="font-size:0.74rem; color:#e5c76b; font-weight:500">${c.trim}</div>
                </th>
              `
              )
              .join("")}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
              <tr>
                <td style="font-weight:700; color:var(--navy-900); background:var(--slate-50)">${r.label}</td>
                ${cars.map((c) => `<td>${r.render(c)}</td>`).join("")}
              </tr>
            `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById("compareModal").classList.remove("hidden");
}

// ============================================================================
// SELL / TRADE-IN ESTIMATOR & LIVE LISTING PUBLISHER
// ============================================================================

function computeTradeInOffer() {
  const year = Number(document.getElementById("sellYear").value);
  const make = document.getElementById("sellMake").value.trim() || "Vehicle";
  const model = document.getElementById("sellModel").value.trim() || "";
  const body = document.getElementById("sellBody").value;
  const mileage = Number(document.getElementById("sellMileage").value) || 0;
  const fuel = document.getElementById("sellFuel").value;
  const condition = document.getElementById("sellCondition").value;

  const baseByBody = { SUV: 48000, Truck: 52000, Coupe: 58000, Sedan: 36000 };
  const premiumMakes = ["porsche", "bmw", "mercedes", "mercedes-benz", "audi", "lexus", "rivian", "tesla"];
  let base = baseByBody[body] || 40000;
  if (premiumMakes.includes(make.toLowerCase())) base += 12500;
  if (fuel === "Electric" || fuel === "Hybrid") base += 2800;

  const agePenalty = Math.max(0, 2025 - year) * 3400;
  const milePenalty = Math.round((mileage / 1000) * 190);
  const condMult = condition === "excellent" ? 1.0 : condition === "good" ? 0.93 : 0.84;

  const adjustedBase = Math.max(11500, base - agePenalty);
  const offer = Math.round((adjustedBase - milePenalty) * condMult / 50) * 50;
  const safeOffer = Math.max(8500, offer);
  const adjustment = safeOffer - adjustedBase;

  document.getElementById("offerCarName").textContent = `${year} ${make} ${model}`;
  document.getElementById("offerCashAmount").textContent = fmtUSD(safeOffer);
  document.getElementById("offerRangeText").textContent = `Private-Party Market Range: ${fmtUSD(safeOffer + 1600)} – ${fmtUSD(safeOffer + 4400)}`;
  document.getElementById("offerBaseVal").textContent = fmtUSD(adjustedBase);
  document.getElementById("offerAdjVal").textContent = `${adjustment >= 0 ? "+" : "-"}${fmtUSD(Math.abs(adjustment))}`;

  return safeOffer;
}

function publishUserListing() {
  const estOffer = computeTradeInOffer();
  const year = Number(document.getElementById("sellYear").value);
  const make = document.getElementById("sellMake").value.trim() || "BMW";
  const model = document.getElementById("sellModel").value.trim() || "X5";
  const body = document.getElementById("sellBody").value;
  const mileage = Number(document.getElementById("sellMileage").value) || 12000;
  const fuel = document.getElementById("sellFuel").value;
  const city = document.getElementById("sellCity").value.trim() || "Austin, TX";
  const asking = Number(document.getElementById("sellAskingPrice").value) || estOffer + 2100;

  const fallbackImgByBody = {
    SUV: "assets/images/mercedes-gle.jpg",
    Sedan: "assets/images/bmw-m340i.jpg",
    Coupe: "assets/images/porsche-911.jpg",
    Truck: "assets/images/ford-f150.jpg"
  };

  const newCar = {
    id: `mg-user-${Date.now()}`,
    year,
    make,
    model,
    trim: "Seller Direct · Verified Listing",
    bodyType: body,
    condition: mileage < 500 ? "New" : "Used",
    price: asking,
    marketAvg: asking + 2150,
    dealRating: "Great Deal",
    mileage,
    fuelType: fuel,
    mpg: fuel === "Electric" ? "310 mi EPA Range" : fuel === "Hybrid" ? "38 MPG Combined" : "24 MPG Combined",
    transmission: "Automatic",
    drivetrain: body === "Truck" ? "4WD" : "AWD",
    engine: fuel === "Electric" ? "Dual Electric Motors" : "Turbocharged Powertrain",
    horsepower: 340,
    exteriorColor: "Metallic Slate",
    interiorColor: "Black Leather",
    vin: `MGUSER${String(Date.now()).slice(-11)}`,
    stockNumber: `MG-U${String(Date.now()).slice(-4)}`,
    city,
    dealer: "Motor Gate Direct — Verified Private Seller",
    dealerRating: 5.0,
    owners: 1,
    accidents: 0,
    featured: true,
    image: fallbackImgByBody[body] || "assets/images/bmw-m340i.jpg",
    highlights: [
      "Just Published via Motor Gate Direct Seller Portal",
      "Instant Market Valuation Verified",
      "Clean Title · Eligible for 150-Point Hub Certification",
      "7-Day Motor Gate Buyer Protection Eligible"
    ],
    description: `Newly listed ${year} ${make} ${model} located in ${city}. Submitted directly through Motor Gate Sell & Trade-In with verified pricing transparency.`
  };

  state.inventory.unshift(newCar);
  populateMakeDropdown();
  resetAllFilters();
  switchView("buy", "inventoryAnchor");
  showToast(`✓ Published ${year} ${make} ${model} live to Motor Gate!`);
}

// ============================================================================
// FINANCING HUB CALCULATOR
// ============================================================================

function updateFinanceHub() {
  const price = Number(document.getElementById("finPrice").value) || 0;
  const down = Number(document.getElementById("finDown").value) || 0;
  const trade = Number(document.getElementById("finTrade").value) || 0;
  const apr = Number(document.getElementById("finCredit").value) || 6.49;
  const term = Number(document.getElementById("finTerm").value) || 60;
  const tax = Number(document.getElementById("finTax").value) || 0;

  const res = calcMonthlyPayment(price, down, trade, apr, term, tax);
  document.getElementById("finMonthlyOut").innerHTML = `${fmtUSD(res.monthly)}<span style="font-size:1.1rem; font-weight:600">/mo</span>`;
  document.getElementById("finSubtitleOut").textContent = `For ${term} months at ${apr}% APR`;
  document.getElementById("finLoanAmt").textContent = fmtUSD(res.principal);
  document.getElementById("finTotalInterest").textContent = fmtUSD(res.totalInterest);
  document.getElementById("finTotalCost").textContent = fmtUSD(res.totalCost);
}

// ============================================================================
// BI PROJECT PRESENTATION RENDERER (PHASES 1 – 4)
// ============================================================================

function renderBiProjectHub() {
  const bi = BI_PROJECT_DATA;

  // Project Team Roster in BI Hero
  const teamGrid = document.getElementById("biTeamGrid");
  if (teamGrid && bi.team) {
    teamGrid.innerHTML = bi.team
      .map((member) => {
        const initials = member.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")
          .toUpperCase();
        return `
          <div class="team-member-card">
            <div class="team-avatar">${initials}</div>
            <div>
              <h4>${member.name}</h4>
              <div class="team-member-role">${member.role}</div>
              <div class="team-member-focus">${member.focus}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Phase 5 Presenter Name Tags for All 3 Team Members
  const tagsGrid = document.getElementById("biNameTagsGrid");
  if (tagsGrid && bi.team) {
    tagsGrid.innerHTML = bi.team
      .map(
        (member) => `
        <div class="nametag-mockup">
          <div class="nametag-header">
            <span style="font-family:var(--font-display); font-weight:800; letter-spacing:0.08em; font-size:0.95rem">MOTOR <span style="color:#e5c76b">GATE</span></span>
            <span style="font-size:0.68rem; color:#d4af37; font-weight:700; letter-spacing:0.08em">BI CAPSTONE</span>
          </div>
          <div class="nametag-body">
            <div style="font-size:0.7rem; text-transform:uppercase; letter-spacing:0.12em; color:#94a3b8; font-weight:700">Project Presenter</div>
            <div style="font-family:var(--font-serif); font-size:1.35rem; font-weight:700; color:#f8f5ee; margin:8px 0 6px">${member.name}</div>
            <div style="font-size:0.8rem; color:#e5c76b; font-weight:600">${member.role}</div>
          </div>
          <div class="nametag-footer">Your Trusted Gateway to the Open Road</div>
        </div>
      `
      )
      .join("");
  }

  // Phase 1.1 Brainstorming
  document.getElementById("biIdeasGrid").innerHTML = bi.phase1.brainstorming
    .map(
      (item) => `
      <div class="idea-card ${item.selected ? "selected" : ""}">
        <div class="idea-card-top">
          <strong style="color:var(--navy-900); font-size:0.98rem">${item.idea}</strong>
          <span class="badge ${item.selected ? "badge-great" : "badge-good"}">${item.selected ? "Selected · " : ""}${item.score}</span>
        </div>
        <div style="font-size:0.75rem; font-weight:700; color:var(--blue-600); text-transform:uppercase; margin-bottom:6px">${item.category}</div>
        <p style="font-size:0.86rem; color:var(--slate-700)">${item.summary}</p>
      </div>
    `
    )
    .join("");

  // Phase 1.2 Justification
  document.getElementById("biJustificationGrid").innerHTML = `
    <div class="just-box">
      <h4>Problem Statement</h4>
      <p>${bi.phase1.justification.problemStatement}</p>
    </div>
    <div class="just-box" style="background:var(--blue-50); border-color:var(--blue-100)">
      <h4>Motor Gate Value Proposition</h4>
      <p style="margin-bottom:10px">${bi.phase1.justification.valueProposition}</p>
      <ul style="padding-left:18px; font-size:0.84rem; color:var(--navy-900); font-weight:600; display:flex; flex-direction:column; gap:4px">
        ${bi.phase1.justification.businessModel.map((m) => `<li>${m}</li>`).join("")}
      </ul>
    </div>
  `;

  // Phase 2.1 Desk Research
  document.getElementById("biDeskOverview").textContent = bi.phase2.deskResearch.overview;
  document.getElementById("biDeskKpis").innerHTML = bi.phase2.deskResearch.kpis
    .map((k) => `<div class="kpi-tile"><strong>${k.value}</strong><span>${k.label}</span></div>`)
    .join("");

  document.getElementById("biCompetitorBody").innerHTML = bi.phase2.deskResearch.competitors
    .map(
      (c) => `
      <tr class="${c.highlight ? "row-highlight" : ""}">
        <td><strong>${c.name}</strong></td>
        <td>${c.pricingTransparency}</td>
        <td>${c.inspection}</td>
        <td>${c.compareTool}</td>
        <td>${c.uxClarity}</td>
      </tr>
    `
    )
    .join("");

  // Phase 2.2 Field Research Survey & Live Poll
  renderSurveyCharts();

  // Phase 2.3 SWOT
  const swot = bi.phase2.swot;
  document.getElementById("biSwotGrid").innerHTML = `
    <div class="swot-card swot-s">
      <h4>Strengths (Internal)</h4>
      <ul>${swot.strengths.map((s) => `<li>${s}</li>`).join("")}</ul>
    </div>
    <div class="swot-card swot-w">
      <h4>Weaknesses (Internal)</h4>
      <ul>${swot.weaknesses.map((w) => `<li>${w}</li>`).join("")}</ul>
    </div>
    <div class="swot-card swot-o">
      <h4>Opportunities (External)</h4>
      <ul>${swot.opportunities.map((o) => `<li>${o}</li>`).join("")}</ul>
    </div>
    <div class="swot-card swot-t">
      <h4>Threats (External)</h4>
      <ul>${swot.threats.map((t) => `<li>${t}</li>`).join("")}</ul>
    </div>
  `;

  // Phase 3.1 Target Audience Segmentation
  document.getElementById("biSegmentsGrid").innerHTML = bi.phase3.segments
    .map(
      (seg) => `
      <div class="segment-card">
        <h4>${seg.title}</h4>
        <div class="segment-meta">
          <span class="segment-tag">Age: ${seg.age}</span>
          <span class="segment-tag">${seg.gender}</span>
          <span class="segment-tag">${seg.socialLevel}</span>
        </div>
        <p style="font-size:0.86rem; color:var(--slate-700); margin-bottom:8px"><strong>Key Buyer Needs:</strong> ${seg.needs}</p>
        <p style="font-size:0.8rem; color:var(--blue-700); font-weight:600">Target Inventory: ${seg.vehicles}</p>
      </div>
    `
    )
    .join("");

  // Phase 3.2 Campaign Tone
  const tone = bi.phase3.campaignTone;
  document.getElementById("biToneContainer").innerHTML = `
    <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px">
      <span class="badge badge-great">Primary Tone: ${tone.primaryTone}</span>
      <span class="badge badge-good">Secondary Tone: ${tone.secondaryTone}</span>
    </div>
    <p style="font-size:0.92rem; color:var(--slate-700)">${tone.description}</p>
    <div class="tone-grid">
      ${tone.pillars
        .map(
          (p) => `
          <div class="tone-card">
            <h4 style="color:var(--navy-900); font-size:0.96rem; margin-bottom:4px">${p.pillar}</h4>
            <span style="font-size:0.78rem; color:var(--slate-500); font-weight:600">${p.style}</span>
            <div class="tone-quote">${p.example}</div>
          </div>
        `
        )
        .join("")}
    </div>
  `;

  // Phase 4.1 Brand Color Swatches (Click to copy hex)
  document.getElementById("biSwatchesGrid").innerHTML = bi.brand.palette
    .map(
      (c) => `
      <div class="swatch-card" data-copy-hex="${c.hex}" title="Click to copy ${c.hex}">
        <div class="swatch-color" style="background:${c.hex}"></div>
        <div class="swatch-info">
          <strong>${c.name}</strong>
          <code>${c.hex}</code>
          <span>${c.role}</span>
        </div>
      </div>
    `
    )
    .join("");
}

function renderSurveyCharts() {
  const labels = BI_PROJECT_DATA.phase2.fieldResearch.keyFindings.map((f) => f.label);
  const { total, counts, userChoice } = state.surveyVotes;

  document.getElementById("surveySampleBadge").textContent = `n = ${total} Respondents`;

  document.getElementById("biSurveyBars").innerHTML = labels
    .map((label, idx) => {
      const pct = Math.min(99, Math.round((counts[idx] / total) * 100));
      return `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${label}</span>
            <strong style="color:var(--blue-600)">${pct}%</strong>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  document.getElementById("livePollOptions").innerHTML = labels
    .map((label, idx) => {
      const isVoted = userChoice === idx;
      return `
        <button class="poll-option ${isVoted ? "voted" : ""}" data-poll-idx="${idx}" type="button">
          <span>${label}</span>
          <span>${isVoted ? "✓ Voted" : "Vote"}</span>
        </button>
      `;
    })
    .join("");

  const fb = document.getElementById("livePollFeedback");
  fb.textContent = userChoice !== null ? `Thank you! Your response has been recorded in our Field Research dataset (n = ${total}).` : "";
}

// ============================================================================
// 12-SECOND LOGO REVEAL ANIMATION CONTROLLER
// ============================================================================

function playLogoReveal(stageId, progressId, timeId) {
  const stage = document.getElementById(stageId);
  const progress = document.getElementById(progressId);
  const timeEl = document.getElementById(timeId);
  if (!stage) return;

  // Clear previous interval for this stage
  if (state.revealTimers[stageId]) {
    clearInterval(state.revealTimers[stageId]);
  }

  // Restart CSS animations cleanly
  stage.classList.remove("playing");
  void stage.offsetWidth;
  stage.classList.add("playing");

  const durationMs = 12000;
  const start = Date.now();
  progress.style.width = "0%";
  timeEl.textContent = "00:00 / 00:12";

  state.revealTimers[stageId] = setInterval(() => {
    const elapsed = Math.min(durationMs, Date.now() - start);
    const pct = (elapsed / durationMs) * 100;
    const secs = String(Math.floor(elapsed / 1000)).padStart(2, "0");
    progress.style.width = `${pct}%`;
    timeEl.textContent = `00:${secs} / 00:12`;

    if (elapsed >= durationMs) {
      clearInterval(state.revealTimers[stageId]);
    }
  }, 100);
}

// ============================================================================
// EVENT WIRING & INITIALIZATION
// ============================================================================

function bindEvents() {
  // Primary nav & footer view links
  document.addEventListener("click", (e) => {
    const navTrigger = e.target.closest("[data-nav]");
    if (navTrigger) {
      switchView(navTrigger.dataset.nav, navTrigger.dataset.phase || null);
      return;
    }

    const quickBody = e.target.closest("[data-quick-body]");
    if (quickBody) {
      resetAllFilters();
      state.filters.bodyType = quickBody.dataset.quickBody;
      document.getElementById("heroBody").value = state.filters.bodyType;
      syncBodyPills();
      switchView("buy", "inventoryAnchor");
      renderMarketplace();
      return;
    }

    const quickFuel = e.target.closest("[data-quick-fuel]");
    if (quickFuel) {
      resetAllFilters();
      state.filters.fuels = [quickFuel.dataset.quickFuel];
      syncCheckboxes();
      syncBodyPills();
      switchView("buy", "inventoryAnchor");
      renderMarketplace();
      return;
    }

    const saveBtn = e.target.closest("[data-toggle-save]");
    if (saveBtn) {
      e.stopPropagation();
      toggleSaved(saveBtn.dataset.toggleSave);
      return;
    }

    const detailTrigger = e.target.closest("[data-open-detail]");
    if (detailTrigger) {
      openVehicleDetail(detailTrigger.dataset.openDetail);
      return;
    }

    const removeCompare = e.target.closest("[data-remove-compare]");
    if (removeCompare) {
      toggleCompare(removeCompare.dataset.removeCompare);
      return;
    }

    const drawerView = e.target.closest("[data-drawer-view]");
    if (drawerView) {
      document.getElementById("savedDrawer").classList.add("hidden");
      openVehicleDetail(drawerView.dataset.drawerView);
      return;
    }

    const drawerRemove = e.target.closest("[data-drawer-remove]");
    if (drawerRemove) {
      toggleSaved(drawerRemove.dataset.drawerRemove);
      return;
    }

    const pollBtn = e.target.closest("[data-poll-idx]");
    if (pollBtn) {
      const idx = Number(pollBtn.dataset.pollIdx);
      if (state.surveyVotes.userChoice === null) {
        state.surveyVotes.total += 1;
        state.surveyVotes.counts[idx] += 1;
      } else {
        state.surveyVotes.counts[state.surveyVotes.userChoice] -= 1;
        state.surveyVotes.counts[idx] += 1;
      }
      state.surveyVotes.userChoice = idx;
      saveStorage("mg_survey_votes", state.surveyVotes);
      renderSurveyCharts();
      showToast("Vote added to BI Field Research results!");
      return;
    }

    const swatch = e.target.closest("[data-copy-hex]");
    if (swatch) {
      const hex = swatch.dataset.copyHex;
      if (navigator.clipboard) navigator.clipboard.writeText(hex).catch(() => {});
      showToast(`Copied brand color ${hex}`);
    }
  });

  // Compare checkboxes inside vehicle grid
  document.getElementById("vehicleGrid").addEventListener("change", (e) => {
    const cb = e.target.closest("[data-toggle-compare]");
    if (cb) toggleCompare(cb.dataset.toggleCompare);
  });

  // Hero featured card click -> open Porsche 911 details
  document.getElementById("heroFeaturedCard").addEventListener("click", () => openVehicleDetail("mg-101"));
  document.getElementById("heroFeaturedCard").style.cursor = "pointer";

  // Mobile menu
  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    document.getElementById("mainNav").classList.toggle("open");
  });

  // Hero condition tabs
  document.querySelectorAll("#heroConditionTabs .search-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.filters.condition = tab.dataset.condition;
      syncConditionTabs();
      renderMarketplace();
    });
  });

  // Hero search form
  document.getElementById("heroSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    state.filters.keyword = document.getElementById("heroKeyword").value;
    state.filters.make = document.getElementById("heroMake").value;
    state.filters.bodyType = document.getElementById("heroBody").value;
    state.filters.maxPrice = Number(document.getElementById("heroMaxPrice").value);
    document.getElementById("priceRange").value = state.filters.maxPrice;
    updateSliderLabels();
    syncBodyPills();
    renderMarketplace();
    document.getElementById("inventoryAnchor").scrollIntoView({ behavior: "smooth" });
  });

  // Live keyword input
  document.getElementById("heroKeyword").addEventListener("input", (e) => {
    state.filters.keyword = e.target.value;
    renderMarketplace();
  });

  // Body Style quick pills
  document.querySelectorAll("#bodyStylePills .body-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      if (pill.dataset.luxuryQuick) {
        state.filters.bodyType = "All";
        state.filters.fuels = [];
        state.filters.minPrice = 120000;
        state.filters.maxPrice = 400000;
        document.getElementById("heroBody").value = "All";
        document.getElementById("priceRange").value = 400000;
        updateSliderLabels();
      } else if (pill.dataset.body) {
        state.filters.bodyType = pill.dataset.body;
        state.filters.fuels = [];
        state.filters.minPrice = 0;
        document.getElementById("heroBody").value = pill.dataset.body;
      } else if (pill.dataset.fuelQuick) {
        state.filters.bodyType = "All";
        state.filters.minPrice = 0;
        document.getElementById("heroBody").value = "All";
        state.filters.fuels = [pill.dataset.fuelQuick];
      }
      syncCheckboxes();
      syncBodyPills();
      renderMarketplace();
    });
  });

  // Sidebar Sliders
  document.getElementById("priceRange").addEventListener("input", (e) => {
    state.filters.maxPrice = Number(e.target.value);
    updateSliderLabels();
    renderMarketplace();
  });

  document.getElementById("mileageRange").addEventListener("input", (e) => {
    state.filters.maxMileage = Number(e.target.value);
    updateSliderLabels();
    renderMarketplace();
  });

  // Sidebar Checkboxes
  const wireCheckGroup = (containerId, key) => {
    document.getElementById(containerId).addEventListener("change", () => {
      state.filters[key] = [...document.querySelectorAll(`#${containerId} input:checked`)].map((i) => i.value);
      syncBodyPills();
      renderMarketplace();
    });
  };
  wireCheckGroup("fuelCheckboxes", "fuels");
  wireCheckGroup("drivetrainCheckboxes", "drivetrains");
  wireCheckGroup("dealCheckboxes", "deals");

  document.getElementById("resetFiltersBtn").addEventListener("click", resetAllFilters);

  // Sort select
  document.getElementById("sortSelect").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderMarketplace();
  });

  // Compare bar buttons
  document.getElementById("openCompareModalBtn").addEventListener("click", openCompareModal);
  document.getElementById("clearCompareBtn").addEventListener("click", () => {
    state.compareIds = [];
    renderCompareBar();
    renderMarketplace();
  });

  // Saved Drawer
  const openSaved = () => {
    renderSavedDrawer();
    document.getElementById("savedDrawer").classList.remove("hidden");
  };
  document.getElementById("openSavedBtn").addEventListener("click", openSaved);
  document.getElementById("footerSavedBtn").addEventListener("click", openSaved);
  document.getElementById("closeSavedDrawer").addEventListener("click", () => {
    document.getElementById("savedDrawer").classList.add("hidden");
  });
  document.getElementById("savedDrawer").addEventListener("click", (e) => {
    if (e.target.id === "savedDrawer") e.target.classList.add("hidden");
  });

  // Close Modals
  ["detailModal", "compareModal", "revealModal"].forEach((modalId) => {
    const el = document.getElementById(modalId);
    el.addEventListener("click", (e) => {
      if (e.target.id === modalId) el.classList.add("hidden");
    });
  });
  document.getElementById("closeDetailModal").addEventListener("click", () => document.getElementById("detailModal").classList.add("hidden"));
  document.getElementById("closeCompareModal").addEventListener("click", () => document.getElementById("compareModal").classList.add("hidden"));
  document.getElementById("closeRevealModal").addEventListener("click", () => document.getElementById("revealModal").classList.add("hidden"));

  // Escape key closes modals
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["detailModal", "compareModal", "revealModal", "savedDrawer"].forEach((id) => {
        document.getElementById(id).classList.add("hidden");
      });
    }
  });

  // Logo Reveal modal & inline stage buttons
  const openRevealModal = () => {
    document.getElementById("revealModal").classList.remove("hidden");
    playLogoReveal("modalRevealStage", "modalRevealProgress", "modalRevealTime");
  };
  document.getElementById("openRevealTopBtn").addEventListener("click", openRevealModal);
  document.getElementById("playRevealFromBiBtn").addEventListener("click", openRevealModal);
  document.getElementById("footerRevealBtn").addEventListener("click", openRevealModal);
  document.getElementById("replayModalRevealBtn").addEventListener("click", () => {
    playLogoReveal("modalRevealStage", "modalRevealProgress", "modalRevealTime");
  });
  document.getElementById("playInlineRevealBtn").addEventListener("click", () => {
    playLogoReveal("inlineRevealStage", "inlineRevealProgress", "inlineRevealTime");
  });

  // Sell / Trade-In form
  document.getElementById("sellEstimatorForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const offer = computeTradeInOffer();
    showToast(`Instant Motor Gate Offer Updated: ${fmtUSD(offer)}`);
  });
  ["sellYear", "sellMake", "sellModel", "sellBody", "sellMileage", "sellFuel", "sellCondition"].forEach((id) => {
    document.getElementById(id).addEventListener("change", computeTradeInOffer);
  });
  document.getElementById("publishListingBtn").addEventListener("click", publishUserListing);

  // Financing Hub listeners
  ["finPrice", "finDown", "finTrade", "finCredit", "finTerm", "finTax"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateFinanceHub);
  });
  document.getElementById("finFilterCarsBtn").addEventListener("click", () => {
    const budget = Number(document.getElementById("finPrice").value) || 50000;
    resetAllFilters();
    state.filters.maxPrice = Math.min(400000, Math.max(35000, budget));
    document.getElementById("priceRange").value = state.filters.maxPrice;
    updateSliderLabels();
    switchView("buy", "inventoryAnchor");
    renderMarketplace();
    showToast(`Showing verified cars up to ${fmtUSD(state.filters.maxPrice)}`);
  });
  document.getElementById("finPrequalBtn").addEventListener("click", () => {
    const price = Number(document.getElementById("finPrice").value) || 48200;
    const apr = document.getElementById("finCredit").value;
    const msg = document.getElementById("finPrequalMsg");
    msg.textContent = `✓ Pre-Qualified up to ${fmtUSD(price + 5000)} at an estimated ${apr}% APR (Soft Pull Simulation · No Credit Impact). Ready to reserve any Motor Gate vehicle!`;
    msg.classList.remove("hidden");
  });

  // BI Phase pill active state on click
  document.querySelectorAll("#phaseNav .phase-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#phaseNav .phase-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
    });
  });
}

// ============================================================================
// BOOTSTRAP
// ============================================================================

function init() {
  populateMakeDropdown();
  updateSliderLabels();
  updateSavedBadge();
  renderMarketplace();
  computeTradeInOffer();
  updateFinanceHub();
  renderBiProjectHub();
  bindEvents();
}

document.addEventListener("DOMContentLoaded", init);
