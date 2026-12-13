// ============================================================================
// === BẮT ĐẦU JS 1/20: CẤU HÌNH KẾT NỐI & BẢNG GIÁ NHÂN CÔNG / TARGET        ===
// ============================================================================
const DEFAULT_GAS_URL ="https://script.google.com/macros/s/AKfycbwOLS8GceyIiffDouuADeeULcz3tnOVPIrhPdZCiHzHm0Z0cVBs1Q8kA37Tpk0RLP2q/exec";

let appConfig = JSON.parse(localStorage.getItem('lts_config')) || {
  urlGas: DEFAULT_GAS_URL
};
if (!appConfig.urlGas && DEFAULT_GAS_URL) {
  appConfig.urlGas = DEFAULT_GAS_URL;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let rateTargetList = JSON.parse(localStorage.getItem('lts_rate_targets')) || [
  { year: 2025, month: "Dec", rate: 3.5, target: 7.5 },
  { year: 2026, month: "Jan", rate: 3.5, target: 8.5 },
  { year: 2026, month: "Feb", rate: 3.5, target: 8.5 },
  { year: 2026, month: "Mar", rate: 3.5, target: 8.5 },
  { year: 2026, month: "Apr", rate: 3.5, target: 8.5 },
  { year: 2026, month: "May", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Jun", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Jul", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Aug", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Sep", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Oct", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Nov", rate: 3.5, target: 8.0 },
  { year: 2026, month: "Dec", rate: 3.5, target: 7.5 }
];
// === KẾT THÚC JS 1/20 ===

// ============================================================================
// === BẮT ĐẦU JS 2/20: BIẾN TOÀN CỤC LƯU TRỮ DỮ LIỆU & TRẠNG THÁI BỘ LỌC     ===
// ============================================================================
let masterDB = {
  prices: {},
  partInfo: {},
  cycleTimes: {},
  rawArrays: { prices: Array.of(), partNumbers: Array.of(), cycleTimes: Array.of() }
};

let outputHistoryMap = {};
let pendingNewTransactions = Array.of();
let directHoursMap = {};
let supportHoursMap = {};
let supportDetailsList = Array.of();

let actionPlans = [
  {
    id: 'KZ-0001',
    category: 'Cắt giảm Rework / Support',
    issue: 'Cà keo JK/JX',
    action: 'Chuẩn hóa jig cắt keo JK/JX',
    beforeAfter: '4 OPs → 3 OPs',
    savedHrsMonth: 208,
    deadline: '2026-12-25',
    pic: 'IE / PE',
    status: 'Đang thực hiện',
    history: Array.of()
  }
];

let charts = {};
let lastRenderSignature = "";
let latestEnrichedCache = Array.of();

var dayFilterState = 'ALL';
var weekFilterState = 'ALL';
var monthFilterState = 'ALL';
var latestInsightSnapshot = {};

const cleanKey = (v) => String(v || '').replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g, '').trim().toUpperCase();
// === KẾT THÚC JS 2/20 ===


// ============================================================================
// === BẮT ĐẦU JS 3/20: TRA CỨU TARGET, CHUẨN HÓA NGÀY & QUY ĐỔI CA ĐÊM       ===
// ============================================================================
function getRateAndTargetForDate(isoDate) {
  if (!isoDate || isoDate.length < 7) return { rate: 3.5, target: 7.5 };
  const year = parseInt(isoDate.slice(0, 4), 10);
  const monthIdx = parseInt(isoDate.slice(5, 7), 10) - 1;
  const monthName = MONTH_NAMES[monthIdx] || "Dec";

  const found = rateTargetList.find(
    x => Number(x.year) === year && x.month.toLowerCase() === monthName.toLowerCase()
  );
  return found ? { rate: Number(found.rate), target: Number(found.target) } : { rate: 3.5, target: 7.5 };
}

function findSheetByName(wb, name) {
  const f = wb.SheetNames.find(n => n.trim().toLowerCase() === name.trim().toLowerCase());
  return f ? wb.Sheets[f] : null;
}

function normalizeDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (s.includes('/')) {
    const p = s.split('/');
    if (p.length === 3) {
      const day = p[0].padStart(2, '0');
      const month = p[1].padStart(2, '0');
      const year = p[2].length === 2 ? '20' + p[2] : p[2].slice(0, 4);
      return `${year}-${month}-${day}`;
    }
  }
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return s.slice(0, 10);
}

function computeProdDate(rawDate, rawTime) {
  const iso = normalizeDate(rawDate);
  if (!iso) return '';
  let hour = 12;
  const t = String(rawTime || '').trim();
  if (t.includes(':')) hour = parseInt(t.split(':')[0], 10);
  else if (!isNaN(parseFloat(t)) && t !== '') hour = Math.floor((parseFloat(t) % 1) * 24);

  if (!isNaN(hour) && hour < 6) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  return iso;
}

function getWeekNumber(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d.getTime())) return 50;
  d.setDate(d.getDate() + 4 - (d.getDay() || 7));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}
// === KẾT THÚC JS 3/20 ===
// ============================================================================
// === BẮT ĐẦU JS 4/20: HIỂN THỊ, SỬA NHANH & ĐỒNG BỘ BẢNG GIÁ NC / TARGET    ===
// ============================================================================
function renderRateTargetTable() {
  rateTargetList.sort((a, b) => (a.year - b.year) || (MONTH_NAMES.indexOf(a.month) - MONTH_NAMES.indexOf(b.month)));
  localStorage.setItem('lts_rate_targets', JSON.stringify(rateTargetList));

  const tbody = document.getElementById('tbodyRateTarget');
  if (!tbody) return;
  tbody.innerHTML = rateTargetList.map((item, idx) => `
    <tr>
      <td>${item.year}</td>
      <td><b>${item.month}</b></td>
      <td>${Number(item.rate).toFixed(1)} $</td>
      <td>${Number(item.target).toFixed(1)}%</td>
      <td>
        <div style="display:flex;gap:4px;">
          <button type="button" class="btn-mini" onclick="editRateTargetRow(${idx})" title="Sửa dòng này">✏️ Sửa</button>
          <button type="button" class="btn-del" onclick="deleteRateTargetRow(${idx})" title="Xóa dòng này">✕</button>
        </div>
      </td>
    </tr>
  `).join('');
}

window.editRateTargetRow = function(idx) {
  const item = rateTargetList[idx];
  if (!item) return;
  const yEl = document.getElementById('inRtYear');
  const mEl = document.getElementById('inRtMonth');
  const rEl = document.getElementById('inRtRate');
  const tEl = document.getElementById('inRtTarget');
  if (yEl) yEl.value = item.year;
  if (mEl) mEl.value = item.month;
  if (rEl) { rEl.value = item.rate; rEl.focus(); }
  if (tEl) tEl.value = item.target;
};

window.deleteRateTargetRow = function(idx) {
  rateTargetList.splice(idx, 1);
  renderRateTargetTable();
  refreshAllUI(true);
};

function bindRateTargetEvents() {
  document.getElementById('btnAddRateTarget')?.addEventListener('click', () => {
    const year = parseInt(document.getElementById('inRtYear')?.value, 10) || 2026;
    const month = document.getElementById('inRtMonth')?.value || 'Dec';
    const rate = parseFloat(document.getElementById('inRtRate')?.value);
    const target = parseFloat(document.getElementById('inRtTarget')?.value);

    if (isNaN(rate) || isNaN(target)) return alert('Vui lòng nhập đầy đủ Giá nhân công ($) và Target (%)!');

    const existingIdx = rateTargetList.findIndex(x => x.year === year && x.month === month);
    if (existingIdx >= 0) {
      rateTargetList[existingIdx] = { year, month, rate, target };
    } else {
      rateTargetList.push({ year, month, rate, target });
    }
    renderRateTargetTable();
    refreshAllUI(true);
  });

  document.getElementById('btnSyncRateTargetToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('Vui lòng dán URL Apps Script Web App (/exec) ở Mục 4!');
    await fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ rateTargets: rateTargetList })
    });
    alert('Đã đồng bộ bảng Giá nhân công & Target lên tab Master_RateTarget trên Google Sheet!');
  });
}
// === KẾT THÚC JS 4/20 ===


// ============================================================================
// === BẮT ĐẦU JS 5/20: ĐỌC FILE MASTER DATA & TỰ TÍNH NET_CT TỪ CT & PROD    ===
// ============================================================================
function bindMasterDataUploadEvent() {
  document.getElementById('fileMasterInput')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') return alert('Thư viện đọc Excel (XLSX) chưa tải xong, vui lòng tải lại trang!');

    const parseExcelNum = (v) => {
      if (typeof v === 'number') return v;
      const s = String(v || '0').replace(',', '.').replace(/[^0-9.-]/g, '');
      return parseFloat(s) || 0;
    };

    const reader = new FileReader();
    reader.onload = (evt) => {
      const wb = XLSX.read(evt.target.result, { type: 'binary', raw: false });
      const sPrice = findSheetByName(wb, 'Price');
      const sPn = findSheetByName(wb, 'Part number');
      const sCt = findSheetByName(wb, 'Cycle time');

      masterDB.rawArrays = { prices: Array.of(), partNumbers: Array.of(), cycleTimes: Array.of() };
      masterDB.cycleTimes = {};

      if (sPrice) {
        XLSX.utils.sheet_to_json(sPrice).forEach(r => {
          const pn = cleanKey(r['Part Number'] || r['Part number']);
          const pr = parseExcelNum(r['Price']);
          if (pn && pr > 0) {
            masterDB.prices[pn] = pr;
            masterDB.rawArrays.prices.push([pn, pr]);
          }
        });
      }
      if (sPn) {
        XLSX.utils.sheet_to_json(sPn).forEach(r => {
          const pn = cleanKey(r['Part number'] || r['Part Number']);
          const proj = String(r['Project'] || 'Khác').trim();
          const fam = String(r['Family'] || '').trim();
          if (pn) {
            masterDB.partInfo[pn] = { project: proj, family: fam };
            masterDB.rawArrays.partNumbers.push([proj, pn, fam]);
          }
        });
      }
      if (sCt) {
        XLSX.utils.sheet_to_json(sCt).forEach(r => {
          const pm = cleanKey(r['PartMaster'] || r['Part Master'] || r['Part number'] || r['Part Number']);
          const ctVal = parseExcelNum(r['CycleTime'] || r['Cycle Time']);
          const rawProd = parseExcelNum(r['Productivity'] || r['PRODUCTIVITY']);
          const prodVal = rawProd > 0 ? rawProd : 1;
          // Tự động tính NET_CT = CycleTime / (100 * Productivity)
          const netCtVal = ctVal > 0 ? Number((ctVal / (100 * prodVal)).toFixed(6)) : 0;

          if (pm) {
            if (!masterDB.cycleTimes[pm]) {
              masterDB.cycleTimes[pm] = { ct: 0, productivity: prodVal, netCt: 0, steps: 0 };
            }
            masterDB.cycleTimes[pm].ct += ctVal;
            masterDB.cycleTimes[pm].netCt += netCtVal;
            masterDB.cycleTimes[pm].steps += 1;

            masterDB.rawArrays.cycleTimes.push([pm, ctVal, prodVal, netCtVal]);
          }
        });
      }

      let rtCount = 0;
      wb.SheetNames.forEach(sName => {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sName]);
        if (!rows || rows.length === 0) return;

        const sampleKeys = Object.keys(rows[0]).map(k => k.trim().toLowerCase());
        const hasYearCol = sampleKeys.some(k => k === 'năm' || k === 'year');
        const hasMonthCol = sampleKeys.some(k => k === 'tháng' || k === 'month');
        if (!hasYearCol || !hasMonthCol) return;

        rows.forEach(r => {
          const year = parseInt(r['Năm'] || r['Year'], 10);
          const rawMonth = String(r['Tháng'] || r['Month'] || '').trim();
          if (!year || !rawMonth) return;

          let monthNorm = rawMonth.slice(0, 3);
          monthNorm = monthNorm.charAt(0).toUpperCase() + monthNorm.slice(1).toLowerCase();
          if (!MONTH_NAMES.includes(monthNorm)) {
            const mNum = parseInt(rawMonth, 10);
            if (mNum >= 1 && mNum <= 12) monthNorm = MONTH_NAMES[mNum - 1];
          }

          const rateKey = Object.keys(r).find(k => k.toLowerCase().includes('giá') || k.toLowerCase().includes('rate'));
          const rateVal = rateKey ? parseExcelNum(r[rateKey]) : NaN;

          const targetKey = Object.keys(r).find(k => k.toLowerCase().includes('target'));
          let targetVal = NaN;
          if (targetKey) {
            const rawT = String(r[targetKey]).trim();
            targetVal = parseExcelNum(rawT.replace('%', ''));
            if (!rawT.includes('%') && targetVal > 0 && targetVal < 1) {
              targetVal = Number((targetVal * 100).toFixed(1));
            }
          }

          let item = rateTargetList.find(x => x.year === year && x.month === monthNorm);
          if (!item) {
            item = { year, month: monthNorm, rate: 3.5, target: 7.5 };
            rateTargetList.push(item);
          }
          if (!isNaN(rateVal) && rateVal > 0) item.rate = rateVal;
          if (!isNaN(targetVal) && targetVal > 0) item.target = targetVal;
          rtCount++;
        });
      });

      if (rtCount > 0) renderRateTargetTable();
      refreshAllUI(true);

      const summaryEl = document.getElementById('masterPreviewSummary');
      if (summaryEl) {
        summaryEl.innerHTML = `✅ Đã đọc <b>${file.name}</b>:<br>• Price: <b>${masterDB.rawArrays.prices.length}</b> | Part number: <b>${masterDB.rawArrays.partNumbers.length}</b> | Cycle time: <b>${masterDB.rawArrays.cycleTimes.length}</b> dòng (${Object.keys(masterDB.cycleTimes).length} mã FG) | Giá NC & Target: <b>${rtCount}</b>`;
      }
    };
    reader.readAsBinaryString(file);
  });
}
// === KẾT THÚC JS 5/20 ===



// ============================================================================
// === BẮT ĐẦU JS 6/20: ĐỌC FILE OUTPUT TC01, QUY ĐỔI CA ĐÊM & CHỐNG TRÙNG    ===
// ============================================================================
function bindOutputUploadEvent() {
  document.getElementById('fileOutputInput')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') return alert('Thư viện đọc Excel (XLSX) chưa tải xong, vui lòng tải lại trang!');

    const reader = new FileReader();
    reader.onload = (evt) => {
      const wb = XLSX.read(evt.target.result, { type: 'binary', cellDates: false });
      const sheet = findSheetByName(wb, 'HCM TC01 Production Reporting') || wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });

      let startIdx = matrix.findIndex(r => cleanKey(r[0]) === 'PART NUMBER');
      if (startIdx === -1) startIdx = 4;

      pendingNewTransactions = Array.of();
      let dupCount = 0;
      let nightShiftCount = 0;

      for (let i = startIdx + 1; i < matrix.length; i++) {
        const r = matrix[i];
        if (!r || r.length < 7) continue;

        const pn = cleanKey(r[0]);
        const wh = cleanKey(r[1]);
        const wo = String(r[2] || '').trim();
        const woPos = String(r[3] || '').trim();
        const rawDate = String(r[4] || '').trim();
        const rawTime = String(r[5] || '').trim();
        const qty = parseFloat(String(r[6] || '0').replace(/,/g, ''));

        if (!pn || pn === 'TOTAL' || isNaN(qty) || qty <= 0) continue;
        if (wh && wh !== 'FG') continue;

        const txKey = `${wo}_${woPos}_${rawDate}_${rawTime}`;
        if (outputHistoryMap[txKey]) {
          dupCount++;
          continue;
        }

        const prodDate = computeProdDate(rawDate, rawTime);
        if (!prodDate) continue;
        if (prodDate !== normalizeDate(rawDate)) nightShiftCount++;

        const unitPrice = masterDB.prices[pn] || 0;
        const sales = Number((qty * unitPrice).toFixed(4));
        const project = (masterDB.partInfo[pn] && masterDB.partInfo[pn].project) || 'Khác';

        const tx = { txKey, prodDate, rawDate, time: rawTime, partNumber: pn, warehouse: wh || 'FG', wo, woPos, qty, unitPrice, sales, project };
        outputHistoryMap[txKey] = tx;
        pendingNewTransactions.push(tx);
      }

      const upSummary = document.getElementById('uploadPreviewSummary');
      if (upSummary) {
        upSummary.innerHTML = `✅ File <b>${file.name}</b>: Mới <b>${pendingNewTransactions.length}</b> dòng | Trùng: <b>${dupCount}</b> | Ca đêm lùi ngày: <b>${nightShiftCount}</b>`;
      }
      refreshAllUI(true);
    };
    reader.readAsBinaryString(file);
  });
}
// === KẾT THÚC JS 6/20 ===
// ============================================================================
// === BẮT ĐẦU JS 7/20: ĐẨY DỮ LIỆU LÊN GOOGLE SHEET & XÓA DỮ LIỆU CŨ         ===
// ============================================================================
function bindCloudPushAndClearEvents() {
  document.getElementById('btnUploadMasterToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('Vui lòng dán URL Apps Script Web App (/exec) ở Mục 4!');
    await fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({
        masterData: masterDB.rawArrays,
        rateTargets: rateTargetList
      })
    });
    alert('Đã gửi xong toàn bộ Master Data (4 sheet) lên Google Sheet Database!');
  });

  document.getElementById('btnUploadOutputToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('Vui lòng dán URL Apps Script Web App (/exec) ở Mục 4!');
    if (pendingNewTransactions.length === 0) return alert('Không có dòng Output mới nào để đẩy.');
    await fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ transactions: pendingNewTransactions })
    });
    alert(`Đã gửi ${pendingNewTransactions.length} giao dịch Output mới lên Google Sheet!`);
    pendingNewTransactions = Array.of();
    lastRenderSignature = "";
    setTimeout(() => pullAllFromDatabase(true), 1500);
  });
}

window.clearDatabaseSection = async function(target) {
  const labels = {
    OUTPUT: 'Lịch sử Output (Output_History)',
    MASTER: 'Master Data (Price, Part Number, Cycle Time)',
    RATE_TARGET: 'Bảng Giá nhân công & Target',
    LABOR_SYNC: 'Bảng Sync Giờ công (Labor_Raw_Sync & Rework_Sync)',
    ALL: 'TOÀN BỘ DỮ LIỆU TRÊN WEB VÀ GOOGLE SHEET'
  };
  if (!confirm(`Bạn có chắc chắn muốn XÓA: ${labels[target]}?\nHành động này không thể hoàn tác!`)) return;

  if (target === 'OUTPUT' || target === 'ALL') {
    outputHistoryMap = {};
    pendingNewTransactions = Array.of();
    const el = document.getElementById('uploadPreviewSummary');
    if (el) el.textContent = 'Đã xóa sạch lịch sử Output.';
  }
  if (target === 'MASTER' || target === 'ALL') {
    masterDB = { prices: {}, partInfo: {}, cycleTimes: {}, rawArrays: { prices: Array.of(), partNumbers: Array.of(), cycleTimes: Array.of() } };
    const el = document.getElementById('masterPreviewSummary');
    if (el) el.textContent = 'Đã xóa sạch Master Data.';
  }
  if (target === 'RATE_TARGET' || target === 'ALL') {
    rateTargetList = Array.of();
    localStorage.removeItem('lts_rate_targets');
    renderRateTargetTable();
  }
  if (target === 'LABOR_SYNC' || target === 'ALL') {
    directHoursMap = {};
    supportHoursMap = {};
    supportDetailsList = Array.of();
  }

  refreshAllUI(true);

  if (appConfig.urlGas) {
    await fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ clearAction: target })
    });
    alert(`Đã xóa thành công: ${labels[target]}!`);
  } else {
    alert(`Đã xóa dữ liệu trên trình duyệt (${labels[target]}).`);
  }
};
// === KẾT THÚC JS 7/20 ===


// ============================================================================
// === BẮT ĐẦU JS 8/20: HIỂN THỊ TỨC THÌ TỪ CACHE & ĐỒNG BỘ NGẦM GOOGLE SHEET ===
// ============================================================================
var lastPulledDataFingerprint = "";
const DB_CACHE_KEY = "lts_full_db_cache_v2";

function updateProjectDropdown() {
  const sel = document.getElementById('dashProjectFilter');
  if (!sel) return;
  const currentVal = sel.value;
  const projects = new Set();
  Object.values(masterDB.partInfo).forEach(info => { if (info.project) projects.add(info.project); });
  Object.values(outputHistoryMap).forEach(tx => { if (tx.project) projects.add(tx.project); });

  const sorted = Array.from(projects).sort();
  sel.innerHTML = '<option value="ALL">☑️ Tất cả Project</option>' +
    sorted.map(p => `<option value="${p}">${p}</option>`).join('');
  if (sorted.includes(currentVal)) sel.value = currentVal;
}

function applyDatabasePayload(data, isFromCache = false) {
  if (!data || data.status !== 'ok') return;

  if (data.prices && Object.keys(data.prices).length > 0) {
    masterDB.prices = {};
    Object.assign(masterDB.prices, data.prices);
  }
  if (data.partInfo && Object.keys(data.partInfo).length > 0) {
    masterDB.partInfo = {};
    Object.assign(masterDB.partInfo, data.partInfo);
  }
  if (data.cycleTimes && Object.keys(data.cycleTimes).length > 0) {
    masterDB.cycleTimes = {};
    Object.entries(data.cycleTimes).forEach(([k, val]) => {
      const cleanK = cleanKey(k);
      if (cleanK && val) {
        masterDB.cycleTimes[cleanK] = {
          ct: Number(val.ct || 0),
          productivity: Number(val.productivity || 0),
          netCt: Number(val.netCt || 0),
          steps: Number(val.steps || 1)
        };
      }
    });
  }

  if (data.directHoursByDate && Object.keys(data.directHoursByDate).length > 0) {
    directHoursMap = {};
    Object.entries(data.directHoursByDate).forEach(([k, v]) => {
      const iso = normalizeDate(k);
      if (iso) directHoursMap[iso] = (directHoursMap[iso] || 0) + Number(v || 0);
    });
  }

  if (data.supportHoursByDate && Object.keys(data.supportHoursByDate).length > 0) {
    supportHoursMap = {};
    Object.entries(data.supportHoursByDate).forEach(([k, v]) => {
      const iso = normalizeDate(k);
      if (iso) supportHoursMap[iso] = (supportHoursMap[iso] || 0) + Number(v || 0);
    });
  }

  if (data.supportDetails && data.supportDetails.length > 0) {
    supportDetailsList = data.supportDetails.map(s => ({ ...s, date: normalizeDate(s.date) }));
  }
  if (data.rateTargets && data.rateTargets.length > 0) {
    rateTargetList = data.rateTargets;
    renderRateTargetTable();
  }
  if (data.actionPlans && data.actionPlans.length > 0) {
    actionPlans = data.actionPlans;
  }

  if (data.outputRows && data.outputRows.length > 0) {
    outputHistoryMap = {};
    data.outputRows.forEach(tx => {
      const cleanDate = normalizeDate(tx.prodDate);
      tx.prodDate = cleanDate;
      outputHistoryMap[tx.txKey] = tx;
    });
  }

  updateProjectDropdown();
  refreshAllUI(true);

  if (!isFromCache && Object.keys(outputHistoryMap).length > 0) {
    try { localStorage.setItem(DB_CACHE_KEY, JSON.stringify(data)); } catch (e) {}
  }
}

function loadInstantCacheOnBoot() {
  try {
    const cachedStr = localStorage.getItem(DB_CACHE_KEY);
    if (cachedStr) {
      const cachedData = JSON.parse(cachedStr);
      lastPulledDataFingerprint = JSON.stringify({
        outLen: (cachedData.outputRows || Array.of()).length,
        lastOutKey: (cachedData.outputRows && cachedData.outputRows.length) ? cachedData.outputRows[cachedData.outputRows.length - 1].txKey : '',
        outSalesSum: (cachedData.outputRows || Array.of()).reduce((s, r) => s + Number(r.sales || 0), 0).toFixed(2),
        dirHours: cachedData.directHoursByDate || {},
        supHours: cachedData.supportHoursByDate || {},
        supDetLen: (cachedData.supportDetails || Array.of()).length,
        priceLen: Object.keys(cachedData.prices || {}).length,
        ctHash: JSON.stringify(cachedData.cycleTimes || {}),
        rtStr: JSON.stringify(cachedData.rateTargets || Array.of()),
        actStr: JSON.stringify(cachedData.actionPlans || Array.of())
      });
      applyDatabasePayload(cachedData, true);
    }
  } catch (e) {}
}

async function pullAllFromDatabase(forceRefresh = false) {
  const statusEl = document.getElementById('syncStatus');
  if (!appConfig.urlGas) {
    if (statusEl) statusEl.textContent = '⚠ Chưa dán URL Apps Script';
    return;
  }
  if (statusEl && !lastPulledDataFingerprint) {
    statusEl.textContent = '⏳ Đang tải dữ liệu...';
  }
  try {
    const res = await fetch(appConfig.urlGas, {
      method: 'GET',
      redirect: 'follow'
    });
    const data = await res.json();
    if (data.status === 'ok') {
      const newFingerprint = JSON.stringify({
        outLen: (data.outputRows || Array.of()).length,
        lastOutKey: (data.outputRows && data.outputRows.length) ? data.outputRows[data.outputRows.length - 1].txKey : '',
        outSalesSum: (data.outputRows || Array.of()).reduce((s, r) => s + Number(r.sales || 0), 0).toFixed(2),
        dirHours: data.directHoursByDate || {},
        supHours: data.supportHoursByDate || {},
        supDetLen: (data.supportDetails || Array.of()).length,
        priceLen: Object.keys(data.prices || {}).length,
        ctHash: JSON.stringify(data.cycleTimes || {}),
        rtStr: JSON.stringify(data.rateTargets || Array.of()),
        actStr: JSON.stringify(data.actionPlans || Array.of())
      });

      const nowTime = new Date().toLocaleTimeString('vi-VN');
      if (!forceRefresh && newFingerprint === lastPulledDataFingerprint) {
        if (statusEl) statusEl.textContent = `● Dữ liệu mới nhất (${nowTime})`;
        return;
      }

      lastPulledDataFingerprint = newFingerprint;
      applyDatabasePayload(data, false);
      if (statusEl) statusEl.textContent = `● Đã đồng bộ (${nowTime})`;
    }
  } catch (e) {
    console.error('Lỗi tải dữ liệu GAS:', e);
    if (statusEl) statusEl.textContent = '⚠ Lỗi kết nối Database';
  }
}
// === KẾT THÚC JS 8/20 ===



// ============================================================================
// === BẮT ĐẦU JS 9/20: PLUGIN NEON GLOW & NHÃN SỐ LIỆU TRỰC TIẾP TRÊN BIỂU ĐỒ ===
// ============================================================================
const neonGlowPlugin = {
  id: 'neonGlow',
  beforeDatasetDraw(chart, args) {
    const isDark = document.body.classList.contains('dark-mode');
    if (!isDark) return;
    const { ctx } = chart;
    const ds = chart.data.datasets[args.index];
    if (!ds || !ds.glowColor) return;

    ctx.save();
    ctx.shadowColor = ds.glowColor;
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;
  },
  afterDatasetDraw(chart) {
    if (!document.body.classList.contains('dark-mode')) return;
    chart.ctx.restore();
  }
};

function formatPointLabel(val, unit = '%') {
  const num = Number(val);
  if (unit === '$k') return num >= 1000 ? '$' + (num / 1000).toFixed(0) + 'k' : '$' + num.toFixed(0);
  if (unit === '$') return '$' + num.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (unit === 'h') return num.toFixed(0) + 'h';
  return num.toFixed(1) + '%';
}

const inlineValueLabelsPlugin = {
  id: 'inlineValueLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const isDark = document.body.classList.contains('dark-mode');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    chart.data.datasets.forEach((dataset, dsIndex) => {
      if (dataset.hideValueLabels) return;
      const meta = chart.getDatasetMeta(dsIndex);
      if (meta.hidden) return;

      const unit = dataset.valueUnit || '%';
      const offsetY = dataset.labelOffsetY !== undefined ? dataset.labelOffsetY : -6;

      meta.data.forEach((point, idx) => {
        const val = dataset.data[idx];
        if (val === null || val === undefined || val <= 0) return;

        const text = formatPointLabel(val, unit);
        ctx.font = 'bold 9.5px Segoe UI, Arial, sans-serif';
        const textWidth = ctx.measureText(text).width;

        const padX = 3;
        const boxH = 12;
        const yPos = point.y + offsetY;
        ctx.fillStyle = isDark ? 'rgba(19, 23, 32, 0.86)' : 'rgba(255, 255, 255, 0.9)';
        ctx.fillRect(point.x - textWidth / 2 - padX, yPos - boxH, textWidth + padX * 2, boxH);

        ctx.fillStyle = isDark ? (dataset.valueColorDark || '#ffffff') : (dataset.valueColorLight || '#0f172a');
        ctx.fillText(text, point.x, yPos - 1);
      });
    });
    ctx.restore();
  }
};
// === KẾT THÚC JS 9/20 ===
// ============================================================================
// === BẮT ĐẦU JS 10/20: HÀM VẼ BIỂU ĐỒ LINE & CLICK DRILL-DOWN (AN TOÀN)     ===
// ============================================================================
function drawLine(id, labels, lts, targetArr, sup = null) {
  if (typeof Chart === 'undefined') {
    setTimeout(() => drawLine(id, labels, lts, targetArr, sup), 300);
    return;
  }
  const canvasEl = document.getElementById(id);
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  if (charts[id]) charts[id].destroy();

  const isDark = document.body.classList.contains('dark-mode');
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)';

  const gradBlue = ctx.createLinearGradient(0, 0, 0, 260);
  gradBlue.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.32)' : 'rgba(13, 148, 136, 0.20)');
  gradBlue.addColorStop(1, 'rgba(56, 189, 248, 0.0)');

  const gradViolet = ctx.createLinearGradient(0, 0, 0, 260);
  gradViolet.addColorStop(0, isDark ? 'rgba(168, 85, 247, 0.28)' : 'rgba(99, 102, 241, 0.16)');
  gradViolet.addColorStop(1, 'rgba(168, 85, 247, 0.0)');

  const ds = [
    {
      label: 'Labor to Sale',
      data: lts,
      valueUnit: '%',
      borderColor: isDark ? '#38bdf8' : '#0d9488',
      backgroundColor: gradBlue,
      glowColor: 'rgba(56, 189, 248, 0.85)',
      valueColorDark: '#7dd3fc',
      valueColorLight: '#0f766e',
      fill: true,
      borderWidth: 2.5,
      tension: 0.42,
      pointRadius: 4.5,
      pointBackgroundColor: isDark ? '#38bdf8' : '#0d9488',
      pointBorderColor: '#ffffff',
      pointBorderWidth: 1.5
    },
    {
      label: 'Target',
      data: targetArr,
      borderColor: '#ef4444',
      borderWidth: 1.5,
      borderDash: Array.of(5, 4),
      pointRadius: 0,
      stepped: true,
      hideValueLabels: true
    }
  ];

  if (sup) {
    ds.push({
      label: '% Cost Support',
      data: sup,
      valueUnit: '%',
      borderColor: isDark ? '#a855f7' : '#6366f1',
      backgroundColor: gradViolet,
      glowColor: 'rgba(168, 85, 247, 0.85)',
      valueColorDark: '#d8b4fe',
      valueColorLight: '#4338ca',
      fill: true,
      borderWidth: 2.2,
      tension: 0.42,
      pointRadius: 3.5,
      pointBackgroundColor: isDark ? '#a855f7' : '#6366f1',
      pointBorderColor: '#ffffff',
      pointBorderWidth: 1.2
    });
  }

  charts[id] = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: ds },
    plugins: Array.of(neonGlowPlugin, inlineValueLabelsPlugin),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      layout: { padding: { top: 24, right: 16, left: 8 } },
      onClick: (evt, elements) => {
        if (!elements || elements.length === 0) return;
        const idx = elements[0].index;
        const lbl = labels[idx];
        if (lbl && typeof handleChartPointClick === 'function') {
          handleChartPointClick(id, lbl);
        }
      },
      plugins: {
        legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 14, font: { size: 11 } } }
      },
      scales: {
        x: { ticks: { color: tickColor, font: { size: 10 } }, grid: { color: 'transparent' } },
        y: {
          beginAtZero: true,
          suggestedMax: 20,
          ticks: { color: tickColor, font: { size: 10 }, callback: v => v + '%' },
          grid: { color: gridColor }
        }
      }
    }
  });
}
// === KẾT THÚC JS 10/20 ===
// ============================================================================
// === BẮT ĐẦU JS 11/20: CHẾ ĐỘ SÁNG/TỐI, ĐỒNG HỒ & 5 VÒNG TRÒN DONUT         ===
// ============================================================================
function applyThemeMode(isDark) {
  document.body.classList.toggle('dark-mode', isDark);
  localStorage.setItem('lts_dark_mode', isDark ? '1' : '0');
  const btn = document.getElementById('btnToggleTheme');
  if (btn) btn.textContent = isDark ? '☀️ Light Mode' : '🌙 Dark Mode';
  if (typeof refreshAllUI === 'function') refreshAllUI(true);
}

function bindThemeToggleEvent() {
  document.getElementById('btnToggleTheme')?.addEventListener('click', () => {
    applyThemeMode(!document.body.classList.contains('dark-mode'));
  });
}

function updateLiveClock() {
  const now = new Date();
  const h = now.getHours();
  const greet = h < 12 ? 'Chào buổi sáng, Quản Lý Sản Xuất' : (h < 18 ? 'Chào buổi chiều, Quản Lý Sản Xuất' : 'Chào buổi tối, Quản Lý Sản Xuất');
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const dateStr = `${days[now.getDay()]}, ${String(now.getDate()).padStart(2, '0')} Th${now.getMonth() + 1} ${now.getFullYear()}`;
  const timeStr = `${now.toLocaleTimeString('vi-VN')} • Đồng bộ 30s`;

  const gEl = document.getElementById('greetingLine');
  const dEl = document.getElementById('liveDateText');
  const cEl = document.getElementById('liveClockText');
  if (gEl) gEl.textContent = greet;
  if (dEl) dEl.textContent = dateStr;
  if (cEl) cEl.textContent = timeStr;
}
setInterval(updateLiveClock, 1000);
updateLiveClock();

function syncDonutRings() {
  const parsePct = (id) => parseFloat((document.getElementById(id)?.textContent || '0').replace(/[^0-9.]/g, '')) || 0;
  const ltsVal = parsePct('kpiLtsPct');
  const effVal = parsePct('kpiEffPct');
  const dirVal = parsePct('kpiDirectPctBadge');
  const supVal = parsePct('kpiSupportPctBadge');

  const setRing = (ringId, txtId, val, scaleFactor = 1) => {
    const r = document.getElementById(ringId);
    const t = document.getElementById(txtId);
    if (r) r.style.setProperty('--pct', Math.min(100, Math.max(0, val * scaleFactor)));
    if (t) t.textContent = val.toFixed(1) + '%';
  };
  setRing('ringLts', 'ringLtsTxt', ltsVal, 5);
  setRing('ringEff', 'ringEffTxt', effVal, 1);
  setRing('ringDirect', 'ringDirectTxt', dirVal, 5);
  setRing('ringSupport', 'ringSupportTxt', supVal, 10);
}
// === KẾT THÚC JS 11/20 ===

// ============================================================================
// === BẮT ĐẦU JS 12A/20: POPUP DRILL-DOWN KHI BẤM VÀO ĐIỂM TRÊN BIỂU ĐỒ      ===
// ============================================================================
window.closeDrillModal = function() {
  document.getElementById('drillModal')?.classList.remove('open');
};

window.jumpToAnalysisTab = function() {
  closeDrillModal();
  document.querySelector('.nav-btn[data-tab="tab-analysis"]')?.click();
};

window.handleChartPointClick = function(chartId, label) {
  if (!label || label === 'YTD') return;
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const selYear = parseInt(document.getElementById('dashYear')?.value, 10) || 2026;
  const selProject = document.getElementById('dashProjectFilter')?.value || 'ALL';
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';

  let title = '';
  let targetRows = Array.of();
  let txList = Array.of();
  let supList = Array.of();

  if (chartId === 'chartDaily') {
    const isoDate = `${selMonthStr}-${label.padStart(2, '0')}`;
    title = `📅 Chi tiết sản xuất & chi phí ngày ${isoDate}`;
    targetRows = latestEnrichedCache.filter(r => r.date === isoDate);
    txList = Object.values(outputHistoryMap).filter(tx => tx.prodDate === isoDate && (selProject === 'ALL' || tx.project === selProject));
    supList = supportDetailsList.filter(s => s.date === isoDate);
  } else if (chartId === 'chartWeekly') {
    const wNum = parseInt(label.replace('W', ''), 10);
    title = `📊 Chi tiết tổng hợp Tuần ${label} (Năm ${selYear})`;
    targetRows = latestEnrichedCache.filter(r => r.week === wNum);
    const datesInWeek = new Set(targetRows.map(r => r.date));
    txList = Object.values(outputHistoryMap).filter(tx => datesInWeek.has(tx.prodDate) && (selProject === 'ALL' || tx.project === selProject));
    supList = supportDetailsList.filter(s => datesInWeek.has(s.date));
  } else if (chartId === 'chartMonthly') {
    const mNum = parseInt(label.replace('T', ''), 10);
    const mPrefix = `${selYear}-${String(mNum).padStart(2, '0')}`;
    title = `🗓️ Chi tiết tổng hợp Tháng ${mNum}/${selYear}`;
    targetRows = latestEnrichedCache.filter(r => r.month === mPrefix);
    txList = Object.values(outputHistoryMap).filter(tx => tx.prodDate.startsWith(mPrefix) && (selProject === 'ALL' || tx.project === selProject));
    supList = supportDetailsList.filter(s => s.date.startsWith(mPrefix));
  }

  const sumSales = targetRows.reduce((a, b) => a + b.sales, 0);
  const sumCost = targetRows.reduce((a, b) => a + b.dCost, 0);
  const sumDirectH = targetRows.reduce((a, b) => a + b.dHrs, 0);
  const sumSupH = targetRows.reduce((a, b) => a + b.sHrs, 0);
  const ratio = sumSales > 0 ? ((sumCost / sumSales) * 100).toFixed(1) : '0.0';

  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalSubtitle').textContent = `Project: ${selProject === 'ALL' ? 'Tất cả' : selProject} • Chuẩn CT: ${ctMode} • Có ${txList.length} giao dịch Output`;

  document.getElementById('modalBodyContent').innerHTML = `
    <div class="modal-kpi-strip">
      <div class="m-stat"><small>Doanh thu Sales</small><b style="color:#38bdf8">$${sumSales.toFixed(1)}</b></div>
      <div class="m-stat"><small>Tổng CP NC (HC+OT)</small><b style="color:#f59e0b">$${sumCost.toFixed(1)}</b></div>
      <div class="m-stat"><small>Tỷ lệ Labor/Sale</small><b style="color:#10b981">${ratio}%</b></div>
      <div class="m-stat"><small>Giờ HC+OT / Rework</small><b>${sumDirectH.toFixed(1)}h / ${sumSupH.toFixed(1)}h</b></div>
    </div>

    <div>
      <b style="font-size:12px;">1. Danh sách Giao dịch Output & Định mức Cycle Time:</b>
      <div class="table-scroll" style="max-height:190px;margin-top:6px;">
        <table class="styled-table">
          <thead><tr><th>Ngày SX</th><th>Project</th><th>Part Number (FG)</th><th>Sản lượng</th><th>Định mức CT</th><th>Giờ Chuẩn</th><th>Doanh thu ($)</th></tr></thead>
          <tbody>
            ${txList.length ? txList.map(t => {
              const ctInfo = getPartStdDisplayInfo(t.partNumber, ctMode);
              const stdH = calcPartStdHours(t.partNumber, t.qty, ctMode);
              const warnStyle = ctInfo.includes('Thiếu') ? 'color:#ef4444;font-weight:700;' : 'color:#06b6d4;';
              return `<tr><td>${t.prodDate}</td><td>${t.project}</td><td><b>${t.partNumber}</b></td><td>${t.qty.toLocaleString()}</td><td style="${warnStyle}">${ctInfo}</td><td><b>${stdH.toFixed(1)}h</b></td><td><b>$${Number(t.sales).toFixed(1)}</b></td></tr>`;
            }).join('') : '<tr><td colspan="7">Không có giao dịch Output.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div>
      <b style="font-size:12px;">2. Chi tiết Giờ Hỗ trợ / Rework phát sinh (Bóc tách riêng):</b>
      <div class="table-scroll" style="max-height:150px;margin-top:6px;">
        <table class="styled-table">
          <thead><tr><th>Ngày</th><th>Phân loại</th><th>Ghi chú chi tiết</th><th>Số giờ</th><th>OPs (12h)</th></tr></thead>
          <tbody>
            ${supList.length ? supList.map(s => `<tr><td>${s.date}</td><td>${s.type}</td><td>${s.note}</td><td>${s.hours.toFixed(1)}h</td><td>${(s.hours / 12).toFixed(1)}</td></tr>`).join('') : '<tr><td colspan="5">Không phát sinh giờ hỗ trợ / Rework.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 12A/20 ===
// ============================================================================
// === BẮT ĐẦU JS 12B/20: POPUP GIẢI THÍCH CÔNG THỨC & CHI TIẾT 5 THẺ KPI     ===
// ============================================================================
window.openKpiDrilldown = function(type) {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const rows = latestEnrichedCache.filter(r => r.month === selMonthStr && isItemChecked(dayFilterState, r.date.slice(8, 10)) && (r.sales > 0 || r.dHrs > 0 || r.sHrs > 0));

  const totSales = rows.reduce((a, b) => a + b.sales, 0);
  const totQty = rows.reduce((a, b) => a + b.qty, 0);
  const totStdH = rows.reduce((a, b) => a + b.stdHrs, 0);
  const totDirH = rows.reduce((a, b) => a + b.dHrs, 0);
  const totSupH = rows.reduce((a, b) => a + b.sHrs, 0);
  const totDirCost = rows.reduce((a, b) => a + b.dCost, 0);
  const totSupCost = rows.reduce((a, b) => a + b.sCost, 0);
  const rate = rows.length ? rows[0].rate : 3.7;
  const target = rows.length ? rows[0].target : 7.5;

  const titles = {
    LTS: `📐 Giải Thích Công Thức & Chi Tiết: Tỷ Lệ Labor to Sale (%) — ${selMonthStr}`,
    EFF: `📐 Giải Thích Công Thức & Chi Tiết: Hiệu Suất Nhân Công (Eff %) — ${selMonthStr}`,
    SALES: `📐 Giải Thích Công Thức & Chi Tiết: Doanh Thu & Sản Lượng — ${selMonthStr}`,
    DIRECT: `📐 Giải Thích Công Thức & Chi Tiết: Chi Phí & Giờ Công Hành Chính + OT — ${selMonthStr}`,
    SUPPORT: `📐 Giải Thích Công Thức & Chi Tiết: Chi Phí & Giờ Rework (Bóc Tách Riêng) — ${selMonthStr}`
  };

  const formulaGuides = {
    LTS: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Tỷ lệ Labor to Sale (%):</b><br>
        • <b>Công thức:</b> <code>(Tổng Chi Phí Nhân Công [HC + OT] ÷ Tổng Doanh Thu) × 100%</code><br>
        • <b>Số liệu kỳ ${selMonthStr}:</b> <code>($${totDirCost.toFixed(1)} ÷ $${totSales.toFixed(1)}) × 100%</code> = <b style="color:#10b981;">${totSales > 0 ? ((totDirCost / totSales) * 100).toFixed(1) : '0.0'}%</b> (So với Target <b>${target.toFixed(1)}%</b>).<br>
        • <b>Lưu ý:</b> Chi phí Rework ($${totSupCost.toFixed(1)}) đã nằm trong quỹ giờ HC+OT nên không cộng trùng 2 lần.
      </div>`,
    EFF: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Hiệu Suất Nhân Công (Eff %) theo chuẩn ${ctMode}:</b><br>
        • <b>1. Giờ Chuẩn (${ctMode}):</b> ${ctMode === 'CT'
          ? '<code>Σ (Output × Tổng CycleTime [phút/100pcs]) ÷ 6000</code>'
          : '<code>Σ (Output × Tổng NET_CT [phút/1pc]) ÷ 60</code>'} = <b style="color:#06b6d4;">${totStdH.toFixed(1)}h</b>.<br>
        • <b>2. Giờ Thực Tế (HC + OT):</b> Tổng giờ công nhân đứng chuyền đã trả lương = <b>${totDirH.toFixed(1)}h</b>.<br>
        • <b>3. Hiệu Suất (Eff %):</b> <code>(${totStdH.toFixed(1)}h ÷ ${totDirH.toFixed(1)}h) × 100%</code> = <b style="color:#38bdf8;">${totDirH > 0 ? ((totStdH / totDirH) * 100).toFixed(1) : '0.0'}%</b> (Chênh lệch: <b>${(totStdH - totDirH) >= 0 ? '+' : ''}${(totStdH - totDirH).toFixed(1)}h</b>).<br>
        • <i>Giải thích khác biệt:</i> <b>C/T gốc</b> là thời gian định mức chưa chia năng suất; <b>NET_CT</b> là thời gian chuẩn sau khi đã chia hệ số Productivity (thường nhỏ hơn C/T gốc từ 10%–20%).
      </div>`,
    SALES: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Doanh Thu & Sản Lượng:</b><br>
        • <b>Công thức:</b> <code>Σ (Sản lượng Output từng mã FG × Đơn giá USD theo Master Price)</code><br>
        • <b>Số liệu kỳ ${selMonthStr}:</b> Tổng sản lượng <b>${totQty.toLocaleString()} pcs</b> → Tổng doanh thu <b style="color:#a855f7;">$${totSales.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>.
      </div>`,
    DIRECT: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Giờ & Chi Phí Nhân Công Thực Tế (HC + OT):</b><br>
        • <b>Giờ Hành chính (HC):</b> <code>(Tổng số người làm − Số Leader) × 7 giờ/người</code> (từ sheet Báo cáo nhân sự).<br>
        • <b>Giờ Tăng ca (OT):</b> <code>Giờ kết thúc − Giờ bắt đầu</code> (trừ 0.5h nghỉ nếu ca tăng ca ≥ 3h, từ sheet Đăng ký tăng ca).<br>
        • <b>Tổng Chi Phí:</b> <code>${totDirH.toFixed(1)}h × $${rate.toFixed(1)}/giờ</code> = <b style="color:#f59e0b;">$${totDirCost.toFixed(1)}</b> (chiếm <b>${totSales > 0 ? ((totDirCost / totSales) * 100).toFixed(1) : '0.0'}%</b> Doanh thu).
      </div>`,
    SUPPORT: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Giờ & Chi Phí Rework / Support (Bóc tách riêng):</b><br>
        • <b>Nguồn dữ liệu:</b> Tổng hợp từ cột <i>Tổng số giờ</i> và <i>Ghi chú nếu có (Cột I)</i> của sheet Rework.<br>
        • <b>Số liệu kỳ ${selMonthStr}:</b> Tổng <b style="color:#ec4899;">${totSupH.toFixed(1)}h</b> × $${rate.toFixed(1)}/giờ = <b style="color:#ec4899;">$${totSupCost.toFixed(1)}</b> (tương đương <b>${totSales > 0 ? ((totSupCost / totSales) * 100).toFixed(1) : '0.0'}%</b> Doanh thu).<br>
        • <b>Ý nghĩa:</b> Phản ánh phần quỹ giờ trong tổng HC+OT bị tiêu tốn cho các công việc không tạo ra Output.
      </div>`
  };

  document.getElementById('modalTitle').textContent = titles[type] || 'Giải thích & Chi tiết chỉ số';
  document.getElementById('modalSubtitle').textContent = `Bấm vào bất kỳ dòng ngày nào bên dưới để xem sâu từng Part Number (FG) & số công đoạn CT`;

  document.getElementById('modalBodyContent').innerHTML = `
    ${formulaGuides[type] || ''}
    <div class="table-scroll" style="max-height:320px;">
      <table class="styled-table">
        <thead>
          <tr><th>Ngày</th><th>Tuần</th><th>Output</th><th>Sales ($)</th><th>Giờ Chuẩn (${ctMode})</th><th>Giờ HC+OT</th><th>Hiệu Suất</th><th>Giờ Rework</th><th>% Labor/Sale</th><th>Target</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr onclick="handleChartPointClick('chartDaily', '${r.date.slice(8, 10)}')">
              <td><b>${r.date}</b></td><td>W${r.week}</td><td>${r.qty.toLocaleString()}</td><td>$${r.sales.toFixed(1)}</td>
              <td>${r.stdHrs.toFixed(1)}h</td><td>${r.dHrs.toFixed(1)}h</td><td><b>${r.effPct.toFixed(1)}%</b></td><td>${r.sHrs.toFixed(1)}h</td>
              <td style="color:${r.ltsPct <= r.target ? '#10b981' : '#ef4444'};font-weight:800">${r.ltsPct.toFixed(1)}%</td>
              <td>${r.target.toFixed(1)}%</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 12B/20 ===

// ============================================================================
// === BẮT ĐẦU JS 13/20: SỔ TAY KAIZEN, ĐO LƯỜNG HIỆU QUẢ & XUẤT BÁO CÁO EXCEL ===
// ============================================================================
function saveActionsLocalAndCloud() {
  localStorage.setItem('lts_action_plans', JSON.stringify(actionPlans));
  if (appConfig.urlGas) {
    fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ actionPlans: actionPlans })
    });
  }
}

window.openActionEditorModal = function(actionId, presetIssue = '') {
  const existing = actionId ? actionPlans.find(a => a.id === actionId) : null;
  const nowStr = new Date().toLocaleString('vi-VN');

  document.getElementById('modalTitle').textContent = existing
    ? `✏️ Cập Nhật Tiến Độ & Hiệu Quả Kaizen (${existing.id})`
    : `🚀 Ghi Nhận Hành Động Cải Tiến Mới`;
  document.getElementById('modalSubtitle').textContent = `Tự động tính chi phí tiết kiệm ($) và lưu vết toàn bộ lịch sử cập nhật để xuất báo cáo`;

  const catVal = existing ? (existing.category || 'Cắt giảm Rework / Support') : 'Cắt giảm Rework / Support';
  const issueVal = existing ? existing.issue : presetIssue;
  const actionVal = existing ? existing.action : '';
  const beforeAfterVal = existing ? (existing.beforeAfter || '') : '';
  const savedHrsVal = existing ? (existing.savedHrsMonth || 0) : 0;
  const picVal = existing ? existing.pic : '';
  const dueVal = existing ? existing.deadline : new Date().toISOString().slice(0, 10);
  const statusVal = existing ? existing.status : 'Đang thực hiện';
  const histList = existing && existing.history ? existing.history : Array.of();

  document.getElementById('modalBodyContent').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="form-group">
        <label><b>Nhóm cải tiến (Category):</b></label>
        <select id="edActCat">
          <option value="Jig / Auto / Layout" ${catVal === 'Jig / Auto / Layout' ? 'selected' : ''}>⚙️ Jig / Auto / Layout</option>
          <option value="Cắt giảm Rework / Support" ${catVal === 'Cắt giảm Rework / Support' ? 'selected' : ''}>🛠️ Cắt giảm Rework / Support</option>
          <option value="Cân bằng chuyền / Tăng UPH" ${catVal === 'Cân bằng chuyền / Tăng UPH' ? 'selected' : ''}>⚡ Cân bằng chuyền / Tăng UPH</option>
          <option value="Tối ưu vận hành / Khác" ${catVal === 'Tối ưu vận hành / Khác' ? 'selected' : ''}>📌 Tối ưu vận hành / Khác</option>
        </select>
      </div>
      <div class="form-group">
        <label><b>Vấn đề / Hạng mục gốc:</b></label>
        <input type="text" id="edActIssue" value="${issueVal}" placeholder="VD: Cà keo JX, JK, JX HEV...">
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label><b>Hành động khắc phục cụ thể:</b></label>
        <input type="text" id="edActName" value="${actionVal}" placeholder="VD: Chế tạo đồ gá gạt keo bán tự động, chuẩn hóa thao tác...">
      </div>
      <div class="form-group">
        <label><b>Chỉ số Before → After:</b></label>
        <input type="text" id="edActBA" value="${beforeAfterVal}" placeholder="VD: 5 OPs → 3 OPs (Giảm 2 OPs)">
      </div>
      <div class="form-group">
        <label><b>Giờ công tiết kiệm (Giờ / Tháng):</b></label>
        <input type="number" id="edActSavedHrs" value="${savedHrsVal}" step="1" placeholder="VD: 208 (1 OP × 8h × 26 ngày)">
      </div>
      <div class="form-group">
        <label><b>Người phụ trách (PIC):</b></label>
        <input type="text" id="edActPic" value="${picVal}" placeholder="VD: Nguyễn Văn A (IE)">
      </div>
      <div class="form-group">
        <label><b>Hạn hoàn thành (Due Date):</b></label>
        <input type="date" id="edActDue" value="${dueVal}">
      </div>
      <div class="form-group">
        <label><b>Trạng thái hiện tại:</b></label>
        <select id="edActStatus">
          <option value="Mới tạo" ${statusVal === 'Mới tạo' ? 'selected' : ''}>🆕 Mới tạo</option>
          <option value="Đang thực hiện" ${statusVal === 'Đang thực hiện' ? 'selected' : ''}>⏳ Đang thực hiện</option>
          <option value="Quá hạn" ${statusVal === 'Quá hạn' ? 'selected' : ''}>🚨 Quá hạn</option>
          <option value="Hoàn thành" ${statusVal === 'Hoàn thành' ? 'selected' : ''}>✅ Hoàn thành</option>
        </select>
      </div>
      <div class="form-group">
        <label><b>Ghi chú cập nhật tiến độ lần này:</b></label>
        <input type="text" id="edActLogNote" placeholder="VD: Đã lắp đặt Jig lên chuyền, đạt 100% mục tiêu...">
      </div>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
      <button type="button" class="btn-mini" onclick="closeDrillModal()">Hủy</button>
      <button type="button" class="btn-mini btn-accent" onclick="submitActionUpdate('${existing ? existing.id : ''}')">💾 Lưu & Ghi Vào Lịch Sử</button>
    </div>

    <div style="margin-top:8px;">
      <b style="font-size:12px;">📜 Lịch sử Tracking Tiến Độ (${histList.length} lần ghi nhận):</b>
      <div class="table-scroll" style="max-height:150px;margin-top:6px;">
        <table class="styled-table">
          <thead><tr><th>Thời gian ghi nhận</th><th>PIC</th><th>Due Date</th><th>Trạng thái</th><th>Nội dung cập nhật</th></tr></thead>
          <tbody>
            ${histList.length ? histList.slice().reverse().map(h => `
              <tr><td>${h.time}</td><td><b>${h.pic}</b></td><td>${h.due}</td><td>${h.status}</td><td>${h.note}</td></tr>
            `).join('') : `<tr><td colspan="5">Chưa có lịch sử cập nhật (Khởi tạo lúc ${nowStr}).</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};

window.submitActionUpdate = function(actionId) {
  const category = document.getElementById('edActCat')?.value || 'Cắt giảm Rework / Support';
  const issue = document.getElementById('edActIssue')?.value.trim() || 'Cải tiến chung';
  const action = document.getElementById('edActName')?.value.trim();
  const beforeAfter = document.getElementById('edActBA')?.value.trim() || '—';
  const savedHrsMonth = parseFloat(document.getElementById('edActSavedHrs')?.value) || 0;
  const pic = document.getElementById('edActPic')?.value.trim() || 'Chưa gán';
  const deadline = document.getElementById('edActDue')?.value || '';
  const status = document.getElementById('edActStatus')?.value || 'Đang thực hiện';
  const logNote = document.getElementById('edActLogNote')?.value.trim() || 'Cập nhật thông tin kế hoạch';

  if (!action) return alert('Vui lòng nhập nội dung Hành động khắc phục!');
  const timeStamp = new Date().toLocaleString('vi-VN');

  if (actionId) {
    const target = actionPlans.find(a => a.id === actionId);
    if (target) {
      if (!target.history) target.history = Array.of();
      target.history.push({ time: timeStamp, pic, due: deadline, status, note: logNote });
      Object.assign(target, { category, issue, action, beforeAfter, savedHrsMonth, pic, deadline, status });
    }
  } else {
    const newId = 'KZ-' + String(Date.now()).slice(-4);
    actionPlans.unshift({
      id: newId, category, issue, action, beforeAfter, savedHrsMonth, pic, deadline, status,
      history: [{ time: timeStamp, pic, due: deadline, status, note: `Khởi tạo: ${logNote}` }]
    });
  }

  saveActionsLocalAndCloud();
  closeDrillModal();
  refreshAllUI(true);
};

window.deleteActionItem = function(actionId) {
  if (!confirm('Xóa hành động cải tiến này khỏi Sổ tay Kaizen?')) return;
  actionPlans = actionPlans.filter(a => a.id !== actionId);
  saveActionsLocalAndCloud();
  refreshAllUI(true);
};

window.exportKaizenReportExcel = function() {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const { rate } = getRateAndTargetForDate(`${selMonthStr}-01`);

  const summaryRows = actionPlans.map(a => {
    const hrs = Number(a.savedHrsMonth || 0);
    return {
      'Mã Dự Án': a.id,
      'Nhóm Cải Tiến': a.category || 'Chung',
      'Vấn Đề Gốc': a.issue || '',
      'Hành Động Khắc Phục': a.action,
      'Chỉ Số Before -> After': a.beforeAfter || '',
      'Giờ Tiết Kiệm / Tháng': hrs,
      'Số OPs Giảm (8h/ca)': Number((hrs / 208).toFixed(1)),
      'Chi Phí Tiết Kiệm ($/Tháng)': Number((hrs * rate).toFixed(1)),
      'PIC': a.pic,
      'Due Date': a.deadline,
      'Trạng Thái': a.status
    };
  });

  const logRows = Array.of();
  actionPlans.forEach(a => {
    (a.history || Array.of()).forEach(h => {
      logRows.push({
        'Mã Dự Án': a.id,
        'Hành Động': a.action,
        'Thời Gian Cập Nhật': h.time,
        'PIC': h.pic,
        'Due Date': h.due,
        'Trạng Thái': h.status,
        'Nội Dung Ghi Nhận': h.note
      });
    });
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "Bao_Cao_Kaizen");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), "Nhat_Ky_Tracking");
  XLSX.writeFile(wb, `Bao_Cao_Kaizen_LaborToSale_${selMonthStr}.xlsx`);
};
// === KẾT THÚC JS 13/20 ===

// ============================================================================
// === BẮT ĐẦU JS 14A/20: BỘ LỌC ĐA CHỌN CHECKBOX NGÀY / TUẦN / THÁNG         ===
// ============================================================================
function isItemChecked(state, val) {
  if (state === 'ALL') return true;
  return state.has(val);
}

function renderMultiCheckboxes(daysInMonth, allWeekKeys) {
  const dayBox = document.getElementById('dayCheckList');
  if (dayBox) {
    const allDays = Array.from({ length: daysInMonth }, (_, i) => String(i + 1).padStart(2, '0'));
    dayBox.innerHTML =
      `<div class="multi-actions"><span onclick="toggleAllFilter('DAY', true)">✓ Chọn tất cả</span><span onclick="toggleAllFilter('DAY', false)">✕ Bỏ tất cả</span></div>` +
      allDays.map(d => {
        const checked = isItemChecked(dayFilterState, d) ? 'checked' : '';
        return `<label class="multi-item"><input type="checkbox" value="${d}" ${checked} onchange="onMultiCheckChange('DAY')"> Ngày ${d}</label>`;
      }).join('');

    const btnD = document.getElementById('btnToggleDayDrop');
    if (btnD) {
      if (dayFilterState === 'ALL') btnD.textContent = `☑️ Tất cả ngày ▾`;
      else if (dayFilterState.size === 0) btnD.textContent = `⬜ Bỏ chọn ngày ▾`;
      else btnD.textContent = `☑️ Đã chọn ${dayFilterState.size} ngày ▾`;
    }
  }

  const weekBox = document.getElementById('weekCheckList');
  if (weekBox) {
    weekBox.innerHTML =
      `<div class="multi-actions"><span onclick="toggleAllFilter('WEEK', true)">✓ Chọn tất cả</span><span onclick="toggleAllFilter('WEEK', false)">✕ Bỏ tất cả</span></div>` +
      allWeekKeys.map(w => {
        const checked = isItemChecked(weekFilterState, w) ? 'checked' : '';
        return `<label class="multi-item"><input type="checkbox" value="${w}" ${checked} onchange="onMultiCheckChange('WEEK')"> Tuần ${w}</label>`;
      }).join('');

    const btnW = document.getElementById('btnToggleWeekDrop');
    if (btnW) {
      if (weekFilterState === 'ALL') btnW.textContent = `☑️ Tất cả tuần ▾`;
      else if (weekFilterState.size === 0) btnW.textContent = `⬜ Bỏ chọn tuần ▾`;
      else btnW.textContent = `☑️ Đã chọn ${weekFilterState.size} tuần ▾`;
    }
  }

  const monthBox = document.getElementById('monthCheckList');
  if (monthBox) {
    const allMonths = Array.from({ length: 12 }, (_, i) => i + 1);
    monthBox.innerHTML =
      `<div class="multi-actions"><span onclick="toggleAllFilter('MONTH', true)">✓ Chọn tất cả</span><span onclick="toggleAllFilter('MONTH', false)">✕ Bỏ tất cả</span></div>` +
      allMonths.map(m => {
        const checked = isItemChecked(monthFilterState, m) ? 'checked' : '';
        return `<label class="multi-item"><input type="checkbox" value="${m}" ${checked} onchange="onMultiCheckChange('MONTH')"> Tháng ${m} (${MONTH_NAMES[m - 1]})</label>`;
      }).join('');

    const btnM = document.getElementById('btnToggleMonthDrop');
    if (btnM) {
      if (monthFilterState === 'ALL') btnM.textContent = `☑️ Tất cả tháng (1-12) ▾`;
      else if (monthFilterState.size === 0) btnM.textContent = `⬜ Bỏ chọn tháng ▾`;
      else btnM.textContent = `☑️ Đã chọn ${monthFilterState.size} tháng ▾`;
    }
  }
}

window.onMultiCheckChange = function(type) {
  const mapId = { DAY: '#dayCheckList', WEEK: '#weekCheckList', MONTH: '#monthCheckList' };
  const allBoxes = Array.from(document.querySelectorAll(`${mapId[type]} input[type="checkbox"]`));
  const checkedVals = allBoxes.filter(x => x.checked).map(x => type === 'MONTH' ? Number(x.value) : x.value);

  const newState = (checkedVals.length === allBoxes.length && allBoxes.length > 0) ? 'ALL' : new Set(checkedVals);
  if (type === 'DAY') dayFilterState = newState;
  if (type === 'WEEK') weekFilterState = newState;
  if (type === 'MONTH') monthFilterState = newState;

  refreshAllUI(true);
};

window.toggleAllFilter = function(type, selectAll) {
  const newState = selectAll ? 'ALL' : new Set();
  if (type === 'DAY') dayFilterState = newState;
  if (type === 'WEEK') weekFilterState = newState;
  if (type === 'MONTH') monthFilterState = newState;

  refreshAllUI(true);
};
// === KẾT THÚC JS 14A/20 ===


// ============================================================================
// === BẮT ĐẦU JS 14B-1/20: TRA CỨU CYCLE TIME & TÍNH GIỜ CHUẨN CHÍNH XÁC     ===
// ============================================================================
function findCycleTimeRecord(pn) {
  const key = cleanKey(pn);
  if (!key) return null;

  if (masterDB.cycleTimes[key]) return masterDB.cycleTimes[key];

  const norm = (s) => s.replace(/[-_./\\\s]+/g, '').replace(/^0+/, '');
  const normKey = norm(key);
  if (!normKey) return null;

  const allMasterKeys = Object.keys(masterDB.cycleTimes);
  for (let i = 0; i < allMasterKeys.length; i++) {
    const mk = allMasterKeys[i];
    if (norm(mk) === normKey) return masterDB.cycleTimes[mk];
  }

  const baseKey = key.split(/[-_.]/)[0].replace(/^0+/, '');
  if (baseKey.length >= 4) {
    for (let i = 0; i < allMasterKeys.length; i++) {
      const mk = allMasterKeys[i];
      const baseMk = mk.split(/[-_.]/)[0].replace(/^0+/, '');
      if (baseMk === baseKey) return masterDB.cycleTimes[mk];
    }
  }

  return null;
}

function calcPartStdHours(pn, qty, ctMode) {
  if (!qty || qty <= 0) return 0;
  const rec = findCycleTimeRecord(pn);
  if (!rec) return 0;

  // 1. Chế độ CT (Cycle Time gốc: phút / 100 pcs) -> Giờ = (Qty * CT) / 6000
  if (ctMode === 'CT') {
    return rec.ct > 0 ? (qty * rec.ct) / 6000 : 0;
  }

  // 2. Chế độ NET_CT (Đã tự tính: phút / 1 pc) -> Giờ = (Qty * NET_CT) / 60
  if (rec.netCt > 0) {
    return (qty * rec.netCt) / 60;
  }
  if (rec.ct > 0) {
    const prod = rec.productivity > 0 ? rec.productivity : 1;
    return (qty * rec.ct) / (6000 * prod);
  }
  return 0;
}

function getPartStdDisplayInfo(pn, ctMode) {
  const rec = findCycleTimeRecord(pn);
  if (!rec) return '⚠️ Thiếu CT';
  const stepTxt = rec.steps > 1 ? ` (${rec.steps} CĐ)` : '';
  if (ctMode === 'CT') return `${Number(rec.ct || 0).toFixed(1)}m/100${stepTxt}`;
  return `${Number(rec.netCt || 0).toFixed(3)}m/pc${stepTxt}`;
}
// === KẾT THÚC JS 14B-1/20 ===


// ============================================================================
// === BẮT ĐẦU JS 14B-2/20: HÀM refreshAllUI & CẬP NHẬT 5 THẺ KPI + DAILY     ===
// ============================================================================
function refreshAllUI(forceRender = true) {
  const selProject = document.getElementById('dashProjectFilter')?.value || 'ALL';
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const selYear = parseInt(document.getElementById('dashYear')?.value, 10) || 2026;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';

  const dayAgg = {};
  Object.values(outputHistoryMap).forEach(tx => {
    if (selProject !== 'ALL' && tx.project !== selProject) return;
    if (!dayAgg[tx.prodDate]) dayAgg[tx.prodDate] = { rows: 0, qty: 0, sales: 0, stdHours: 0 };
    dayAgg[tx.prodDate].rows++;
    dayAgg[tx.prodDate].qty += tx.qty;
    dayAgg[tx.prodDate].sales += tx.sales;
    dayAgg[tx.prodDate].stdHours += calcPartStdHours(tx.partNumber, tx.qty, ctMode);
  });

  const serializeState = (st) => st === 'ALL' ? 'ALL' : Array.from(st).join(',');
  const currentSignature = JSON.stringify({
    selProject, selMonthStr, selYear, ctMode,
    dSel: serializeState(dayFilterState),
    wSel: serializeState(weekFilterState),
    mSel: serializeState(monthFilterState),
    outCount: Object.keys(outputHistoryMap).length,
    ctCount: Object.keys(masterDB.cycleTimes).length,
    priceCount: Object.keys(masterDB.prices).length,
    dirSum: Object.values(directHoursMap).reduce((a, b) => a + b, 0),
    supSum: Object.values(supportHoursMap).reduce((a, b) => a + b, 0),
    rtLen: rateTargetList.length,
    actLen: actionPlans.length
  });

  if (!forceRender && currentSignature === lastRenderSignature) return;
  lastRenderSignature = currentSignature;

  const allDates = Array.from(new Set([
    ...Object.keys(dayAgg), ...Object.keys(directHoursMap), ...Object.keys(supportHoursMap)
  ])).filter(d => d && d.startsWith(String(selYear))).sort();

  const tbodyOut = document.getElementById('tbodyOutputPreview');
  if (tbodyOut) {
    tbodyOut.innerHTML = Object.keys(dayAgg).sort().reverse().map(d => `
      <tr>
        <td><b>${d}</b></td>
        <td>${dayAgg[d].rows}</td>
        <td>${dayAgg[d].qty.toLocaleString()}</td>
        <td>${dayAgg[d].sales.toFixed(1)}</td>
      </tr>
    `).join('');
  }

  const enrichedMap = {};
  const enriched = allDates.map(d => {
    const { rate, target } = getRateAndTargetForDate(d);
    const qty = dayAgg[d] ? dayAgg[d].qty : 0;
    const sales = dayAgg[d] ? dayAgg[d].sales : 0;
    const stdHrs = dayAgg[d] ? dayAgg[d].stdHours : 0;

    // 1. Giờ Direct (Hành chính + OT): Giữ nguyên không trừ Rework
    const dHrs = directHoursMap[d] || 0;
    // 2. Giờ Rework/Support: Bóc tách riêng để theo dõi phần thất thoát không tạo ra Output
    const sHrs = supportHoursMap[d] || 0;

    const stdCost = stdHrs * rate;
    const dCost = dHrs * rate;
    const sCost = sHrs * rate;
    const totalCost = dCost;

    const ltsPct = sales > 0 ? Number(((totalCost / sales) * 100).toFixed(1)) : 0;
    const stdLtsPct = sales > 0 ? Number(((stdCost / sales) * 100).toFixed(1)) : 0;
    const supPct = sales > 0 ? Number(((sCost / sales) * 100).toFixed(1)) : 0;
    const dirPct = sales > 0 ? Number(((dCost / sales) * 100).toFixed(1)) : 0;
    const effPct = dHrs > 0 ? Number(((stdHrs / dHrs) * 100).toFixed(1)) : 0;

    const rowObj = {
      date: d, month: d.slice(0, 7), week: getWeekNumber(d),
      qty, sales, stdHrs,
      dHrs,
      totalPunchHrs: dHrs,
      sHrs, rate,
      target: Number(target.toFixed(1)),
      stdCost, dCost, sCost, totalCost,
      ltsPct, stdLtsPct, supPct, dirPct, effPct
    };
    enrichedMap[d] = rowObj;
    return rowObj;
  });

  updateKpisAndDailyChart(enriched, enrichedMap, selMonthStr, selYear, ctMode);
}

function updateKpisAndDailyChart(enriched, enrichedMap, selMonthStr, selYear, ctMode) {
  const [dYear, dMonth] = selMonthStr.split('-').map(Number);
  const daysInMonth = new Date(dYear, dMonth, 0).getDate();
  const dailyLabels = Array.of();
  const dailyLtsData = Array.of();
  const dailySupData = Array.of();
  const dailyTargetData = Array.of();
  const dailyValidRows = Array.of();

  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, '0');
    if (!isItemChecked(dayFilterState, dayStr)) continue;

    const iso = `${selMonthStr}-${dayStr}`;
    const { target } = getRateAndTargetForDate(iso);
    const rec = enrichedMap[iso];

    dailyLabels.push(dayStr);
    dailyTargetData.push(Number(target.toFixed(1)));

    if (rec && rec.sales > 0) {
      dailyLtsData.push(rec.ltsPct);
      dailySupData.push(rec.supPct);
      dailyValidRows.push(rec);
    } else {
      dailyLtsData.push(null);
      dailySupData.push(null);
    }
  }

  const sumSalesKpi = dailyValidRows.reduce((a, b) => a + b.sales, 0);
  const sumQtyKpi = dailyValidRows.reduce((a, b) => a + b.qty, 0);
  const sumStdHrsKpi = dailyValidRows.reduce((a, b) => a + b.stdHrs, 0);
  const sumDirectCostKpi = dailyValidRows.reduce((a, b) => a + b.dCost, 0);
  const sumSupportCostKpi = dailyValidRows.reduce((a, b) => a + b.sCost, 0);
  const sumDirectHrsKpi = dailyValidRows.reduce((a, b) => a + b.dHrs, 0);
  const sumSupportHrsKpi = dailyValidRows.reduce((a, b) => a + b.sHrs, 0);

  const totalCostKpi = sumDirectCostKpi;
  const weightedLts = sumSalesKpi > 0 ? Number(((totalCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedSup = sumSalesKpi > 0 ? Number(((sumSupportCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedDir = sumSalesKpi > 0 ? Number(((sumDirectCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedEff = sumDirectHrsKpi > 0 ? Number(((sumStdHrsKpi / sumDirectHrsKpi) * 100).toFixed(1)) : 0;
  const monthTarget = Number(getRateAndTargetForDate(`${selMonthStr}-01`).target.toFixed(1));

  const diffVal = Number((weightedLts - monthTarget).toFixed(1));
  const diffHrs = Number((sumStdHrsKpi - sumDirectHrsKpi).toFixed(1));
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  setTxt('kpiTargetBadge', `Target TB: ${monthTarget.toFixed(1)}%`);
  setTxt('ringLtsTxt', `Tổng: $${totalCostKpi.toFixed(0)}`);
  const ltsEl = document.getElementById('kpiLtsPct');
  if (ltsEl) ltsEl.textContent = `${weightedLts.toFixed(1)}%`;
  setTxt('kpiLtsDiff', `Lệch: ${diffVal > 0 ? '+' + diffVal.toFixed(1) : diffVal.toFixed(1)}%`);

  setTxt('kpiStdHoursBadge', `Chuẩn (${ctMode}): ${sumStdHrsKpi.toFixed(1)}h`);
  setTxt('ringEffTxt', `${weightedEff.toFixed(1)}%`);
  const effEl = document.getElementById('kpiEffPct');
  if (effEl) effEl.textContent = `${weightedEff.toFixed(1)}%`;
  setTxt('kpiEffVariance', `Chênh: ${diffHrs > 0 ? '+' + diffHrs.toFixed(1) : diffHrs.toFixed(1)}h`);

  setTxt('kpiPeriodBadge', selMonthStr);
  setTxt('kpiTotalSales', `$${sumSalesKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kpiTotalQty', `${sumQtyKpi.toLocaleString()} pcs`);

  setTxt('kpiDirectPctBadge', `${weightedDir.toFixed(1)}% Sales`);
  setTxt('ringDirectTxt', `${weightedDir.toFixed(1)}%`);
  setTxt('kpiDirectCost', `$${sumDirectCostKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kpiDirectHours', `HC + OT: ${sumDirectHrsKpi.toFixed(1)}h`);

  setTxt('kpiSupportPctBadge', `${weightedSup.toFixed(1)}% Sales`);
  setTxt('ringSupportTxt', `${weightedSup.toFixed(1)}%`);
  setTxt('kpiSupportCost', `$${sumSupportCostKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kpiSupportHours', `Rework (Bóc tách): ${sumSupportHrsKpi.toFixed(1)}h`);

  setTxt('lblTargetTop', `Target: ${monthTarget.toFixed(1)}%`);
  setTxt('lblCtModeTitle', ctMode);
  drawLine('chartDaily', dailyLabels.concat(['YTD']), dailyLtsData.concat([weightedLts]), dailyTargetData.concat([monthTarget]), dailySupData.concat([weightedSup]));

  if (typeof renderMissingPriceAlerts === 'function') renderMissingPriceAlerts();
  renderWeeklyAndMonthlyCharts(enriched, daysInMonth, monthTarget, '', selYear);
}
// === KẾT THÚC JS 14B-2/20 ===




// ============================================================================
// === BẮT ĐẦU JS 14C/20: HỆ SỐ PEARSON & POPUP GIẢI THÍCH CÔNG THỨC CHI TIẾT ===
// ============================================================================
function computePearsonCorr(xs, ys) {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : Number((num / den).toFixed(2));
}

window.openFormulaExplainModal = function() {
  const s = latestInsightSnapshot;
  if (!s || !s.selMonthStr) return;

  const ctFormulaStr = s.ctMode === 'CT'
    ? `<code>Σ (Output × CT [phút/100pcs]) / 6000</code>`
    : `<code>Σ (Output × NET_CT [phút/1pc]) / 60</code>`;

  document.getElementById('modalTitle').textContent = `📐 Giải Thích Công Thức & Số Liệu Phân Tích (${s.selMonthStr})`;
  document.getElementById('modalSubtitle').textContent = `Chuẩn Cycle Time đang áp dụng: ${s.ctMode} • Giá NC: $${s.rate.toFixed(1)}/giờ • Target: ${s.target.toFixed(1)}%`;

  document.getElementById('modalBodyContent').innerHTML = `
    <div class="modal-kpi-strip">
      <div class="m-stat"><small>1. Định mức CT (${s.ctMode})</small><b style="color:#06b6d4">${s.stdRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>2. Tổng CP NC (HC+OT)</small><b style="color:#38bdf8">${s.dirRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>3. Rework (Bóc tách)</small><b style="color:#ec4899">${s.supRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>4. Tỷ lệ Labor/Sale</small><b style="color:${s.actRatio <= s.target ? '#10b981' : '#ef4444'}">${s.actRatio.toFixed(1)}%</b></div>
    </div>

    <div class="table-scroll" style="max-height:360px;">
      <table class="styled-table">
        <thead>
          <tr><th>Chỉ số phân tích</th><th>Công thức tính chuẩn</th><th>Con số thực tế kỳ này</th><th>Ý nghĩa quản trị</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><b>Giờ Chuẩn (${s.ctMode})</b></td>
            <td>${ctFormulaStr}</td>
            <td><b>${s.sumStdHrs.toFixed(1)}h</b></td>
            <td>Tổng giờ lý thuyết cần thiết để làm ra ${s.sumQty.toLocaleString()} pcs.</td>
          </tr>
          <tr>
            <td><b>Định mức Labor/Sale (Std %)</b></td>
            <td><code>(Giờ Chuẩn × Giá NC) / Sales</code></td>
            <td><b>$${s.sumStdCost.toFixed(1)} / $${s.sumSales.toFixed(1)} = ${s.stdRatio.toFixed(1)}%</b></td>
            <td>Nếu <b>Std % &gt; Target (${s.target.toFixed(1)}%)</b> → Do <b>giá bán thấp / CT dài</b> ngay từ định mức.</td>
          </tr>
          <tr>
            <td><b>Hiệu suất nhân công (Eff %)</b></td>
            <td><code>(Giờ Chuẩn / Giờ HC+OT) × 100%</code></td>
            <td><b>${s.sumStdHrs.toFixed(1)}h / ${s.sumDirHrs.toFixed(1)}h = ${s.effPct.toFixed(1)}%</b></td>
            <td>Phản ánh hiệu quả sử dụng tổng quỹ giờ Hành chính + OT thực tế.</td>
          </tr>
          <tr>
            <td><b>Thất thoát Rework (Bóc tách)</b></td>
            <td><code>(Giờ Rework × Giá NC) / Sales</code></td>
            <td><b>${s.sumSupHrs.toFixed(1)}h ($${(s.sumSupHrs * s.rate).toFixed(1)}) = ${s.supRatio.toFixed(1)}%</b></td>
            <td>Phần giờ & chi phí nằm trong quỹ HC+OT bị tiêu tốn cho việc không ra Output.</td>
          </tr>
          <tr>
            <td><b>Dự báo cuối tháng</b></td>
            <td><code>Tổng CP (HC+OT) lũy kế / Sales dự kiến</code></td>
            <td><b>${s.forecastPct.toFixed(1)}%</b> (Còn ${s.remWorkDays} ngày làm việc)</td>
            <td>Ước tính điểm chốt sổ cuối tháng nếu giữ nguyên nhịp độ hiện tại.</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 14C/20 ===

// ============================================================================
// === BẮT ĐẦU JS 14D/20: CHẨN ĐOÁN GỐC RỄ, DỰ BÁO & WEEKLY / MONTHLY         ===
// ============================================================================
function renderDeepInsights(enriched, selMonthStr) {
  const box = document.getElementById('deepInsightsBox');
  if (!box) return;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';

  const monthRows = enriched.filter(x => x.month === selMonthStr && isItemChecked(dayFilterState, x.date.slice(8, 10)) && x.sales > 0);
  if (monthRows.length === 0) {
    box.innerHTML = `<div class="insight-item" style="grid-column:1/-1;">ℹ️ Chưa có dữ liệu sản xuất trong kỳ lọc <b>${selMonthStr}</b> để phân tích.</div>`;
    return;
  }

  const sumSales = monthRows.reduce((a, b) => a + b.sales, 0);
  const sumQty = monthRows.reduce((a, b) => a + b.qty, 0);
  const sumStdHrs = monthRows.reduce((a, b) => a + b.stdHrs, 0);
  const sumDirHrs = monthRows.reduce((a, b) => a + b.dHrs, 0);
  const sumSupHrs = monthRows.reduce((a, b) => a + b.sHrs, 0);
  const sumStdCost = monthRows.reduce((a, b) => a + b.stdCost, 0);
  const sumDirCost = monthRows.reduce((a, b) => a + b.dCost, 0);
  const sumSupCost = monthRows.reduce((a, b) => a + b.sCost, 0);
  const sumActCost = sumDirCost; // Tổng CP nhân công = Hành chính + OT

  const rate = monthRows[0].rate || 3.5;
  const target = monthRows[0].target || 7.5;
  const stdRatio = sumSales > 0 ? (sumStdCost / sumSales) * 100 : 0;
  const dirRatio = sumSales > 0 ? (sumDirCost / sumSales) * 100 : 0;
  const supRatio = sumSales > 0 ? (sumSupCost / sumSales) * 100 : 0;
  const actRatio = sumSales > 0 ? (sumActCost / sumSales) * 100 : 0;
  const effPct = sumDirHrs > 0 ? (sumStdHrs / sumDirHrs) * 100 : 0;

  const workedDays = monthRows.length;
  const estTotalWorkDays = 26;
  const remWorkDays = Math.max(0, estTotalWorkDays - workedDays);
  const avgDailySales = sumSales / workedDays;
  const avgDailyCost = sumActCost / workedDays;
  const forecastSales = sumSales + avgDailySales * remWorkDays;
  const forecastCost = sumActCost + avgDailyCost * remWorkDays;
  const forecastPct = forecastSales > 0 ? (forecastCost / forecastSales) * 100 : actRatio;

  latestInsightSnapshot = {
    selMonthStr, ctMode, rate, target, sumSales, sumQty, sumStdHrs, sumDirHrs, sumSupHrs,
    sumStdCost, stdRatio, dirRatio, supRatio, actRatio, effPct, forecastPct, remWorkDays
  };

  let rootHtml = '';
  if (sumStdHrs <= 0) {
    rootHtml = `⚠️ Chưa khớp được dữ liệu <b>${ctMode}</b> cho mã hàng tháng này. Hãy nạp tab <b>Cycle time</b> trong Master Data để tách nguyên nhân Giá bán vs Cost.`;
  } else if (actRatio <= target) {
    rootHtml = `✅ <b>ĐANG ĐẠT TARGET (${actRatio.toFixed(1)}% ≤ ${target.toFixed(1)}%):</b> Định mức ${ctMode} chiếm <b>${stdRatio.toFixed(1)}%</b>, dư biên độ an toàn <b>${(target - actRatio).toFixed(1)}%</b> (Trong đó Rework thất thoát chiếm <b>${supRatio.toFixed(1)}%</b>).`;
  } else {
    const byLowPrice = Math.max(0, stdRatio - target);
    const byHighCost = Math.max(0, actRatio - Math.max(stdRatio, target));
    if (byLowPrice >= byHighCost) {
      rootHtml = `⚠️ <b>Không đạt chủ yếu do GIÁ BÁN THẤP / CT DÀI:</b> Riêng định mức ${ctMode} đã chiếm <b>${stdRatio.toFixed(1)}%</b> (vượt Target <b>+${byLowPrice.toFixed(1)}%</b>).`;
    } else {
      rootHtml = `⚠️ <b>Không đạt chủ yếu do COST NHÂN CÔNG TĂNG (+${byHighCost.toFixed(1)}%):</b> Định mức ${ctMode} chỉ <b>${stdRatio.toFixed(1)}%</b>, đội chi phí do Hiệu suất đạt ${effPct.toFixed(1)}% (trong đó giờ Rework không ra Output chiếm <b>${supRatio.toFixed(1)}%</b>).`;
    }
  }

  const probStatus = forecastPct <= target - 0.3
    ? `<span style="color:#10b981;font-weight:800;">KHẢ NĂNG ĐẠT CAO (90%)</span>`
    : (forecastPct <= target + 0.4
      ? `<span style="color:#f59e0b;font-weight:800;">SÁT NGƯỠNG TARGET (55%)</span>`
      : `<span style="color:#ef4444;font-weight:800;">NGUY CƠ VƯỢT TARGET (20%)</span>`);

  const forecastHtml = `
    <div>Trạng thái: ${probStatus}</div>
    <div>Dự báo chốt tháng: <b>${forecastPct.toFixed(1)}%</b> (Target ${target.toFixed(1)}%) • Đã chạy <b>${workedDays}</b> ngày, còn ~<b>${remWorkDays}</b> ngày công.</div>
  `;

  const targetMaxCost = (target / 100) * sumSales;
  const excessCost = sumActCost - targetMaxCost;
  let actionHtml = '';
  if (excessCost <= 0) {
    const bufferHours = Math.abs(excessCost) / rate;
    actionHtml = `🎯 <b>Duy trì nhịp hiện tại:</b> Bạn đang tiết kiệm được <b>$${Math.abs(excessCost).toFixed(1)}</b> (~<b>${bufferHours.toFixed(1)}h</b> công) so với trần Target.`;
  } else {
    const needCutHours = excessCost / rate;
    const needExtraSales = (sumActCost / (target / 100)) - sumSales;
    const cutPerRemDay = remWorkDays > 0 ? (needCutHours / remWorkDays) : needCutHours;
    actionHtml = `💡 Để về đúng <b>${target.toFixed(1)}%</b>, cần cắt giảm <b>${needCutHours.toFixed(1)}h</b> (~<b>${cutPerRemDay.toFixed(1)}h/ngày</b> còn lại, tương đương giảm <b>${Math.ceil(cutPerRemDay / 8)} OP</b> Rework/OT) hoặc tăng thêm <b>$${needExtraSales.toFixed(0)}</b> doanh thu.`;
  }

  box.innerHTML = `
    <div class="insight-item" style="border-top: 3px solid #38bdf8;">
      <div class="insight-head">
        <span>🔬 1. Chẩn Đoán Gốc Rễ (${ctMode})</span>
        <button type="button" class="btn-formula-link" onclick="openFormulaExplainModal()">📐 Cách tính</button>
      </div>
      <div>${rootHtml}</div>
    </div>

    <div class="insight-item" style="border-top: 3px solid #a855f7;">
      <div class="insight-head">
        <span>🔮 2. Dự Báo Khả Năng Đạt Target</span>
        <button type="button" class="btn-formula-link" onclick="openFormulaExplainModal()">📊 Chi tiết</button>
      </div>
      ${forecastHtml}
    </div>

    <div class="insight-item" style="border-top: 3px solid #10b981;">
      <div class="insight-head">
        <span>🚀 3. Giải Pháp Hành Động Đạt Mục Tiêu</span>
        <button type="button" class="btn-formula-link" onclick="jumpToAnalysisTab()">↗ Bảng phân tích</button>
      </div>
      <div>${actionHtml}</div>
    </div>
  `;
}

function renderWeeklyAndMonthlyCharts(enriched, daysInMonth, monthTarget, selSupDate, selYear) {
  latestEnrichedCache = enriched;
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);

  const weekMap = {};
  enriched.filter(x => x.sales > 0).forEach(x => {
    const wKey = 'W' + String(x.week).padStart(2, '0');
    if (!weekMap[wKey]) weekMap[wKey] = { sales: 0, cost: 0, target: x.target };
    weekMap[wKey].sales += x.sales;
    weekMap[wKey].cost += x.dCost; // Tổng CP nhân công = Hành chính + OT
    weekMap[wKey].target = x.target;
  });

  const allWeekKeys = Object.keys(weekMap).sort();
  renderMultiCheckboxes(daysInMonth, allWeekKeys);

  const displayWeekKeys = allWeekKeys.filter(w => isItemChecked(weekFilterState, w));
  const weekVals = displayWeekKeys.map(k => Number(((weekMap[k].cost / weekMap[k].sales) * 100).toFixed(1)));
  const weekTargets = displayWeekKeys.map(k => Number(weekMap[k].target.toFixed(1)));
  const avgWeek = weekVals.length ? Number((weekVals.reduce((a, b) => a + b, 0) / weekVals.length).toFixed(1)) : 0;

  drawLine('chartWeekly', displayWeekKeys.concat(['YTD']), weekVals.concat([avgWeek]), weekTargets.concat([monthTarget]));

  const activeYearStr = String(selYear || selMonthStr.slice(0, 4));
  const allTwelveMonths = Array.from({ length: 12 }, (_, i) => i + 1);
  const activeMonthNums = allTwelveMonths.filter(m => isItemChecked(monthFilterState, m));

  const monthLabels = Array.of();
  const monthLtsArr = Array.of();
  const monthSupArr = Array.of();
  const monthTargetArr = Array.of();

  activeMonthNums.forEach(m => {
    const mPrefix = `${activeYearStr}-${String(m).padStart(2, '0')}`;
    const rowsM = enriched.filter(x => x.date && x.date.startsWith(mPrefix) && x.sales > 0);
    const sumSales = rowsM.reduce((a, b) => a + b.sales, 0);
    const sumTotalCost = rowsM.reduce((a, b) => a + b.dCost, 0); // Tổng CP nhân công = HC + OT
    const sumSupCost = rowsM.reduce((a, b) => a + b.sCost, 0);

    monthLabels.push('T' + m);
    monthLtsArr.push(sumSales > 0 ? Number(((sumTotalCost / sumSales) * 100).toFixed(1)) : null);
    monthSupArr.push(sumSales > 0 ? Number(((sumSupCost / sumSales) * 100).toFixed(1)) : null);

    const foundRt = rateTargetList.find(x => Number(x.year) === Number(activeYearStr) && x.month === MONTH_NAMES[m - 1]);
    monthTargetArr.push(foundRt ? Number(Number(foundRt.target).toFixed(1)) : 7.5);
  });

  const validMLts = monthLtsArr.filter(v => v !== null && v > 0);
  const validMSup = monthSupArr.filter(v => v !== null && v > 0);
  const ytdMonthLts = validMLts.length ? Number((validMLts.reduce((a, b) => a + b, 0) / validMLts.length).toFixed(1)) : 0;
  const ytdMonthSup = validMSup.length ? Number((validMSup.reduce((a, b) => a + b, 0) / validMSup.length).toFixed(1)) : 0;

  drawLine('chartMonthly', monthLabels.concat(['YTD']), monthLtsArr.concat([ytdMonthLts]), monthTargetArr.concat([monthTarget]), monthSupArr.concat([ytdMonthSup]));

  drawCorrelationChart(enriched, selMonthStr);
  drawEfficiencyChart(enriched, selMonthStr);
  renderDeepInsights(enriched, selMonthStr);
  renderTablesAndAnalysis(enriched, selSupDate, Number(activeYearStr));
}
// === KẾT THÚC JS 14D/20 ===


// ============================================================================
// === BẮT ĐẦU JS 15A/20: BIỂU ĐỒ TƯƠNG QUAN DOANH THU & CHI PHÍ (HC + OT)     ===
// ============================================================================
function drawCorrelationChart(enriched, selMonthStr) {
  if (typeof Chart === 'undefined') return;
  const canvasEl = document.getElementById('chartCorrelation');
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  if (charts['chartCorrelation']) charts['chartCorrelation'].destroy();

  const isDark = document.body.classList.contains('dark-mode');
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)';
  const linePurple = isDark ? '#a855f7' : '#6366f1';

  const activeDays = enriched.filter(x => x.month === selMonthStr && isItemChecked(dayFilterState, x.date.slice(8, 10)) && (x.sales > 0 || x.dCost > 0));
  const labels = activeDays.map(x => x.date.slice(5));
  const salesArr = activeDays.map(x => Number(x.sales.toFixed(1)));
  const costArr = activeDays.map(x => Number(x.dCost.toFixed(1))); // CP HC + OT không đổi

  const rVal = computePearsonCorr(salesArr, costArr);
  const corrBadge = document.getElementById('lblCorrelationStat');
  if (corrBadge) corrBadge.textContent = `r = ${rVal} (${rVal >= 0.7 ? 'Tương quan chặt' : 'Biến động lệch pha'})`;

  charts['chartCorrelation'] = new Chart(ctx, {
    data: {
      labels,
      datasets: [
        {
          type: 'bar',
          label: 'Doanh thu ($)',
          data: salesArr,
          valueUnit: '$k',
          labelOffsetY: -4,
          valueColorDark: '#7dd3fc',
          valueColorLight: '#0f766e',
          backgroundColor: isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(13, 148, 136, 0.28)',
          borderColor: isDark ? '#38bdf8' : '#0d9488',
          borderWidth: 1,
          borderRadius: 5,
          yAxisID: 'ySales'
        },
        {
          type: 'line',
          label: 'Chi phí NC HC+OT ($)',
          data: costArr,
          valueUnit: '$',
          labelOffsetY: -8,
          valueColorDark: '#d8b4fe',
          valueColorLight: '#4338ca',
          borderColor: linePurple,
          backgroundColor: linePurple,
          glowColor: 'rgba(168, 85, 247, 0.85)',
          borderWidth: 2.3,
          tension: 0.38,
          pointRadius: 3.5,
          pointBackgroundColor: linePurple,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.2,
          yAxisID: 'yCost'
        }
      ]
    },
    plugins: Array.of(neonGlowPlugin, inlineValueLabelsPlugin),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22, right: 12, left: 6 } },
      onClick: (evt, els) => { if (els.length) handleChartPointClick('chartDaily', labels[els[0].index]?.slice(3, 5)); },
      plugins: { legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 12, font: { size: 10.5 } } } },
      scales: {
        x: { ticks: { color: tickColor, font: { size: 10 } }, grid: { color: 'transparent' } },
        ySales: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: tickColor, font: { size: 10 }, callback: v => '$' + v }, grid: { color: gridColor } },
        yCost: { type: 'linear', position: 'right', beginAtZero: true, ticks: { color: linePurple, font: { size: 10 }, callback: v => '$' + v }, grid: { drawOnChartArea: false } }
      }
    }
  });
}
// === KẾT THÚC JS 15A/20 ===


// ============================================================================
// === BẮT ĐẦU JS 15B/20: BIỂU ĐỒ GIỜ CHUẨN VS THỰC TẾ & HIỆU SUẤT (%)        ===
// ============================================================================
function drawEfficiencyChart(enriched, selMonthStr) {
  if (typeof Chart === 'undefined') return;
  const canvasEl = document.getElementById('chartEfficiency');
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  if (charts['chartEfficiency']) charts['chartEfficiency'].destroy();

  const isDark = document.body.classList.contains('dark-mode');
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)';

  const activeDays = enriched.filter(x => x.month === selMonthStr && isItemChecked(dayFilterState, x.date.slice(8, 10)) && (x.stdHrs > 0 || x.dHrs > 0));
  const labels = activeDays.map(x => x.date.slice(5));
  const stdArr = activeDays.map(x => Number(x.stdHrs.toFixed(1)));
  const actArr = activeDays.map(x => Number(x.dHrs.toFixed(1)));
  const effArr = activeDays.map(x => x.effPct);

  const sumStd = stdArr.reduce((a, b) => a + b, 0);
  const sumAct = actArr.reduce((a, b) => a + b, 0);
  const avgEff = sumAct > 0 ? ((sumStd / sumAct) * 100).toFixed(1) : '0.0';
  const badge = document.getElementById('lblAvgEffBadge');
  if (badge) badge.textContent = `Hiệu suất TB: ${avgEff}%`;

  charts['chartEfficiency'] = new Chart(ctx, {
    data: {
      labels,
      datasets: [
        {
          type: 'bar',
          label: 'Giờ Chuẩn (h)',
          data: stdArr,
          valueUnit: 'h',
          labelOffsetY: -4,
          valueColorDark: '#67e8f9',
          valueColorLight: '#0e7490',
          backgroundColor: 'rgba(6, 182, 212, 0.45)',
          borderColor: '#06b6d4',
          borderWidth: 1,
          borderRadius: 4,
          yAxisID: 'yHrs'
        },
        {
          type: 'bar',
          label: 'Giờ Thực Tế Direct (h)',
          data: actArr,
          valueUnit: 'h',
          labelOffsetY: -4,
          valueColorDark: '#d8b4fe',
          valueColorLight: '#6b21a8',
          backgroundColor: 'rgba(168, 85, 247, 0.35)',
          borderColor: '#a855f7',
          borderWidth: 1,
          borderRadius: 4,
          yAxisID: 'yHrs'
        },
        {
          type: 'line',
          label: 'Hiệu suất (%)',
          data: effArr,
          valueUnit: '%',
          labelOffsetY: -8,
          valueColorDark: '#6ee7b7',
          valueColorLight: '#047857',
          borderColor: '#10b981',
          backgroundColor: '#10b981',
          borderWidth: 2.2,
          tension: 0.35,
          pointRadius: 3.5,
          yAxisID: 'yEff'
        }
      ]
    },
    plugins: Array.of(inlineValueLabelsPlugin),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22, right: 12, left: 6 } },
      onClick: (evt, els) => { if (els.length) handleChartPointClick('chartDaily', labels[els[0].index]?.slice(3, 5)); },
      plugins: { legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 12, font: { size: 10.5 } } } },
      scales: {
        x: { ticks: { color: tickColor, font: { size: 10 } }, grid: { color: 'transparent' } },
        yHrs: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: tickColor, font: { size: 10 }, callback: v => v + 'h' }, grid: { color: gridColor } },
        yEff: { type: 'linear', position: 'right', beginAtZero: true, suggestedMax: 120, ticks: { color: '#10b981', font: { size: 10 }, callback: v => v + '%' }, grid: { drawOnChartArea: false } }
      }
    }
  });
}
// === KẾT THÚC JS 15B/20 ===

// ============================================================================
// === BẮT ĐẦU JS 16A/20: BIỂU ĐỒ PARETO GIỜ HỖ TRỢ / REWORK                  ===
// ============================================================================
var latestAnalysisContext = {};

function drawSupportParetoChart(groupedEntries, activeDaysCount) {
  if (typeof Chart === 'undefined') return;
  const canvasEl = document.getElementById('chartSupportPareto');
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  if (charts['chartSupportPareto']) charts['chartSupportPareto'].destroy();

  const isDark = document.body.classList.contains('dark-mode');
  const tickColor = isDark ? '#cbd5e1' : '#475569';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';

  const topItems = groupedEntries.slice(0, 7);
  const labels = topItems.map(([note]) => note.length > 18 ? note.slice(0, 18) + '…' : note);
  const hoursArr = topItems.map(([, obj]) => Number(obj.hours.toFixed(1)));
  const freqDaysArr = topItems.map(([, obj]) => obj.daysSet.size);

  charts['chartSupportPareto'] = new Chart(ctx, {
    data: {
      labels,
      datasets: [
        {
          type: 'bar',
          label: 'Tổng giờ (h)',
          data: hoursArr,
          valueUnit: 'h',
          labelOffsetY: -4,
          valueColorDark: '#f9a8d4',
          valueColorLight: '#be185d',
          backgroundColor: 'rgba(236, 72, 153, 0.55)',
          borderColor: '#ec4899',
          borderWidth: 1,
          borderRadius: 5,
          yAxisID: 'yHrs'
        },
        {
          type: 'line',
          label: `Số ngày lặp (/${activeDaysCount}d)`,
          data: freqDaysArr,
          valueUnit: '',
          labelOffsetY: -8,
          valueColorDark: '#7dd3fc',
          valueColorLight: '#0369a1',
          borderColor: '#38bdf8',
          backgroundColor: '#38bdf8',
          borderWidth: 2.2,
          tension: 0.35,
          pointRadius: 4,
          yAxisID: 'yDays'
        }
      ]
    },
    plugins: Array.of(inlineValueLabelsPlugin),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22, right: 8, left: 4 } },
      plugins: {
        legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 11, font: { size: 10 } } }
      },
      scales: {
        x: { ticks: { color: tickColor, font: { size: 9.5 } }, grid: { color: 'transparent' } },
        yHrs: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: tickColor, font: { size: 9.5 }, callback: v => v + 'h' }, grid: { color: gridColor } },
        yDays: { type: 'linear', position: 'right', beginAtZero: true, suggestedMax: Math.max(5, activeDaysCount), ticks: { color: '#38bdf8', font: { size: 9.5 }, stepSize: 1, callback: v => v + 'd' }, grid: { drawOnChartArea: false } }
      }
    }
  });
}
// === KẾT THÚC JS 16A/20 ===

// ============================================================================
// === BẮT ĐẦU JS 16B/20: HÀM RENDER BẢNG PHÂN TÍCH & BÓC TÁCH REWORK         ===
// ============================================================================
function renderTablesAndAnalysis(enriched, selSupDate, selYear) {
  if (typeof syncDonutRings === 'function') syncDonutRings();

  const dFrom = document.getElementById('anaDateFrom')?.value || '';
  const dTo = document.getElementById('anaDateTo')?.value || '';
  const anaProj = document.getElementById('anaProjectFilter')?.value || 'ALL';
  const anaStat = document.getElementById('anaStatusFilter')?.value || 'ALL';
  const kw = (document.getElementById('anaSearchInput')?.value || '').trim().toLowerCase();
  const shiftHrs = parseFloat(document.getElementById('anaShiftHours')?.value) || 8;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';

  const anaProjSel = document.getElementById('anaProjectFilter');
  const dashProjSel = document.getElementById('dashProjectFilter');
  if (anaProjSel && dashProjSel && anaProjSel.options.length !== dashProjSel.options.length) {
    anaProjSel.innerHTML = dashProjSel.innerHTML;
    anaProjSel.value = anaProj;
  }

  let baseRows = enriched;
  if (anaProj !== 'ALL') {
    const projAgg = {};
    Object.values(outputHistoryMap).forEach(tx => {
      if (!tx.prodDate || !tx.prodDate.startsWith(String(selYear))) return;
      if (tx.project !== anaProj) return;
      if (!projAgg[tx.prodDate]) projAgg[tx.prodDate] = { qty: 0, sales: 0, stdHrs: 0 };
      projAgg[tx.prodDate].qty += tx.qty;
      projAgg[tx.prodDate].sales += tx.sales;
      projAgg[tx.prodDate].stdHrs += calcPartStdHours(tx.partNumber, tx.qty, ctMode);
    });

    baseRows = Object.keys(projAgg).sort().map(d => {
      const { rate, target } = getRateAndTargetForDate(d);
      const q = projAgg[d].qty;
      const s = projAgg[d].sales;
      const stH = projAgg[d].stdHrs;
      const dH = directHoursMap[d] || 0;
      const sH = supportHoursMap[d] || 0;
      const stC = stH * rate;
      const dC = dH * rate;
      const sC = sH * rate;
      return {
        date: d, month: d.slice(0, 7), week: getWeekNumber(d),
        qty: q, sales: s, stdHrs: stH, dHrs: dH, sHrs: sH, rate,
        target: Number(target.toFixed(1)),
        stdCost: stC, dCost: dC, sCost: sC,
        ltsPct: s > 0 ? Number(((dC / s) * 100).toFixed(1)) : 0,
        stdLtsPct: s > 0 ? Number(((stC / s) * 100).toFixed(1)) : 0,
        supPct: s > 0 ? Number(((sC / s) * 100).toFixed(1)) : 0,
        dirPct: s > 0 ? Number(((dC / s) * 100).toFixed(1)) : 0,
        effPct: dH > 0 ? Number(((stH / dH) * 100).toFixed(1)) : 0
      };
    });
  }

  const anaRows = baseRows.filter(r => {
    if (dFrom && r.date < dFrom) return false;
    if (dTo && r.date > dTo) return false;
    if (anaStat === 'OVER' && !(r.sales > 0 && r.ltsPct > r.target)) return false;
    if (anaStat === 'PASS' && !(r.sales > 0 && r.ltsPct <= r.target)) return false;
    return true;
  });

  const activeAnaDays = anaRows.filter(r => r.sales > 0 || r.dHrs > 0 || r.sHrs > 0);
  const selectedDayCount = Math.max(1, activeAnaDays.length);

  const daysBadge = document.getElementById('lblSupportDaysCountBadge');
  if (daysBadge) daysBadge.textContent = `Kỳ lọc: ${activeAnaDays.length} ngày SX`;

  const supFiltered = supportDetailsList.filter(s => {
    if (!s.date.startsWith(String(selYear))) return false;
    if (dFrom && s.date < dFrom) return false;
    if (dTo && s.date > dTo) return false;
    if (kw && !s.note.toLowerCase().includes(kw) && !s.type.toLowerCase().includes(kw)) return false;
    return true;
  });

  const groupedSup = {};
  supFiltered.forEach(s => {
    const key = s.note || 'Không ghi chú';
    const { rate } = getRateAndTargetForDate(s.date);
    if (!groupedSup[key]) groupedSup[key] = { type: s.type || 'Phát sinh', hours: 0, cost: 0, daysSet: new Set() };
    groupedSup[key].hours += s.hours;
    groupedSup[key].cost += s.hours * rate;
    if (s.hours > 0) groupedSup[key].daysSet.add(s.date);
  });

  const groupedEntries = Object.entries(groupedSup).sort((a, b) => b[1].hours - a[1].hours);
  const sumH = groupedEntries.reduce((a, b) => a + b[1].hours, 0);
  const sumCost = groupedEntries.reduce((a, b) => a + b[1].cost, 0);
  const sumOps = sumH / shiftHrs;
  const avgDailyOpsTotal = sumOps / selectedDayCount;

  const supBadge = document.getElementById('lblSupportTotalBadge');
  if (supBadge) supBadge.textContent = `Tổng thất thoát: ${sumH.toFixed(1)}h (${sumOps.toFixed(1)} OPs • TB ${avgDailyOpsTotal.toFixed(1)} OPs/ngày)`;

  const tbodySup = document.getElementById('tbodySupportSummary');
  if (tbodySup) {
    tbodySup.innerHTML = groupedEntries.length ? groupedEntries.map(([note, obj]) => {
      const ops = obj.hours / shiftHrs;
      const avgOpsPerDay = ops / selectedDayCount;
      const freqDays = obj.daysSet.size;
      const freqPct = activeAnaDays.length > 0 ? Math.round((freqDays / activeAnaDays.length) * 100) : 0;
      const pct = sumH > 0 ? ((obj.hours / sumH) * 100) : 0;
      const safeNote = note.replace(/'/g, "\\'");
      const freqColor = freqPct >= 60 ? '#ef4444' : (freqPct >= 30 ? '#f59e0b' : '#38bdf8');

      return `
        <tr>
          <td><span style="font-size:11px;opacity:0.85;">${obj.type}</span></td>
          <td><b>${note}</b></td>
          <td><span style="color:${freqColor};font-weight:700;">${freqDays}/${activeAnaDays.length}d</span> <small style="opacity:0.75;">(${freqPct}%)</small></td>
          <td><b>${obj.hours.toFixed(1)}h</b></td>
          <td>${ops.toFixed(1)}</td>
          <td><b style="color:#38bdf8;">${avgOpsPerDay.toFixed(1)}</b> <small>OPs/d</small></td>
          <td>$${obj.cost.toFixed(1)}</td>
          <td>
            <div style="display:flex;align-items:center;gap:6px;">
              <div style="width:42px;height:6px;background:rgba(148,163,184,0.2);border-radius:4px;overflow:hidden;">
                <div style="width:${pct.toFixed(0)}%;height:100%;background:#ec4899;"></div>
              </div>
              <span>${pct.toFixed(1)}%</span>
            </div>
          </td>
          <td><button type="button" class="btn-mini btn-accent" onclick="openActionEditorModal(null, '${safeNote}')">+ Giao Action</button></td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);">Không có dữ liệu giờ hỗ trợ trong khoảng lọc.</td></tr>`;
  }

  const tfootSup = document.getElementById('tfootSupportSummary');
  if (tfootSup) {
    tfootSup.innerHTML = `<tr><td colspan="3"><b>Grand Total (${activeAnaDays.length} ngày SX)</b></td><td><b>${sumH.toFixed(1)}h</b></td><td><b>${sumOps.toFixed(1)}</b></td><td><b style="color:#38bdf8;">${avgDailyOpsTotal.toFixed(1)} OPs/d</b></td><td><b>$${sumCost.toFixed(1)}</b></td><td><b>100.0%</b></td><td></td></tr>`;
  }

  drawSupportParetoChart(groupedEntries, activeAnaDays.length);
  renderAnalysisLowerTables(anaRows, kw, groupedEntries, sumH, sumCost, shiftHrs, anaProj, ctMode);
}
// === KẾT THÚC JS 16B/20 ===


// ============================================================================
// === BẮT ĐẦU JS 17A/20: BẢNG ACTION PLAN & BẢNG PHÂN TÍCH NGÀY              ===
// ============================================================================
function renderAnalysisLowerTables(anaRows, kw, groupedEntries, sumH, sumCost, shiftHrs, anaProj, ctMode) {
  const todayIso = new Date().toISOString().slice(0, 10);
  let overdueCount = 0;
  const filteredActions = actionPlans.filter(a => {
    if (!kw) return true;
    return (a.issue || '').toLowerCase().includes(kw) || (a.action || '').toLowerCase().includes(kw) || (a.pic || '').toLowerCase().includes(kw);
  });

  const tbodyAct = document.getElementById('tbodyActionPlan');
  if (tbodyAct) {
    tbodyAct.innerHTML = filteredActions.map(a => {
      const isOverdue = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
      if (isOverdue) overdueCount++;
      const displayStatus = isOverdue ? '🚨 Quá hạn' : a.status;
      const badgeColor = a.status === 'Hoàn thành' ? '#10b981' : (isOverdue ? '#ef4444' : '#f59e0b');
      const lastLog = a.history && a.history.length ? a.history[a.history.length - 1] : null;
      return `
        <tr>
          <td><span style="font-size:11.5px;color:var(--text-muted);">${a.issue || 'Chung'}</span></td>
          <td><b>${a.action}</b></td>
          <td><b>${a.pic || '—'}</b></td>
          <td>${a.deadline || '—'}</td>
          <td><span style="color:${badgeColor};font-weight:700;">${displayStatus}</span></td>
          <td style="font-size:11px;color:var(--text-muted);">${lastLog ? `${lastLog.time}: ${lastLog.note}` : 'Chưa cập nhật'}</td>
          <td>
            <div style="display:flex;gap:5px;">
              <button type="button" class="btn-mini" onclick="openActionEditorModal('${a.id}')">✏️ Cập nhật / 📜 Log (${a.history ? a.history.length : 0})</button>
              <button type="button" class="btn-del" onclick="deleteActionItem('${a.id}')">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  const overdueBadge = document.getElementById('lblActionOverdueBadge');
  if (overdueBadge) {
    overdueBadge.style.display = overdueCount > 0 ? 'inline-block' : 'none';
    overdueBadge.textContent = `${overdueCount} Quá hạn`;
  }

  const tbodyAna = document.getElementById('tbodyAnalysis');
  if (tbodyAna) {
    tbodyAna.innerHTML = anaRows.slice().reverse().map(r => {
      let diagText = '—';
      if (r.sales > 0) {
        if (r.ltsPct <= r.target) diagText = '<span style="color:#10b981;">✅ Đạt Target</span>';
        else if (r.stdLtsPct > r.target) diagText = '<span style="color:#f59e0b;">⚠️ Giá bán thấp / CT dài</span>';
        else diagText = '<span style="color:#ef4444;">🚨 Cost nhân công tăng</span>';
      }
      return `
        <tr onclick="handleChartPointClick('chartDaily', '${r.date.slice(8,10)}')" title="Bấm xem chi tiết WO & Part Number ngày ${r.date}">
          <td><b>${r.date}</b></td><td>W${r.week}</td><td>${r.qty.toLocaleString()}</td><td>${r.sales.toFixed(1)}</td>
          <td>${r.stdHrs.toFixed(1)}h</td><td>${r.dHrs.toFixed(1)}h</td>
          <td style="color:${r.effPct >= 95 ? '#06b6d4' : '#f59e0b'};font-weight:bold">${r.effPct.toFixed(1)}%</td>
          <td>${r.sHrs.toFixed(1)}h</td><td>${r.rate.toFixed(1)} $</td><td>${r.dCost.toFixed(1)}</td><td>${r.sCost.toFixed(1)}</td>
          <td>${r.dirPct.toFixed(1)}%</td><td>${r.supPct.toFixed(1)}%</td>
          <td style="color:${r.ltsPct <= r.target ? '#10b981' : '#ef4444'};font-weight:bold">${r.ltsPct.toFixed(1)}%</td>
          <td>${r.target.toFixed(1)}%</td><td>${diagText}</td>
        </tr>
      `;
    }).join('');
  }
// === KẾT THÚC JS 17A/20 ===
  
// ============================================================================
// === BẮT ĐẦU JS 17B/20: CẬP NHẬT 4 PANEL CHỈ SỐ TRÊN TAB BẢNG PHÂN TÍCH     ===
// ============================================================================
  const validAna = anaRows.filter(r => r.sales > 0);
  const passDays = validAna.filter(r => r.ltsPct <= r.target).length;
  const passRate = validAna.length ? ((passDays / validAna.length) * 100).toFixed(1) : '0.0';
  const totAnaSales = validAna.reduce((a, b) => a + b.sales, 0);
  const totAnaDirCost = validAna.reduce((a, b) => a + b.dCost, 0);
  const totAnaSupCost = validAna.reduce((a, b) => a + b.sCost, 0);
  // Tổng CP nhân công = CP Hành chính + OT (không cộng trùng Rework)
  const totAnaCost = totAnaDirCost;
  const totAnaStdH = validAna.reduce((a, b) => a + b.stdHrs, 0);
  const totAnaDirH = validAna.reduce((a, b) => a + b.dHrs, 0);
  const avgAnaLts = totAnaSales > 0 ? ((totAnaCost / totAnaSales) * 100).toFixed(1) : '0.0';
  const avgAnaEff = totAnaDirH > 0 ? ((totAnaStdH / totAnaDirH) * 100).toFixed(1) : '0.0';
  const supSalesPct = totAnaSales > 0 ? ((sumCost / totAnaSales) * 100).toFixed(1) : '0.0';

  latestAnalysisContext = {
    anaProj, ctMode, shiftHrs, validAna, passDays, passRate,
    totAnaSales, totAnaDirCost, totAnaSupCost, totAnaCost,
    totAnaStdH, totAnaDirH, avgAnaLts, avgAnaEff,
    sumH, sumCost, supSalesPct, groupedEntries
  };

  const setAnaTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setAnaTxt('anaPassRateBadge', `${passRate}%`);
  setAnaTxt('anaPassDaysVal', `${passDays} / ${validAna.length} ngày`);
  setAnaTxt('anaAvgLtsDesc', `${avgAnaLts}%`);
  setAnaTxt('anaSalesCostVal', `$${(totAnaSales / 1000).toFixed(1)}k / $${totAnaCost.toFixed(0)}`);
  setAnaTxt('anaNetMarginDesc', `HC+OT: ${totAnaDirH.toFixed(1)}h • Rework: ${sumH.toFixed(1)}h`);
  setAnaTxt('anaEffAvgBadge', `Eff: ${avgAnaEff}%`);
  setAnaTxt('anaHoursDiffVal', `${totAnaStdH.toFixed(1)}h / ${totAnaDirH.toFixed(1)}h`);
  setAnaTxt('anaHoursLostDesc', `${(totAnaStdH - totAnaDirH).toFixed(1)}h`);
  setAnaTxt('anaSupShareBadge', `${supSalesPct}% Sales`);
  setAnaTxt('anaSupImpactVal', `${sumH.toFixed(1)}h ($${sumCost.toFixed(0)})`);
  setAnaTxt('anaTopIssueDesc', groupedEntries.length ? `Cao nhất: ${groupedEntries[0][0]}` : 'Không phát sinh hỗ trợ');

  renderKaizenMenuTab();
}
// === KẾT THÚC JS 17B/20 ===


// ============================================================================
// === BẮT ĐẦU JS 18A/20: POPUP GIẢI THÍCH CÔNG THỨC 4 PANEL PHÂN TÍCH (P.1)  ===
// ============================================================================
window.openAnalysisPanelDetail = function(panelType) {
  const c = latestAnalysisContext;
  if (!c || !c.validAna) return;

  const modalTitle = document.getElementById('modalTitle');
  const modalSub = document.getElementById('modalSubtitle');
  const modalBody = document.getElementById('modalBodyContent');
  if (!modalTitle || !modalBody) return;

  const scopeLabel = `Project: ${c.anaProj === 'ALL' ? 'Tất cả' : c.anaProj} • Chuẩn CT: ${c.ctMode} • Kỳ lọc gồm ${c.validAna.length} ngày có doanh thu`;

  if (panelType === 'TARGET_DAYS') {
    modalTitle.textContent = `📅 Giải Thích Chỉ Số: Ngày Đạt Target (${c.passDays} / ${c.validAna.length} ngày)`;
    modalSub.textContent = scopeLabel;
    modalBody.innerHTML = `
      <div class="summary-box" style="line-height:1.6;">
        <b>📐 Cách tính từng chỉ số trên Panel:</b><br>
        • <b>Số ngày đạt Target:</b> Đếm số ngày có doanh thu (<code>Sales &gt; 0</code>) thỏa điều kiện <code>% Labor/Sale ≤ Target (%)</code> của tháng đó → <b>${c.passDays} ngày đạt</b> trên tổng <b>${c.validAna.length} ngày chạy hàng</b>.<br>
        • <b>Tỷ lệ đạt chuẩn (%):</b> <code>(${c.passDays} / ${c.validAna.length}) × 100% = ${c.passRate}%</code>.<br>
        • <b>Labor/Sale TB kỳ lọc:</b> <code>Tổng Chi Phí NC ($${c.totAnaCost.toFixed(1)}) / Tổng Doanh Thu ($${c.totAnaSales.toFixed(1)}) = ${c.avgAnaLts}%</code>.
      </div>
      <div class="table-scroll" style="max-height:280px;">
        <table class="styled-table">
          <thead><tr><th>Ngày SX</th><th>Doanh thu ($)</th><th>Tổng CP NC ($)</th><th>% Labor/Sale</th><th>Target (%)</th><th>Kết quả</th></tr></thead>
          <tbody>
            ${c.validAna.map(r => `
              <tr>
                <td><b>${r.date}</b></td><td>$${r.sales.toFixed(1)}</td><td>$${(r.dCost + r.sCost).toFixed(1)}</td>
                <td style="color:${r.ltsPct <= r.target ? '#10b981' : '#ef4444'};font-weight:700;">${r.ltsPct.toFixed(1)}%</td>
                <td>${r.target.toFixed(1)}%</td>
                <td>${r.ltsPct <= r.target ? '✅ Đạt Target' : `🚨 Vượt +${(r.ltsPct - r.target).toFixed(1)}%`}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (panelType === 'SALES_COST') {
    modalTitle.textContent = `💰 Giải Thích Chỉ Số: Tổng Doanh Thu & Chi Phí Nhân Công`;
    modalSub.textContent = scopeLabel;
    modalBody.innerHTML = `
      <div class="summary-box" style="line-height:1.6;">
        <b>📐 Cách tính từng chỉ số trên Panel:</b><br>
        • <b>Tổng Doanh Thu (Sales):</b> <code>Σ (Sản lượng Output FG × Đơn giá Part Number) = $${c.totAnaSales.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</code>.<br>
        • <b>Tổng Chi Phí Nhân Công:</b> <code>CP Direct ($${c.totAnaDirCost.toFixed(1)}) + CP Support ($${c.totAnaSupCost.toFixed(1)}) = $${c.totAnaCost.toFixed(1)}</code>.<br>
        • <b>Tổng Giờ Công:</b> Direct <b>${c.totAnaDirH.toFixed(1)}h</b> + Support <b>${c.sumH.toFixed(1)}h</b> = <b>${(c.totAnaDirH + c.sumH).toFixed(1)}h</b>.
      </div>
      <div class="table-scroll" style="max-height:280px;">
        <table class="styled-table">
          <thead><tr><th>Ngày SX</th><th>Sản lượng</th><th>Sales ($)</th><th>CP Direct ($)</th><th>CP Support ($)</th><th>Tổng CP NC ($)</th></tr></thead>
          <tbody>
            ${c.validAna.map(r => `
              <tr>
                <td><b>${r.date}</b></td><td>${r.qty.toLocaleString()}</td><td>$${r.sales.toFixed(1)}</td>
                <td>$${r.dCost.toFixed(1)}</td><td>$${r.sCost.toFixed(1)}</td><td><b>$${(r.dCost + r.sCost).toFixed(1)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }
// === KẾT THÚC JS 18A/20 ===
  
  
// ============================================================================
// === BẮT ĐẦU JS 18B/20: POPUP GIẢI THÍCH CÔNG THỨC 4 PANEL PHÂN TÍCH (P.2)  ===
// ============================================================================
  else if (panelType === 'STD_VS_DIR') {
    const formulaDesc = c.ctMode === 'CT'
      ? `<code>Σ (Output × CT [phút/100pcs]) / 6000</code>`
      : `<code>Σ (Output × NET_CT [phút/1pc]) / 60</code>`;
    modalTitle.textContent = `⏱️ Giải Thích Chỉ Số: Giờ Chuẩn (${c.ctMode}) vs Giờ Thực Tế Direct`;
    modalSub.textContent = scopeLabel;
    modalBody.innerHTML = `
      <div class="summary-box" style="line-height:1.6;">
        <b>📐 Cách tính & Lưu ý quan trọng:</b><br>
        • <b>Giờ Chuẩn (${c.ctMode}):</b> ${formulaDesc} = <b>${c.totAnaStdH.toFixed(1)}h</b>.<br>
        • <b>Giờ Thực Tế Direct (HC + OT):</b> Tổng giờ hành chính + tăng ca thực tế đã trả = <b>${c.totAnaDirH.toFixed(1)}h</b>.<br>
        • <b>Hiệu suất TB (Eff):</b> <code>(${c.totAnaStdH.toFixed(1)}h / ${c.totAnaDirH.toFixed(1)}h) × 100% = ${c.avgAnaEff}%</code> • Chênh lệch: <b>${(c.totAnaStdH - c.totAnaDirH).toFixed(1)}h</b>.
      </div>
      <div class="table-scroll" style="max-height:280px;">
        <table class="styled-table">
          <thead><tr><th>Ngày SX</th><th>Sản lượng</th><th>Giờ Chuẩn (${c.ctMode})</th><th>Giờ Direct</th><th>Chênh giờ</th><th>Hiệu Suất (%)</th></tr></thead>
          <tbody>
            ${c.validAna.map(r => `
              <tr>
                <td><b>${r.date}</b></td><td>${r.qty.toLocaleString()}</td><td>${r.stdHrs.toFixed(1)}h</td>
                <td>${r.dHrs.toFixed(1)}h</td><td>${(r.stdHrs - r.dHrs).toFixed(1)}h</td><td><b>${r.effPct.toFixed(1)}%</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (panelType === 'SUPPORT_REWORK') {
    modalTitle.textContent = `🛠️ Giải Thích Chỉ Số: Chi Phí & Tần Suất Hỗ Trợ / Rework`;
    modalSub.textContent = scopeLabel;
    modalBody.innerHTML = `
      <div class="summary-box" style="line-height:1.6;">
        <b>📐 Cách tính từng chỉ số trên Panel:</b><br>
        • <b>Tổng giờ & Chi phí Hỗ trợ (Bóc tách thất thoát):</b> Tổng hợp toàn bộ các dòng phát sinh trong vùng lọc = <b>${c.sumH.toFixed(1)}h</b> (tương đương <b>${(c.sumH / c.shiftHrs).toFixed(1)} OPs</b> theo ca ${c.shiftHrs}h, chi phí <b>$${c.sumCost.toFixed(1)}</b>).<br>
        • <b>Tỷ trọng doanh thu:</b> <code>($${c.sumCost.toFixed(1)} / $${c.totAnaSales.toFixed(1)}) × 100% = ${c.supSalesPct}% Sales</code>.
      </div>
      <div class="table-scroll" style="max-height:280px;">
        <table class="styled-table">
          <thead><tr><th>Hạng mục hỗ trợ</th><th>Số ngày lặp</th><th>Tổng giờ</th><th>Tổng OPs</th><th>Chi phí ($)</th></tr></thead>
          <tbody>
            ${c.groupedEntries.map(([note, obj]) => `
              <tr>
                <td><b>${note}</b></td><td>${obj.daysSet.size} ngày</td><td>${obj.hours.toFixed(1)}h</td>
                <td>${(obj.hours / c.shiftHrs).toFixed(1)}</td><td><b>$${obj.cost.toFixed(1)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 18B/20 ===


// ============================================================================
// === BẮT ĐẦU JS 19A/20: SỔ TAY KAIZEN & BẢNG PARETO TOP 10 MÃ HÀNG          ===
// ============================================================================
function renderKaizenMenuTab() {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const { rate } = getRateAndTargetForDate(`${selMonthStr}-01`);
  const todayIso = new Date().toISOString().slice(0, 10);

  const catF = document.getElementById('kzCatFilter')?.value || 'ALL';
  const stF = document.getElementById('kzStatusFilter')?.value || 'ALL';
  const kw = (document.getElementById('kzSearchInput')?.value || '').trim().toLowerCase();

  let doneCount = 0, inProgCount = 0, overdueCount = 0, totalSavedHrs = 0;
  actionPlans.forEach(a => {
    const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
    if (a.status === 'Hoàn thành') doneCount++;
    else inProgCount++;
    if (isOver) overdueCount++;
    totalSavedHrs += Number(a.savedHrsMonth || 0);
  });

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('kzTotalCount', actionPlans.length);
  setTxt('kzDoneRatio', `Hoàn thành: ${doneCount} (${actionPlans.length ? ((doneCount / actionPlans.length) * 100).toFixed(1) : '0.0'}%)`);
  setTxt('kzTotalSavedCost', `$${(totalSavedHrs * rate).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kzSavedHours', `Cắt giảm: ${totalSavedHrs.toFixed(1)} giờ/tháng`);
  setTxt('kzTotalSavedOps', `${(totalSavedHrs / 208).toFixed(1)} OPs`);
  setTxt('kzInProgressCount', inProgCount);
  setTxt('kzOverdueCount', `Quá hạn: ${overdueCount}`);

  const filtered = actionPlans.filter(a => {
    if (catF !== 'ALL' && (a.category || 'Cắt giảm Rework / Support') !== catF) return false;
    const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
    const effStatus = isOver ? 'Quá hạn' : a.status;
    if (stF !== 'ALL' && effStatus !== stF) return false;
    if (kw && !(a.action || '').toLowerCase().includes(kw) && !(a.issue || '').toLowerCase().includes(kw) && !(a.pic || '').toLowerCase().includes(kw)) return false;
    return true;
  });

  const tbody = document.getElementById('tbodyKaizenFull');
  if (tbody) {
    tbody.innerHTML = filtered.length ? filtered.map(a => {
      const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
      const dispStatus = isOver ? '🚨 Quá hạn' : a.status;
      const color = a.status === 'Hoàn thành' ? '#10b981' : (isOver ? '#ef4444' : '#f59e0b');
      const hrs = Number(a.savedHrsMonth || 0);
      const savedMoney = hrs * rate;
      const lastLog = a.history && a.history.length ? a.history[a.history.length - 1] : null;

      return `
        <tr>
          <td><b>${a.id}</b></td>
          <td><span style="font-size:11px;opacity:0.85;">${a.category || 'Cải tiến'}</span></td>
          <td>${a.issue || '—'}</td>
          <td><b>${a.action}</b></td>
          <td><span style="color:#38bdf8;font-weight:700;">${a.beforeAfter || '—'}</span></td>
          <td><b style="color:#10b981;">$${savedMoney.toFixed(1)}</b> <small>(${hrs.toFixed(0)}h)</small></td>
          <td><b>${a.pic || '—'}</b></td>
          <td>${a.deadline || '—'}</td>
          <td><span style="color:${color};font-weight:700;">${dispStatus}</span></td>
          <td style="font-size:11px;color:var(--text-muted);">${lastLog ? `${lastLog.time}: ${lastLog.note}` : 'Chưa cập nhật'}</td>
          <td>
            <div style="display:flex;gap:5px;">
              <button type="button" class="btn-mini" onclick="openActionEditorModal('${a.id}')">✏️ Cập nhật / 📜 Log (${a.history ? a.history.length : 0})</button>
              <button type="button" class="btn-del" onclick="deleteActionItem('${a.id}')">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);">Chưa có hành động cải tiến nào phù hợp bộ lọc.</td></tr>`;
  }

  renderParetoTopParts();
  runWhatIfSimulation();
}

window.renderParetoTopParts = function() {
  const tbody = document.getElementById('tbodyParetoParts');
  if (!tbody) return;

  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const selProject = document.getElementById('dashProjectFilter')?.value || 'ALL';
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const sortBy = document.getElementById('paretoSortBy')?.value || 'COST';
  const { rate } = getRateAndTargetForDate(`${selMonthStr}-01`);

  const partMap = {};
  Object.values(outputHistoryMap).forEach(tx => {
    if (!tx.prodDate.startsWith(selMonthStr)) return;
    if (selProject !== 'ALL' && tx.project !== selProject) return;
    if (!partMap[tx.partNumber]) {
      partMap[tx.partNumber] = { pn: tx.partNumber, project: tx.project, qty: 0, sales: 0 };
    }
    partMap[tx.partNumber].qty += tx.qty;
    partMap[tx.partNumber].sales += tx.sales;
  });

  const list = Object.values(partMap).map(p => {
    const stdHrs = calcPartStdHours(p.pn, p.qty, ctMode);
    const stdCost = stdHrs * rate;
    const ratio = p.sales > 0 ? (stdCost / p.sales) * 100 : 0;
    const ctLabel = getPartStdDisplayInfo(p.pn, ctMode);
    return { ...p, ctLabel, stdHrs, stdCost, ratio };
  });

  const totalAllCost = list.reduce((a, b) => a + b.stdCost, 0);
  list.sort((a, b) => sortBy === 'RATIO' ? (b.ratio - a.ratio) : (b.stdCost - a.stdCost));
  const top10 = list.slice(0, 10);
  const top10Cost = top10.reduce((a, b) => a + b.stdCost, 0);

  const badge = document.getElementById('lblParetoTopShare');
  if (badge) {
    const share = totalAllCost > 0 ? ((top10Cost / totalAllCost) * 100).toFixed(1) : '0.0';
    badge.textContent = `Top 10 chiếm ${share}% tổng chi phí chuẩn`;
  }

  tbody.innerHTML = top10.length ? top10.map((p, idx) => {
    const sharePct = totalAllCost > 0 ? ((p.stdCost / totalAllCost) * 100).toFixed(1) : '0.0';
    return `
      <tr>
        <td><b>#${idx + 1}</b></td>
        <td>${p.project}</td>
        <td><b>${p.pn}</b></td>
        <td>${p.qty.toLocaleString()}</td>
        <td>$${p.sales.toFixed(1)}</td>
        <td>${p.ctLabel}</td>
        <td>${p.stdHrs.toFixed(1)}h</td>
        <td><b>$${p.stdCost.toFixed(1)}</b></td>
        <td style="color:${p.ratio > 8 ? '#ef4444' : '#10b981'};font-weight:700;">${p.ratio.toFixed(1)}%</td>
        <td>${sharePct}%</td>
        <td>
          <button type="button" class="btn-mini btn-accent" onclick="openActionEditorModal(null, 'Tối ưu CT mã hàng ${p.pn} (Định mức ${p.ratio.toFixed(1)}%)')">+ Giao Kaizen</button>
        </td>
      </tr>
    `;
  }).join('') : `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);">Chưa có dữ liệu sản xuất trong tháng ${selMonthStr}.</td></tr>`;
};
// === KẾT THÚC JS 19A/20 ===


// ============================================================================
// === BẮT ĐẦU JS 19B/20: CÔNG CỤ MÔ PHỎNG KỊCH BẢN "WHAT-IF"                 ===
// ============================================================================
window.applyWhatIfPreset = function(mode) {
  const s = latestInsightSnapshot;
  const cutSupEl = document.getElementById('simCutSupPct');
  const cutDirEl = document.getElementById('simCutDirOps');
  const boostEl = document.getElementById('simBoostSalesPct');
  const extraPcsEl = document.getElementById('simExtraPcs');
  if (!cutSupEl || !cutDirEl || !boostEl || !extraPcsEl) return;

  if (mode === 'RESET') {
    cutSupEl.value = 0;
    cutDirEl.value = 0;
    boostEl.value = 0;
    extraPcsEl.value = 0;
  } else if (mode === 'NO_REWORK') {
    cutSupEl.value = 100;
    cutDirEl.value = 0;
    boostEl.value = 0;
    extraPcsEl.value = 0;
  } else if (mode === 'AUTO_TARGET' && s && s.sumSales > 0) {
    const totalCost = (s.actRatio / 100) * s.sumSales;
    const targetMaxCost = (s.target / 100) * s.sumSales;
    const excessCost = Math.max(0, totalCost - targetMaxCost);

    const supCost = (s.supRatio / 100) * s.sumSales;
    if (supCost >= excessCost && supCost > 0) {
      cutSupEl.value = Math.min(100, Math.ceil((excessCost / supCost) * 100));
      cutDirEl.value = 0;
    } else {
      cutSupEl.value = supCost > 0 ? 100 : 0;
      const remExcessCost = Math.max(0, excessCost - supCost);
      const workedDays = Math.max(1, 26 - (s.remWorkDays || 0));
      const needOps = remExcessCost / (s.rate * 8 * workedDays);
      cutDirEl.value = Math.min(30, Number(needOps.toFixed(1)));
    }
    boostEl.value = 0;
    extraPcsEl.value = 0;
  }
  runWhatIfSimulation();
};

window.runWhatIfSimulation = function() {
  const s = latestInsightSnapshot;
  if (!s || !s.sumSales) return;

  const cutSupPct = parseFloat(document.getElementById('simCutSupPct')?.value) || 0;
  const cutDirOps = parseFloat(document.getElementById('simCutDirOps')?.value) || 0;
  const boostSalesPct = parseFloat(document.getElementById('simBoostSalesPct')?.value) || 0;
  const extraPcs = parseFloat(document.getElementById('simExtraPcs')?.value) || 0;

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('lblSimCutSup', `${cutSupPct}%`);
  setTxt('lblSimCutDirOps', `${cutDirOps} OPs`);
  setTxt('lblSimBoostSales', `+${boostSalesPct}%`);
  setTxt('simBaseInfoBadge', `Thực tế: ${s.actRatio.toFixed(1)}% • Target: ${s.target.toFixed(1)}%`);

  const workedDays = Math.max(1, 26 - (s.remWorkDays || 0));
  const avgUnitPrice = s.sumQty > 0 ? (s.sumSales / s.sumQty) : 0;

  // Tổng chi phí nhân công gốc = Tổng CP Hành chính + OT (đã bao gồm Rework)
  const origTotalCost = (s.actRatio / 100) * s.sumSales;
  const origSupCost = (s.supRatio / 100) * s.sumSales;

  // Nếu cắt giảm X% Rework thì quỹ giờ HC+OT cũng giảm tương ứng phần thất thoát đó
  const savedSupCost = origSupCost * (cutSupPct / 100);
  const savedDirCost = cutDirOps * 8 * workedDays * s.rate;
  const newTotalCost = Math.max(0, origTotalCost - savedSupCost - savedDirCost);

  const newSales = s.sumSales * (1 + boostSalesPct / 100) + (extraPcs * avgUnitPrice);
  const newRatio = newSales > 0 ? (newTotalCost / newSales) * 100 : 0;
  const noReworkRatio = s.sumSales > 0 ? (Math.max(0, origTotalCost - origSupCost) / s.sumSales) * 100 : 0;

  const targetMaxCost = (s.target / 100) * newSales;
  const gapDollar = newTotalCost - targetMaxCost;
  const needMoreOps = gapDollar > 0 ? (gapDollar / (s.rate * 8 * workedDays)) : 0;
  const needMoreSales = gapDollar > 0 ? ((newTotalCost / (s.target / 100)) - newSales) : 0;
  const needMorePcs = avgUnitPrice > 0 ? Math.ceil(needMoreSales / avgUnitPrice) : 0;

  setTxt('simActualPct', `${s.actRatio.toFixed(1)}%`);
  const resEl = document.getElementById('simResultPct');
  if (resEl) {
    resEl.textContent = `${newRatio.toFixed(1)}%`;
    resEl.style.color = newRatio <= s.target ? '#10b981' : '#ef4444';
  }
  const pill = document.getElementById('simStatusPill');
  if (pill) {
    pill.textContent = newRatio <= s.target ? '✅ ĐẠT TARGET' : `⚠️ Vượt +${(newRatio - s.target).toFixed(1)}%`;
    pill.style.color = newRatio <= s.target ? '#10b981' : '#ef4444';
  }
  setTxt('simSavedDollar', `$${(savedSupCost + savedDirCost).toLocaleString('en-US', { maximumFractionDigits: 1 })}`);

  const ansBox = document.getElementById('simAnswerBox');
  if (ansBox) {
    ansBox.innerHTML = `
      • <b>Nếu loại bỏ 100% thất thoát Rework/Support:</b> Labor to Sale sẽ giảm về <b style="color:#38bdf8">${noReworkRatio.toFixed(1)}%</b> (giảm được <b>${(s.actRatio - noReworkRatio).toFixed(1)}%</b>).<br>
      • ${gapDollar <= 0
        ? `<span style="color:#10b981;font-weight:700;">✅ Kịch bản này ĐẠT TARGET (${newRatio.toFixed(1)}% ≤ ${s.target.toFixed(1)}%), dư an toàn $${Math.abs(gapDollar).toFixed(1)}.</span>`
        : `<span style="color:#f59e0b;font-weight:700;">📌 Để về đúng ${s.target.toFixed(1)}%:</span> Cần giảm thêm <b>${needMoreOps.toFixed(1)} OPs</b> HOẶC tăng thêm <b>${needMorePcs.toLocaleString()} pcs</b> (~$${needMoreSales.toFixed(0)} doanh thu).`
      }
    `;
  }
};
// === KẾT THÚC JS 19B/20 ===


// ============================================================================
// === BẮT ĐẦU JS 20A/20: ĐỒNG BỘ 2 CHIỀU & SỰ KIỆN CHUYỂN TAB MENU           ===
// ============================================================================
window.syncAllDataTwoWay = async function() {
  if (!appConfig.urlGas) {
    alert('Vui lòng dán URL Apps Script Web App (/exec) ở tab "📥 Nhập Dữ Liệu" (Mục 4) trước khi đồng bộ!');
    document.querySelector('.nav-btn[data-tab="tab-data"]')?.click();
    return;
  }

  const btn = document.getElementById('btnGlobalFullSync');
  const statusEl = document.getElementById('syncStatus');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Đang đồng bộ...';
  }
  if (statusEl) statusEl.textContent = '⏳ Đang đẩy & tải dữ liệu...';

  try {
    const payload = {
      rateTargets: rateTargetList,
      actionPlans: actionPlans
    };
    if (masterDB.rawArrays.prices.length || masterDB.rawArrays.partNumbers.length || masterDB.rawArrays.cycleTimes.length) {
      payload.masterData = masterDB.rawArrays;
    }
    if (pendingNewTransactions.length > 0) {
      payload.transactions = pendingNewTransactions;
    }

    await fetch(appConfig.urlGas, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify(payload)
    });

    pendingNewTransactions = Array.of();
    localStorage.setItem('lts_rate_targets', JSON.stringify(rateTargetList));
    localStorage.setItem('lts_action_plans', JSON.stringify(actionPlans));

    await new Promise(resolve => setTimeout(resolve, 1000));
    lastRenderSignature = "";
    await pullAllFromDatabase(true);

    if (statusEl) statusEl.textContent = `✅ Đồng bộ xong (${new Date().toLocaleTimeString('vi-VN')})`;
  } catch (err) {
    if (statusEl) statusEl.textContent = '⚠ Lỗi đồng bộ';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔄 Đồng Bộ Toàn Bộ';
    }
  }
};

function bindAllNavigationAndFilterEvents() {
  document.getElementById('btnGlobalFullSync')?.addEventListener('click', syncAllDataTwoWay);

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      const targetTab = document.getElementById(btn.dataset.tab);
      if (targetTab) targetTab.classList.add('active');
    });
  });

  ['anaDateFrom', 'anaDateTo', 'anaProjectFilter', 'anaStatusFilter', 'anaShiftHours'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => refreshAllUI(true));
  });
  document.getElementById('anaSearchInput')?.addEventListener('input', () => refreshAllUI(true));

  document.getElementById('btnResetAnaFilter')?.addEventListener('click', () => {
    ['anaDateFrom', 'anaDateTo', 'anaSearchInput'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const st = document.getElementById('anaStatusFilter');
    if (st) st.value = 'ALL';
    refreshAllUI(true);
  });

  ['kzCatFilter', 'kzStatusFilter'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => refreshAllUI(true));
  });
  document.getElementById('kzSearchInput')?.addEventListener('input', () => refreshAllUI(true));

  document.getElementById('btnSyncActionsToGS')?.addEventListener('click', () => {
    saveActionsLocalAndCloud();
    alert('Đã đồng bộ toàn bộ Action Plan & Lịch sử Tracking lên Google Sheet (tab Action_Plans)!');
  });
}
// === KẾT THÚC JS 20A/20 ===
// ============================================================================
// === BẮT ĐẦU JS 20B/20: DROPDOWN BỘ LỌC, XUẤT EXCEL & KHỞI CHẠY HỆ THỐNG    ===
// ============================================================================
function initLaborToSaleApp() {
  if (typeof bindRateTargetEvents === 'function') bindRateTargetEvents();
  if (typeof bindMasterDataUploadEvent === 'function') bindMasterDataUploadEvent();
  if (typeof bindOutputUploadEvent === 'function') bindOutputUploadEvent();
  if (typeof bindCloudPushAndClearEvents === 'function') bindCloudPushAndClearEvents();
  if (typeof bindThemeToggleEvent === 'function') bindThemeToggleEvent();
  bindAllNavigationAndFilterEvents();

  document.getElementById('btnToggleDayDrop')?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('dayCheckList')?.classList.toggle('open');
    document.getElementById('weekCheckList')?.classList.remove('open');
    document.getElementById('monthCheckList')?.classList.remove('open');
  });

  document.getElementById('btnToggleWeekDrop')?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('weekCheckList')?.classList.toggle('open');
    document.getElementById('dayCheckList')?.classList.remove('open');
    document.getElementById('monthCheckList')?.classList.remove('open');
  });

  document.getElementById('btnToggleMonthDrop')?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('monthCheckList')?.classList.toggle('open');
    document.getElementById('dayCheckList')?.classList.remove('open');
    document.getElementById('weekCheckList')?.classList.remove('open');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#dayMultiWrap')) document.getElementById('dayCheckList')?.classList.remove('open');
    if (!e.target.closest('#weekMultiWrap')) document.getElementById('weekCheckList')?.classList.remove('open');
    if (!e.target.closest('#monthMultiWrap')) document.getElementById('monthCheckList')?.classList.remove('open');
  });

  document.getElementById('btnResetAllFilters')?.addEventListener('click', () => {
    dayFilterState = 'ALL';
    weekFilterState = 'ALL';
    monthFilterState = 'ALL';
    const projEl = document.getElementById('dashProjectFilter');
    if (projEl) projEl.value = 'ALL';
    refreshAllUI(true);
  });

  document.getElementById('dashMonth')?.addEventListener('change', () => {
    dayFilterState = 'ALL';
    refreshAllUI(true);
  });

  ['dashProjectFilter', 'dashYear', 'dashCtMode'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => refreshAllUI(true));
  });

  const cfgInput = document.getElementById('cfgUrlGas');
  if (cfgInput) cfgInput.value = appConfig.urlGas;

  document.getElementById('btnSaveAndSync')?.addEventListener('click', () => {
    appConfig.urlGas = (document.getElementById('cfgUrlGas')?.value || '').trim();
    localStorage.setItem('lts_config', JSON.stringify(appConfig));
    syncAllDataTwoWay();
  });

  document.getElementById('btnExportExcel')?.addEventListener('click', () => {
    const ws = XLSX.utils.json_to_sheet(Object.values(outputHistoryMap));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Output_History");
    XLSX.writeFile(wb, "Database_LaborToSale.xlsx");
  });

  const localActs = JSON.parse(localStorage.getItem('lts_action_plans') || 'null');
  if (localActs && localActs.length > 0) actionPlans = localActs;

  const dashMonthEl = document.getElementById('dashMonth');
  if (dashMonthEl) dashMonthEl.value = new Date().toISOString().slice(0, 7);

  const savedDark = localStorage.getItem('lts_dark_mode') === '1';
  applyThemeMode(savedDark);

  if (typeof loadInstantCacheOnBoot === 'function') loadInstantCacheOnBoot();
  refreshAllUI(true);

  pullAllFromDatabase(true);
  setInterval(() => pullAllFromDatabase(false), 30000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLaborToSaleApp);
} else {
  initLaborToSaleApp();
}
// === KẾT THÚC JS 20B/20 ===


// ============================================================================
// === BẮT ĐẦU JS 21/20: CẢNH BÁO, TÌM KIẾM, SỬA & XÓA MÃ HÀNG THIẾU ĐƠN GIÁ ===
// ============================================================================
function getMissingPricePartsList() {
  const missingMap = {};

  Object.values(outputHistoryMap).forEach(tx => {
    const pn = cleanKey(tx.partNumber);
    if (!pn) return;

    const masterPr = Number(masterDB.prices[pn] || 0);
    const txPr = Number(tx.unitPrice || 0);

    // Nếu Master Data đã có giá nhưng giao dịch chưa cập nhật thì tự động áp giá
    if (txPr <= 0 && masterPr > 0) {
      tx.unitPrice = masterPr;
      tx.sales = Number((tx.qty * masterPr).toFixed(4));
      return;
    }

    if (txPr <= 0) {
      if (!missingMap[pn]) {
        missingMap[pn] = {
          pn: pn,
          project: tx.project || (masterDB.partInfo[pn]?.project) || 'Khác',
          rowCount: 0,
          totalQty: 0
        };
      }
      missingMap[pn].rowCount += 1;
      missingMap[pn].totalQty += Number(tx.qty || 0);
    }
  });

  return Object.values(missingMap).sort((a, b) => b.totalQty - a.totalQty);
}

window.renderMissingPriceAlerts = function() {
  const allMissing = getMissingPricePartsList();
  const count = allMissing.length;

  // 1. Gắn biểu tượng cảnh báo ⚠️ trực tiếp lên nút Menu "Nhập Dữ Liệu"
  const navImportBtn = document.querySelector('.nav-btn[data-tab="tab-import"]');
  if (navImportBtn) {
    let badge = navImportBtn.querySelector('.nav-warn-badge');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-warn-badge';
        badge.style.cssText = 'background:#ef4444;color:#fff;font-size:10px;font-weight:800;padding:2px 6px;border-radius:10px;margin-left:6px;vertical-align:middle;';
        navImportBtn.appendChild(badge);
      }
      badge.textContent = `⚠️ ${count}`;
    } else if (badge) {
      badge.remove();
    }
  }

  // 2. Cập nhật huy hiệu số lượng trên thẻ Cảnh báo
  const cardBadge = document.getElementById('missingPriceCountBadge');
  if (cardBadge) {
    if (count > 0) {
      cardBadge.textContent = `⚠️ ${count} mã thiếu đơn giá`;
      cardBadge.style.background = 'rgba(239, 68, 68, 0.15)';
      cardBadge.style.color = '#ef4444';
    } else {
      cardBadge.textContent = '✅ Đủ 100% đơn giá';
      cardBadge.style.background = 'rgba(16, 185, 129, 0.15)';
      cardBadge.style.color = '#10b981';
    }
  }

  // 3. Lọc theo ô tìm kiếm và vẽ bảng
  const tbody = document.getElementById('tbodyMissingPrices');
  if (!tbody) return;

  const kw = (document.getElementById('missingPriceSearch')?.value || '').trim().toLowerCase();
  const filtered = allMissing.filter(item =>
    !kw || item.pn.toLowerCase().includes(kw) || item.project.toLowerCase().includes(kw)
  );

  if (filtered.length === 0) {
    tbody.innerHTML = count === 0
      ? `<tr><td colspan="7" style="text-align: center; color: #10b981; font-weight: 600;">✅ Tuyệt vời! Tất cả mã thành phẩm trong Output đều đã có đơn giá.</td></tr>`
      : `<tr><td colspan="7" style="text-align: center; color: var(--text-muted);">Không tìm thấy mã hàng nào khớp với từ khóa "${kw}".</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((item, idx) => {
    const safeId = item.pn.replace(/[^a-zA-Z0-9]/g, '_');
    return `
      <tr>
        <td><b>${idx + 1}</b></td>
        <td>${item.project}</td>
        <td><b style="color: #f59e0b;">${item.pn}</b></td>
        <td>${item.rowCount} dòng</td>
        <td><b>${item.totalQty.toLocaleString()} pcs</b></td>
        <td>
          <input type="number" step="0.0001" min="0" id="inpPrice_${safeId}" placeholder="VD: 12.50"
            onkeydown="if(event.key==='Enter') saveSingleMissingPrice('${item.pn}')"
            style="width: 130px; padding: 6px 8px; border-radius: 6px; border: 1px solid #38bdf8; background: var(--input-bg); color: var(--text-color); font-weight: 700;">
        </td>
        <td>
          <div style="display: flex; gap: 6px;">
            <button type="button" class="btn-mini btn-accent" onclick="saveSingleMissingPrice('${item.pn}')" title="Lưu đơn giá và tính lại doanh thu">💾 Lưu giá</button>
            <button type="button" class="btn-del" onclick="deleteMissingPricePart('${item.pn}')" title="Xóa các dòng Output của mã này">🗑️ Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
};

window.saveSingleMissingPrice = async function(pn) {
  const safeId = pn.replace(/[^a-zA-Z0-9]/g, '_');
  const inp = document.getElementById(`inpPrice_${safeId}`);
  const newPrice = parseFloat(String(inp?.value || '0').replace(',', '.'));

  if (!newPrice || newPrice <= 0) {
    alert(`⚠️ Vui lòng nhập đơn giá hợp lệ (> 0) cho mã ${pn}!`);
    inp?.focus();
    return;
  }

  // 1. Cập nhật vào Master Price cục bộ
  masterDB.prices[pn] = newPrice;
  masterDB.rawArrays.prices = Object.entries(masterDB.prices).map(([k, v]) => [k, v]);

  // 2. Tính lại toàn bộ Doanh thu (Sales) cho mã này trong Output
  let updatedRowsCount = 0;
  Object.values(outputHistoryMap).forEach(tx => {
    if (cleanKey(tx.partNumber) === pn) {
      tx.unitPrice = newPrice;
      tx.sales = Number((tx.qty * newPrice).toFixed(4));
      updatedRowsCount++;
    }
  });

  refreshAllUI(true);

  // 3. Đồng bộ ngay lên Google Sheet (cả Master_Price và Output_History)
  if (appConfig.urlGas) {
    const statusEl = document.getElementById('syncStatus');
    if (statusEl) statusEl.textContent = `⏳ Đang lưu giá mã ${pn}...`;
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({
          masterData: { prices: masterDB.rawArrays.prices },
          replaceAllTransactions: Object.values(outputHistoryMap)
        })
      });
      if (statusEl) statusEl.textContent = `✅ Đã cập nhật giá $${newPrice} cho ${pn} (${updatedRowsCount} dòng)`;
    } catch (err) {
      console.error('Lỗi đồng bộ giá mới:', err);
      if (statusEl) statusEl.textContent = '⚠️ Đã cập nhật trên web nhưng lỗi mạng khi gửi lên Sheet';
    }
  }
};

window.deleteMissingPricePart = async function(pn) {
  if (!confirm(`Bạn có chắc muốn XÓA toàn bộ các giao dịch Output của mã "${pn}" (đang thiếu giá) không?`)) return;

  let deletedCount = 0;
  Object.keys(outputHistoryMap).forEach(key => {
    if (cleanKey(outputHistoryMap[key].partNumber) === pn) {
      delete outputHistoryMap[key];
      deletedCount++;
    }
  });

  refreshAllUI(true);

  if (appConfig.urlGas && deletedCount > 0) {
    const statusEl = document.getElementById('syncStatus');
    if (statusEl) statusEl.textContent = `⏳ Đang xóa ${deletedCount} dòng của ${pn} trên Sheet...`;
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({
          replaceAllTransactions: Object.values(outputHistoryMap)
        })
      });
      if (statusEl) statusEl.textContent = `✅ Đã xóa ${deletedCount} dòng của mã ${pn}`;
    } catch (err) {
      console.error('Lỗi xóa dòng Output:', err);
    }
  }
};

window.exportMissingPricesExcel = function() {
  const list = getMissingPricePartsList();
  if (list.length === 0) return alert('✅ Không có mã hàng nào bị thiếu đơn giá!');
  if (typeof XLSX === 'undefined') return alert('Thư viện Excel chưa sẵn sàng!');

  const wsData = [
    ['Part Number', 'Project', 'So_Dong_Output', 'Tong_San_Luong', 'Price'],
    ...list.map(x => [x.pn, x.project, x.rowCount, x.totalQty, ''])
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Missing_Prices');
  XLSX.writeFile(wb, `Danh_Sach_Ma_Thieu_Gia_${new Date().toISOString().slice(0, 10)}.xlsx`);
};
// === KẾT THÚC JS 21/20 ===
