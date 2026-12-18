// ============================================================================
// === BẮT ĐẦU JS 1/35: CẤU HÌNH MẶC ĐỊNH & BẢNG GIÁ NHÂN CÔNG / TARGET     ===
// ============================================================================
const DEFAULT_GAS_URL = "https://script.google.com/macros/s/AKfycbxk4wC7wVy_lKI4Pj1BQh2v84j4ZdIRtDDlWaIZNHZFMHJB5LD4QTDFPKChofT2Pdiz/exec";
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DB_CACHE_KEY = "lts_full_db_cache_v10";

let appConfig = {
  urlGas: localStorage.getItem('lts_gas_url') || DEFAULT_GAS_URL
};

let rateTargetList = [
  { year: 2026, month: 'Jan', rate: 3.5, target: 8.5 },
  { year: 2026, month: 'Feb', rate: 3.5, target: 8.5 },
  { year: 2026, month: 'Mar', rate: 3.5, target: 8.5 },
  { year: 2026, month: 'Apr', rate: 3.5, target: 8.5 },
  { year: 2026, month: 'May', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Jun', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Jul', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Aug', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Sep', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Oct', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Nov', rate: 3.5, target: 8.0 },
  { year: 2026, month: 'Dec', rate: 3.5, target: 7.5 }
];
// === KẾT THÚC JS 1/35 ===
// ============================================================================
// === BẮT ĐẦU JS 2/35: BIẾN TOÀN CỤC LƯU TRỮ DỮ LIỆU & TRẠNG THÁI BỘ LỌC     ===
// ============================================================================
let masterDB = {
  prices: {},
  partInfo: {},
  cycleTimes: {},
  rawArrays: { prices: Array.of(), partNumbers: Array.of(), cycleTimes: Array.of() }
};

let outputHistoryMap = {};
let pendingNewTransactions = Array.of();
let adminHoursMap = {};
let otHoursMap = {};
let directHoursMap = {};
let adminFullHoursMap = {};
let otFullHoursMap = {};
let directFullHoursMap = {};
let supportHoursMap = {};
let supportDetailsList = Array.of();
let laborStageList = Array.of();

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
let lastPulledDataFingerprint = "";
let latestEnrichedCache = Array.of();
let latestAnaRowsCache = Array.of();
let latestSupEntriesCache = Array.of();
let latestInsightSnapshot = {};

let dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
let uiDebounceTimer = null;

var dayFilterState = 'ALL';
var weekFilterState = 'ALL';
var monthFilterState = 'ALL';

const cleanKey = (v) => String(v || '').replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g, '').trim().toUpperCase();
// === KẾT THÚC JS 2/35 ===
// ============================================================================
// === BẮT ĐẦU JS 3/35: HÀM CHUẨN HÓA NGÀY, TUẦN & TRA CỨU RATE/TARGET        ===
// ============================================================================
function normalizeDate(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val)) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (s.includes('/')) {
    const p = s.split('/');
    if (p.length === 3) {
      const day = p[0].padStart(2, '0');
      const month = p[1].padStart(2, '0');
      const year = p[2].length === 2 ? '20' + p[2] : p[2];
      return `${year}-${month}-${day}`;
    }
  }
  if (/^\d{5}$/.test(s)) {
    const dt = new Date(Math.round((Number(s) - 25569) * 86400 * 1000));
    return dt.toISOString().slice(0, 10);
  }
  return s.slice(0, 10);
}

function getWeekNumber(isoDate) {
  if (!isoDate || isoDate.length < 10) return 1;
  const parts = isoDate.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function getRateAndTargetForDate(isoDate) {
  if (!isoDate || isoDate.length < 7) return { rate: 3.5, target: 7.5 };
  const year = parseInt(isoDate.slice(0, 4), 10);
  const mIdx = parseInt(isoDate.slice(5, 7), 10) - 1;
  const mName = MONTH_NAMES[mIdx] || 'Dec';

  const found = rateTargetList.find(x => Number(x.year) === year && String(x.month).toLowerCase() === mName.toLowerCase());
  if (found) return { rate: Number(found.rate), target: Number(found.target) };

  const fallback = rateTargetList.find(x => String(x.month).toLowerCase() === mName.toLowerCase());
  return fallback ? { rate: Number(fallback.rate), target: Number(fallback.target) } : { rate: 3.5, target: 7.5 };
}

function findSheetByName(wb, targetName) {
  const lower = targetName.toLowerCase().replace(/\s+/g, '');
  const foundName = wb.SheetNames.find(n => n.toLowerCase().replace(/\s+/g, '').includes(lower));
  return foundName ? wb.Sheets[foundName] : null;
}

function computePearsonCorr(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i]; sumY += ys[i];
    sumXY += xs[i] * ys[i];
    sumX2 += xs[i] * xs[i]; sumY2 += ys[i] * ys[i];
  }
  const num = n * sumXY - sumX * sumY;
  const den = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
  return den === 0 ? 0 : num / den;
}
// === KẾT THÚC JS 3/35 ===


// ============================================================================
// === BẮT ĐẦU JS 4/35: ĐỒNG HỒ, CHUYỂN TAB MƯỢT & DARK/LIGHT MODE           ===
// ============================================================================
function startRealtimeClock() {
  const updateClock = () => {
    const now = new Date();
    const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dStr = `${days[now.getDay()]}, ${String(now.getDate()).padStart(2, '0')} Th${now.getMonth() + 1} ${now.getFullYear()}`;
    const tStr = `${now.toLocaleTimeString('vi-VN')} • Đồng bộ thủ công`;

    const dEl = document.getElementById('liveDateText');
    const tEl = document.getElementById('liveClockText');
    if (dEl) dEl.textContent = dStr;
    if (tEl) tEl.textContent = tStr;

    const hr = now.getHours();
    const greetEl = document.getElementById('greetingLine');
    if (greetEl) {
      greetEl.textContent = hr < 12 ? 'Chào buổi sáng, Quản Lý Sản Xuất' : (hr < 18 ? 'Chào buổi chiều, Quản Lý Sản Xuất' : 'Chào buổi tối, Quản Lý Sản Xuất');
    }
  };
  updateClock();
  setInterval(updateClock, 1000);
}

function applyThemeMode(isDark) {
  document.body.classList.toggle('dark-mode', isDark);
  localStorage.setItem('lts_dark_mode', isDark ? '1' : '0');
  const themeBtn = document.getElementById('btnToggleTheme');
  if (themeBtn) themeBtn.textContent = isDark ? '☀️ Light Mode' : '🌙 Dark Mode';
}

function bindNavigationAndTheme() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.tab;
      if (btn.classList.contains('active')) return;

      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      const targetTab = document.getElementById(targetId);
      if (targetTab) targetTab.classList.add('active');

      // Chỉ render tab nếu tab đó thực sự có dữ liệu mới (dirtyTabs[targetId] === true)
      if (dirtyTabs[targetId]) {
        requestAnimationFrame(() => refreshAllUI(false));
      }
    });
  });

  const savedDark = localStorage.getItem('lts_dark_mode');
  const isDarkDefault = savedDark === null ? true : savedDark === '1';
  applyThemeMode(isDarkDefault);

  document.getElementById('btnToggleTheme')?.addEventListener('click', () => {
    applyThemeMode(!document.body.classList.contains('dark-mode'));
    dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
    refreshAllUI(true);
  });
}
// === KẾT THÚC JS 4/35 ===


// ============================================================================
// === BẮT ĐẦU JS 5/35: ĐỌC FILE MASTER DATA & TỰ TÍNH NET_CT TỪ CT & PROD    ===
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
      ctLookupCache = {};
      lastCtCacheSize = -1;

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
      dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
      refreshAllUI(true);

      const summaryEl = document.getElementById('masterPreviewSummary');
      if (summaryEl) {
        summaryEl.innerHTML = `✅ Đã đọc <b>${file.name}</b>:<br>• Price: <b>${masterDB.rawArrays.prices.length}</b> | Part number: <b>${masterDB.rawArrays.partNumbers.length}</b> | Cycle time: <b>${masterDB.rawArrays.cycleTimes.length}</b> dòng (${Object.keys(masterDB.cycleTimes).length} mã FG) | Giá NC & Target: <b>${rtCount}</b>`;
      }
    };
    reader.readAsBinaryString(file);
  });
}
// === KẾT THÚC JS 5/35 ===

// ============================================================================
// === BẮT ĐẦU JS 6/35: ĐỌC FILE OUTPUT TC01, QUY ĐỔI CA ĐÊM & CHỐNG TRÙNG    ===
// ============================================================================
function computeProdDate(rawDate, rawTime) {
  const iso = normalizeDate(rawDate);
  if (!iso) return '';
  let hour = 12;
  const t = String(rawTime || '').trim();
  if (t.includes(':')) hour = parseInt(t.split(':')[0], 10);
  else if (!isNaN(parseFloat(t)) && t !== '') hour = Math.floor((parseFloat(t) % 1) * 24);

  if (!isNaN(hour) && hour < 6 && iso.length === 10) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  return iso;
}

function bindOutputFileUploadEvent() {
  const fileInp = document.getElementById('fileOutputInput');
  if (!fileInp) return;

  fileInp.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') {
      alert('⚠️ Thư viện đọc Excel (XLSX) chưa tải xong, vui lòng tải lại trang!');
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary', cellDates: false });
        const sheet = findSheetByName(wb, 'HCM TC01 Production Reporting') || wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });

        let startIdx = matrix.findIndex(r => cleanKey(r[0]) === 'PART NUMBER' || cleanKey(r[0]) === 'PARTNUMBER');
        if (startIdx === -1) startIdx = 4;

        pendingNewTransactions = Array.of();
        let dupCount = 0;
        let nightShiftCount = 0;
        let totalValidRead = 0;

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

          totalValidRead++;
          const txKey = `${wo}_${woPos}_${rawDate}_${rawTime}`;

          if (outputHistoryMap[txKey]) {
            dupCount++;
            continue;
          }

          const prodDate = computeProdDate(rawDate, rawTime);
          if (!prodDate) continue;
          if (prodDate !== normalizeDate(rawDate)) nightShiftCount++;

          const unitPrice = Number(masterDB.prices[pn] || 0);
          const sales = Number((qty * unitPrice).toFixed(4));
          const project = (masterDB.partInfo[pn] && masterDB.partInfo[pn].project) || 'Khác';

          const tx = {
            txKey, prodDate, rawDate, time: rawTime,
            partNumber: pn, warehouse: wh || 'FG',
            wo, woPos, qty, unitPrice, sales, project
          };
          outputHistoryMap[txKey] = tx;
          pendingNewTransactions.push(tx);
        }

        const upSummary = document.getElementById('uploadPreviewSummary');
        if (upSummary) {
          upSummary.innerHTML = `✅ Đã đọc <b>${file.name}</b> (Tổng ${totalValidRead} dòng FG):<br>• <b>Thêm mới: ${pendingNewTransactions.length} dòng</b> | Trùng lặp bỏ qua: <b>${dupCount}</b> | Ca đêm lùi ngày: <b>${nightShiftCount}</b>`;
        }

        fileInp.value = '';
        dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
        refreshAllUI(true);
      } catch (err) {
        console.error('Lỗi đọc file Output:', err);
        alert('❌ Lỗi đọc file Excel Output: ' + err.message);
      }
    };
    reader.readAsBinaryString(file);
  });
}
// === KẾT THÚC JS 6/35 ===

// ============================================================================
// === BẮT ĐẦU JS 7/35: ĐẨY DỮ LIỆU LÊN GOOGLE SHEET & XÓA DATABASE           ===
// ============================================================================
function bindCloudSyncButtons() {
  document.getElementById('btnUploadMasterToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('⚠️ Vui lòng nhập URL Google Apps Script Web App trước!');
    const statusEl = document.getElementById('syncStatus');
    if (statusEl) statusEl.textContent = '⏳ Đang đẩy Master Data...';
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({
          masterData: masterDB.rawArrays,
          rateTargets: rateTargetList
        })
      });
      if (statusEl) statusEl.textContent = '✅ Đã lưu Master Data lên Google Sheet';
      alert('✅ Đã nạp toàn bộ Master Data lên Google Sheet thành công!');
    } catch (e) {
      if (statusEl) statusEl.textContent = '⚠️ Lỗi đẩy Master Data';
      alert('❌ Lỗi kết nối Google Sheet: ' + e.message);
    }
  });

  document.getElementById('btnUploadOutputToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('⚠️ Vui lòng nhập URL Google Apps Script Web App trước!');
    const listToSend = pendingNewTransactions.length > 0 ? pendingNewTransactions : Object.values(outputHistoryMap);
    if (listToSend.length === 0) return alert('⚠️ Chưa có dữ liệu Output mới để đẩy!');

    const statusEl = document.getElementById('syncStatus');
    if (statusEl) statusEl.textContent = `⏳ Đang đẩy ${listToSend.length} dòng Output...`;
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({ transactions: listToSend })
      });
      pendingNewTransactions = Array.of();
      if (statusEl) statusEl.textContent = `✅ Đã lưu ${listToSend.length} dòng Output`;
      alert(`✅ Đã đồng bộ ${listToSend.length} giao dịch Output lên Google Sheet!`);
      pullAllFromDatabase(true);
    } catch (e) {
      if (statusEl) statusEl.textContent = '⚠️ Lỗi đẩy Output';
      alert('❌ Lỗi gửi Output: ' + e.message);
    }
  });

  document.getElementById('btnSyncRateTargetToGS')?.addEventListener('click', async () => {
    if (!appConfig.urlGas) return alert('⚠️ Chưa có URL Google Apps Script!');
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({ rateTargets: rateTargetList })
      });
      alert('✅ Đã đồng bộ Bảng Giá Nhân Công & Target lên Google Sheet!');
    } catch (e) {
      alert('❌ Lỗi đồng bộ: ' + e.message);
    }
  });

  document.getElementById('btnSaveAndSync')?.addEventListener('click', () => {
    const inp = document.getElementById('cfgUrlGas');
    if (inp && inp.value.trim()) {
      appConfig.urlGas = inp.value.trim();
      localStorage.setItem('lts_gas_url', appConfig.urlGas);
    }
    pullAllFromDatabase(true);
  });
}

window.clearDatabaseSection = async function(section) {
  const labels = {
    OUTPUT: 'Lịch sử Output',
    MASTER: 'Master Data',
    RATE_TARGET: 'Bảng Giá NC & Target',
    LABOR_SYNC: 'Bảng Sync Giờ công (HC, OT, Rework)',
    ALL: 'TOÀN BỘ DỮ LIỆU HỆ THỐNG'
  };
  if (!confirm(`⚠️ Bạn có chắc muốn XÓA SẠCH "${labels[section] || section}" trên cả Web và Google Sheet không?`)) return;

  if (section === 'OUTPUT' || section === 'ALL') { outputHistoryMap = {}; pendingNewTransactions = Array.of(); }
  if (section === 'MASTER' || section === 'ALL') {
    masterDB = { prices: {}, partInfo: {}, cycleTimes: {}, rawArrays: { prices: Array.of(), partNumbers: Array.of(), cycleTimes: Array.of() } };
    ctLookupCache = {};
    lastCtCacheSize = -1;
  }
  if (section === 'LABOR_SYNC' || section === 'ALL') {
    adminHoursMap = {}; otHoursMap = {}; directHoursMap = {};
    adminFullHoursMap = {}; otFullHoursMap = {}; directFullHoursMap = {};
    supportHoursMap = {}; supportDetailsList = Array.of(); laborStageList = Array.of();
  }

  localStorage.removeItem(DB_CACHE_KEY);
  dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
  refreshAllUI(true);

  if (appConfig.urlGas) {
    try {
      await fetch(appConfig.urlGas, {
        method: 'POST',
        body: JSON.stringify({ clearAction: section })
      });
      alert(`✅ Đã xóa sạch ${labels[section]} trên Google Sheet!`);
    } catch (e) {
      alert('⚠️ Đã xóa trên Web nhưng lỗi mạng khi xóa trên Sheet: ' + e.message);
    }
  }
};
// === KẾT THÚC JS 7/35 ===

// ============================================================================
// === BẮT ĐẦU JS 8A/35: BẢO VỆ DỮ LIỆU CHỐNG GHI ĐÈ RỖNG & LƯU CACHE NHẸ    ===
// ============================================================================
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

function buildDataFingerprint(data) {
  return JSON.stringify({
    outLen: (data.outputRows || []).length,
    admLen: Object.keys(data.adminHoursByDate || {}).length,
    otLen: Object.keys(data.otHoursByDate || {}).length,
    supLen: Object.keys(data.supportHoursByDate || {}).length,
    stgLen: (data.laborStageList || []).length,
    priceLen: Object.keys(data.prices || {}).length,
    ctLen: Object.keys(data.cycleTimes || {}).length,
    actLen: (data.actionPlans || []).length
  });
}

function applyDatabasePayload(data, isFromCache = false) {
  if (!data || data.status !== 'ok') return;

  // Chỉ cập nhật khi gói tin thực sự có dữ liệu (tránh ghi đè bằng object rỗng)
  if (data.prices && Object.keys(data.prices).length > 0) {
    masterDB.prices = Object.assign({}, data.prices);
  }
  if (data.partInfo && Object.keys(data.partInfo).length > 0) {
    masterDB.partInfo = Object.assign({}, data.partInfo);
  }
  if (data.cycleTimes && Object.keys(data.cycleTimes).length > 0) {
    masterDB.cycleTimes = {};
    ctLookupCache = {};
    lastCtCacheSize = -1;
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

  const mergeHourDict = (targetMap, srcObj) => {
    if (!srcObj || Object.keys(srcObj).length === 0) return targetMap;
    const out = {};
    Object.entries(srcObj).forEach(([k, v]) => {
      const iso = normalizeDate(k);
      if (iso) out[iso] = (out[iso] || 0) + Number(v || 0);
    });
    return out;
  };

  adminHoursMap      = mergeHourDict(adminHoursMap, data.adminHoursByDate);
  otHoursMap         = mergeHourDict(otHoursMap, data.otHoursByDate);
  directHoursMap     = mergeHourDict(directHoursMap, data.directHoursByDate);
  adminFullHoursMap  = mergeHourDict(adminFullHoursMap, data.adminFullHoursByDate);
  otFullHoursMap     = mergeHourDict(otFullHoursMap, data.otFullHoursByDate);
  directFullHoursMap = mergeHourDict(directFullHoursMap, data.directFullHoursByDate);
  supportHoursMap    = mergeHourDict(supportHoursMap, data.supportHoursByDate);

  if (Array.isArray(data.supportDetails) && data.supportDetails.length > 0) {
    supportDetailsList = data.supportDetails.map(s => ({ ...s, date: normalizeDate(s.date) }));
  }
  if (Array.isArray(data.laborStageList) && data.laborStageList.length > 0) {
    laborStageList = data.laborStageList.map(r => ({ ...r, date: normalizeDate(r.date) }));
  }
  if (Array.isArray(data.rateTargets) && data.rateTargets.length > 0) {
    rateTargetList = data.rateTargets;
    renderRateTargetTable();
  }
  if (Array.isArray(data.actionPlans) && data.actionPlans.length > 0) {
    actionPlans = data.actionPlans;
  }
  if (Array.isArray(data.outputRows) && data.outputRows.length > 0) {
    outputHistoryMap = {};
    data.outputRows.forEach(tx => {
      tx.prodDate = normalizeDate(tx.prodDate);
      outputHistoryMap[tx.txKey] = tx;
    });
  }

  updateProjectDropdown();
  dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
  refreshAllUI(true);

  // Lưu cache gọn nhẹ (bỏ qua laborStageList quá nặng để tránh tràn bộ nhớ 5MB)
  if (!isFromCache && Object.keys(outputHistoryMap).length > 0) {
    try {
      const lightCache = { ...data, laborStageList: [] };
      localStorage.setItem(DB_CACHE_KEY, JSON.stringify(lightCache));
    } catch (e) {
      localStorage.removeItem(DB_CACHE_KEY);
    }
  }
}
// === KẾT THÚC JS 8A/35 ===



// ============================================================================
// === BẮT ĐẦU JS 8B/35: CACHE TỨC THÌ & TẢI TOÀN BỘ DỮ LIỆU ĐA NĂM           ===
// ============================================================================
let isFetchingDatabase = false;

function loadInstantCacheOnBoot() {
  try {
    const cachedStr = localStorage.getItem(DB_CACHE_KEY);
    if (cachedStr) {
      const cachedData = JSON.parse(cachedStr);
      lastPulledDataFingerprint = buildDataFingerprint(cachedData);
      applyDatabasePayload(cachedData, true);
    }
  } catch (e) {}
}

async function pullAllFromDatabase(forceRefresh = false) {
  if (isFetchingDatabase && !forceRefresh) return;
  const statusEl = document.getElementById('syncStatus');
  if (!appConfig.urlGas) {
    if (statusEl) statusEl.textContent = '⚠ Chưa dán URL Apps Script';
    return;
  }

  isFetchingDatabase = true;
  if (statusEl && (!lastPulledDataFingerprint || forceRefresh)) {
    statusEl.textContent = forceRefresh ? '⏳ Đang ép đồng bộ mới nhất...' : '⏳ Đang tải dữ liệu...';
  }

  try {
    const sep = appConfig.urlGas.includes('?') ? '&' : '?';
    const fetchUrl = forceRefresh
      ? `${appConfig.urlGas}${sep}force=1&t=${Date.now()}`
      : appConfig.urlGas;

    const res = await fetch(fetchUrl, { method: 'GET', redirect: 'follow' });
    const data = await res.json();
    if (data.status === 'ok') {
      const newFingerprint = buildDataFingerprint(data);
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
  } finally {
    isFetchingDatabase = false;
  }
}
// === KẾT THÚC JS 8B/35 ===


// ============================================================================
// === BẮT ĐẦU JS 9/35: BỘ LỌC ĐA CHỌN (NGÀY/TUẦN/THÁNG) CÓ DEBOUNCE 80MS     ===
// ============================================================================
function scheduleUiRefresh(delayMs = 80) {
  if (uiDebounceTimer) clearTimeout(uiDebounceTimer);
  uiDebounceTimer = setTimeout(() => {
    refreshAllUI(true);
  }, delayMs);
}

function isItemChecked(state, val) {
  if (state === 'ALL') return true;
  return state instanceof Set && state.has(String(val));
}

function updateFilterButtonTexts() {
  const fmt = (st, allLabel, unit) => {
    if (st === 'ALL') return `☑️ ${allLabel} ▾`;
    if (st.size === 0) return `⚠️ Chưa chọn ${unit} ▾`;
    return `✅ Đã chọn ${st.size} ${unit} ▾`;
  };
  const bDay = document.getElementById('btnToggleDayDrop');
  const bWeek = document.getElementById('btnToggleWeekDrop');
  const bMonth = document.getElementById('btnToggleMonthDrop');
  if (bDay) bDay.textContent = fmt(dayFilterState, 'Tất cả ngày', 'ngày');
  if (bWeek) bWeek.textContent = fmt(weekFilterState, 'Tất cả tuần', 'tuần');
  if (bMonth) bMonth.textContent = fmt(monthFilterState, 'Tất cả tháng (1-12)', 'tháng');
}

function buildMultiDropdowns() {
  const buildList = (containerId, items, getState, setState) => {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    const curState = getState();
    const isAll = curState === 'ALL';

    wrap.innerHTML = `
      <label class="multi-item" style="border-bottom:1px solid var(--card-border);font-weight:700;">
        <input type="checkbox" data-role="all" ${isAll ? 'checked' : ''}> Chọn tất cả
      </label>
      ${items.map(it => {
        const checked = isAll || (curState instanceof Set && curState.has(it.val));
        return `<label class="multi-item"><input type="checkbox" value="${it.val}" ${checked ? 'checked' : ''}> ${it.label}</label>`;
      }).join('')}
    `;

    wrap.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.dataset.role === 'all') {
          setState(cb.checked ? 'ALL' : new Set());
        } else {
          let nextSet = getState() === 'ALL' ? new Set(items.map(x => x.val)) : new Set(getState());
          if (cb.checked) nextSet.add(cb.value);
          else nextSet.delete(cb.value);
          if (nextSet.size === items.length) setState('ALL');
          else setState(nextSet);
        }
        buildList(containerId, items, getState, setState);
        updateFilterButtonTexts();
        scheduleUiRefresh(80);
      });
    });
  };

  const dayItems = Array.from({ length: 31 }, (_, i) => {
    const v = String(i + 1).padStart(2, '0');
    return { val: v, label: `Ngày ${v}` };
  });
  const weekItems = Array.from({ length: 53 }, (_, i) => ({ val: String(i + 1), label: `Tuần W${i + 1}` }));
  const monthItems = Array.from({ length: 12 }, (_, i) => {
    const v = String(i + 1).padStart(2, '0');
    return { val: v, label: `Tháng ${i + 1} (${MONTH_NAMES[i]})` };
  });

  buildList('dayCheckList', dayItems, () => dayFilterState, (v) => { dayFilterState = v; });
  buildList('weekCheckList', weekItems, () => weekFilterState, (v) => { weekFilterState = v; });
  buildList('monthCheckList', monthItems, () => monthFilterState, (v) => { monthFilterState = v; });

  [
    ['btnToggleDayDrop', 'dayCheckList'],
    ['btnToggleWeekDrop', 'weekCheckList'],
    ['btnToggleMonthDrop', 'monthCheckList']
  ].forEach(([btnId, menuId]) => {
    document.getElementById(btnId)?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.multi-menu').forEach(m => { if (m.id !== menuId) m.classList.remove('open'); });
      document.getElementById(menuId)?.classList.toggle('open');
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.multi-dropdown')) {
      document.querySelectorAll('.multi-menu').forEach(m => m.classList.remove('open'));
    }
  });
}
// === KẾT THÚC JS 9/35 ===

// ============================================================================
// === BẮT ĐẦU JS 10/35: QUẢN LÝ BẢNG GIÁ NHÂN CÔNG & TARGET THEO THÁNG        ===
// ============================================================================
function renderRateTargetTable() {
  const tbody = document.getElementById('tbodyRateTarget');
  if (!tbody) return;
  tbody.innerHTML = rateTargetList.map((item, idx) => `
    <tr>
      <td>${item.year}</td>
      <td><b>${item.month}</b></td>
      <td>$${Number(item.rate).toFixed(2)}</td>
      <td>${Number(item.target).toFixed(1)}%</td>
      <td><button type="button" class="btn-del" onclick="deleteRateTargetRow(${idx})">✕</button></td>
    </tr>
  `).join('');
}

window.deleteRateTargetRow = function(idx) {
  rateTargetList.splice(idx, 1);
  renderRateTargetTable();
  refreshAllUI(true);
};

function bindRateTargetEvents() {
  document.getElementById('btnAddRateTarget')?.addEventListener('click', () => {
    const y = parseInt(document.getElementById('inRtYear')?.value, 10) || 2026;
    const m = document.getElementById('inRtMonth')?.value || 'Dec';
    const r = parseFloat(document.getElementById('inRtRate')?.value) || 3.5;
    const t = parseFloat(document.getElementById('inRtTarget')?.value) || 7.5;

    const existing = rateTargetList.find(x => Number(x.year) === y && x.month === m);
    if (existing) { existing.rate = r; existing.target = t; }
    else rateTargetList.push({ year: y, month: m, rate: r, target: t });

    renderRateTargetTable();
    refreshAllUI(true);
  });
}
// === KẾT THÚC JS 10/35 ===


// ============================================================================
// === BẮT ĐẦU JS 11/35: SỰ KIỆN ĐỔI BỘ LỌC & ĐỒNG BỘ NĂM/THÁNG               ===
// ============================================================================
function bindGlobalFilterEvents() {
  document.getElementById('dashYear')?.addEventListener('change', (e) => {
    const newYear = e.target.value;
    const mInp = document.getElementById('dashMonth');
    if (mInp && mInp.value && newYear) {
      mInp.value = `${newYear}-${mInp.value.slice(5, 7)}`;
    }
    dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
    refreshAllUI(true);
  });

  document.getElementById('dashMonth')?.addEventListener('change', (e) => {
    const val = e.target.value;
    const yInp = document.getElementById('dashYear');
    if (val && yInp && val.slice(0, 4) !== yInp.value) {
      yInp.value = val.slice(0, 4);
    }
    dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
    refreshAllUI(true);
  });

  ['dashProjectFilter', 'dashCtMode', 'dashHourMode', 'dashOtCostMode'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
      refreshAllUI(true);
    });
  });

  document.getElementById('btnResetAllFilters')?.addEventListener('click', () => {
    dayFilterState = 'ALL';
    weekFilterState = 'ALL';
    monthFilterState = 'ALL';
    const projSel = document.getElementById('dashProjectFilter');
    if (projSel) projSel.value = 'ALL';
    buildMultiDropdowns();
    updateFilterButtonTexts();
    dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
    refreshAllUI(true);
  });

  ['anaDateFrom', 'anaDateTo', 'anaProjectFilter', 'anaStatusFilter', 'anaShiftHours'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      dirtyTabs['tab-analysis'] = true;
      refreshAllUI(true);
    });
  });
  document.getElementById('anaSearchInput')?.addEventListener('input', () => {
    dirtyTabs['tab-analysis'] = true;
    scheduleUiRefresh(100);
  });

  document.getElementById('btnResetAnaFilter')?.addEventListener('click', () => {
    ['anaDateFrom', 'anaDateTo', 'anaSearchInput'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const pSel = document.getElementById('anaProjectFilter');
    if (pSel) pSel.value = 'ALL';
    const sSel = document.getElementById('anaStatusFilter');
    if (sSel) sSel.value = 'ALL';
    dirtyTabs['tab-analysis'] = true;
    refreshAllUI(true);
  });

  ['kzCatFilter', 'kzStatusFilter'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => renderKaizenMenuTab());
  });
  document.getElementById('kzSearchInput')?.addEventListener('input', () => {
    if (uiDebounceTimer) clearTimeout(uiDebounceTimer);
    uiDebounceTimer = setTimeout(() => renderKaizenMenuTab(), 100);
  });

  document.getElementById('btnGlobalFullSync')?.addEventListener('click', () => {
    localStorage.removeItem(DB_CACHE_KEY);
    lastPulledDataFingerprint = "";
    pullAllFromDatabase(true);
  });
}
// === KẾT THÚC JS 11/35 ===


// ============================================================================
// === BẮT ĐẦU JS 12/35: POPUP DRILL-DOWN KHI BẤM VÀO ĐIỂM TRÊN BIỂU ĐỒ      ===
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
// === KẾT THÚC JS 12/35 ===
// ============================================================================
// === BẮT ĐẦU JS 13/35: POPUP GIẢI THÍCH CÔNG THỨC & CHI TIẾT 5 THẺ KPI     ===
// ============================================================================
window.openKpiDrilldown = function(type) {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';
  const rows = latestEnrichedCache.filter(r => r.month === selMonthStr && isItemChecked(dayFilterState, r.date.slice(8, 10)) && (r.sales > 0 || r.dHrs > 0 || r.sHrs > 0));

  const totSales = rows.reduce((a, b) => a + b.sales, 0);
  const totQty = rows.reduce((a, b) => a + b.qty, 0);
  const totStdH = rows.reduce((a, b) => a + b.stdHrs, 0);
  const totDirH = rows.reduce((a, b) => a + b.dHrs, 0);
  const totSupH = rows.reduce((a, b) => a + b.sHrs, 0);
  const totDirCost = rows.reduce((a, b) => a + b.dCost, 0);
  const totSupCost = rows.reduce((a, b) => a + b.sCost, 0);
  const rate = rows.length ? rows[0].rate : 3.5;
  const target = rows.length ? rows[0].target : 7.5;

  const titles = {
    LTS: `📐 Giải Thích Công Thức & Chi Tiết: Tỷ Lệ Labor to Sale (%) — ${selMonthStr}`,
    EFF: `📐 Giải Thích Công Thức & Chi Tiết: Hiệu Suất Nhân Công (Eff %) — ${selMonthStr}`,
    SALES: `📐 Giải Thích Công Thức & Chi Tiết: Doanh Thu & Sản Lượng — ${selMonthStr}`,
    DIRECT: `📐 Giải Thích Công Thức & Chi Tiết: Chi Phí & Giờ Công Hành Chính + OT — ${selMonthStr}`,
    SUPPORT: `📐 Giải Thích Công Thức & Chi Tiết: Chi Phí & Giờ Rework (Bóc Tách Riêng) — ${selMonthStr}`
  };

  const multDesc = otCostMode === 'OT_MULT'
    ? '<b>Có hệ số:</b> Ngày thường (HC ×1.0, OT ×1.5, Rework ×1.0) | Chủ Nhật (Toàn bộ ×2.0)'
    : '<b>Đồng giá:</b> Toàn bộ giờ HC, OT và Rework nhân hệ số ×1.0';

  const formulaGuides = {
    LTS: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Tỷ lệ Labor to Sale (%):</b><br>
        • <b>Công thức:</b> <code>(Tổng Chi Phí Nhân Công [HC + OT] ÷ Tổng Doanh Thu) × 100%</code><br>
        • <b>Chế độ lương đang chọn:</b> ${multDesc}<br>
        • <b>Số liệu kỳ ${selMonthStr}:</b> <code>($${totDirCost.toFixed(1)} ÷ $${totSales.toFixed(1)}) × 100%</code> = <b style="color:#10b981;">${totSales > 0 ? ((totDirCost / totSales) * 100).toFixed(1) : '0.0'}%</b> (Target: <b>${target.toFixed(1)}%</b>).
      </div>`,
    EFF: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Hiệu Suất Nhân Công (Eff %) theo chuẩn ${ctMode}:</b><br>
        • <b>1. Giờ Chuẩn (${ctMode}):</b> ${ctMode === 'CT'
          ? '<code>Σ (Output × Tổng CycleTime [phút/100pcs]) ÷ 6000</code>'
          : '<code>Σ (Output × Tổng NET_CT [phút/1pc]) ÷ 60</code> (với <code>NET_CT = CT ÷ [100 × Productivity]</code>)'} = <b style="color:#06b6d4;">${totStdH.toFixed(1)}h</b>.<br>
        • <b>2. Giờ Thực Tế (HC + OT):</b> Tổng giờ công nhân đứng chuyền = <b>${totDirH.toFixed(1)}h</b>.<br>
        • <b>3. Hiệu Suất (Eff %):</b> <code>(${totStdH.toFixed(1)}h ÷ ${totDirH.toFixed(1)}h) × 100%</code> = <b style="color:#38bdf8;">${totDirH > 0 ? ((totStdH / totDirH) * 100).toFixed(1) : '0.0'}%</b> (Chênh lệch: <b>${(totStdH - totDirH) >= 0 ? '+' : ''}${(totStdH - totDirH).toFixed(1)}h</b>).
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
        • <b>Giờ HC:</b> <code>(Tổng người làm − Leader) × 7h</code> | <b>Giờ OT:</b> <code>Kết thúc − Bắt đầu</code> (trừ 0.5h nếu ≥ 3h).<br>
        • <b>Quy tắc tính tiền:</b> ${multDesc}<br>
        • <b>Tổng Chi Phí kỳ ${selMonthStr}:</b> <b style="color:#f59e0b;">$${totDirCost.toFixed(1)}</b> (Đơn giá cơ sở: $${rate.toFixed(2)}/h).
      </div>`,
    SUPPORT: `
      <div class="summary-box" style="line-height:1.65;margin-bottom:10px;">
        <b>🧮 Công thức tính Giờ & Chi Phí Rework / Support (Bóc tách riêng):</b><br>
        • <b>Quy tắc tính tiền:</b> ${otCostMode === 'OT_MULT' ? 'Ngày thường ×1.0 | Chủ Nhật ×2.0' : 'Đồng giá ×1.0'}<br>
        • <b>Số liệu kỳ ${selMonthStr}:</b> Tổng <b style="color:#ec4899;">${totSupH.toFixed(1)}h</b> → Chi phí <b style="color:#ec4899;">$${totSupCost.toFixed(1)}</b> (tương đương <b>${totSales > 0 ? ((totSupCost / totSales) * 100).toFixed(1) : '0.0'}%</b> Doanh thu).
      </div>`
  };

  document.getElementById('modalTitle').textContent = titles[type] || 'Giải thích & Chi tiết chỉ số';
  document.getElementById('modalSubtitle').textContent = `Bấm vào bất kỳ dòng ngày nào bên dưới để xem sâu từng Part Number (FG) & số công đoạn CT`;

  document.getElementById('modalBodyContent').innerHTML = `
    ${formulaGuides[type] || ''}
    <div class="table-scroll" style="max-height:320px;">
      <table class="styled-table">
        <thead>
          <tr><th>Ngày</th><th>Thứ</th><th>Output</th><th>Sales ($)</th><th>Giờ Chuẩn (${ctMode})</th><th>Giờ HC+OT</th><th>Hiệu Suất</th><th>CP Direct</th><th>% Labor/Sale</th><th>Target</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr onclick="handleChartPointClick('chartDaily', '${r.date.slice(8, 10)}')">
              <td><b>${r.date}</b></td><td>${r.isSun ? '<b style="color:#ec4899;">CN (×2)</b>' : 'Thường'}</td><td>${r.qty.toLocaleString()}</td><td>$${r.sales.toFixed(1)}</td>
              <td>${r.stdHrs.toFixed(1)}h</td><td>${r.dHrs.toFixed(1)}h</td><td><b>${r.effPct.toFixed(1)}%</b></td><td>$${r.dCost.toFixed(1)}</td>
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
// === KẾT THÚC JS 13/35 ===


// ============================================================================
// === BẮT ĐẦU JS 14/35: TRA CỨU CYCLE TIME CÓ CACHE & TÍNH GIỜ CHUẨN        ===
// ============================================================================
let ctLookupCache = {};
let lastCtCacheSize = -1;

function findCycleTimeRecord(pn) {
  const key = cleanKey(pn);
  if (!key) return null;

  const allMasterKeys = Object.keys(masterDB.cycleTimes);
  if (allMasterKeys.length !== lastCtCacheSize) {
    ctLookupCache = {};
    lastCtCacheSize = allMasterKeys.length;
  }
  if (key in ctLookupCache) return ctLookupCache[key];

  if (masterDB.cycleTimes[key]) {
    ctLookupCache[key] = masterDB.cycleTimes[key];
    return ctLookupCache[key];
  }

  const norm = (s) => s.replace(/[-_./\\\s]+/g, '').replace(/^0+/, '');
  const normKey = norm(key);
  if (normKey) {
    for (let i = 0; i < allMasterKeys.length; i++) {
      const mk = allMasterKeys[i];
      if (norm(mk) === normKey) {
        ctLookupCache[key] = masterDB.cycleTimes[mk];
        return ctLookupCache[key];
      }
    }
  }

  const baseKey = key.split(/[-_.]/)[0].replace(/^0+/, '');
  if (baseKey.length >= 4) {
    for (let i = 0; i < allMasterKeys.length; i++) {
      const mk = allMasterKeys[i];
      if (mk.split(/[-_.]/)[0].replace(/^0+/, '') === baseKey) {
        ctLookupCache[key] = masterDB.cycleTimes[mk];
        return ctLookupCache[key];
      }
    }
  }

  ctLookupCache[key] = null;
  return null;
}

function calcPartStdHours(pn, qty, ctMode) {
  if (!qty || qty <= 0) return 0;
  const rec = findCycleTimeRecord(pn);
  if (!rec) return 0;

  if (ctMode === 'CT') {
    return rec.ct > 0 ? (qty * rec.ct) / 6000 : 0;
  }
  if (rec.netCt > 0) return (qty * rec.netCt) / 60;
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
// === KẾT THÚC JS 14/35 ===


// ============================================================================
// === BẮT ĐẦU JS 15/35: TÍNH CHI PHÍ & ĐIỀU PHỐI RENDER THEO TAB ĐANG MỞ     ===
// ============================================================================
function isSundayIsoDate(isoDate) {
  if (!isoDate || isoDate.length < 10) return false;
  const parts = isoDate.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]).getDay() === 0;
}

function calcLaborCostsForDate(isoDate, rate, otCostMode, hourMode) {
  const isFull = hourMode === 'FULL_TIME';
  const netAdmH = Number(adminHoursMap[isoDate] || 0);
  const netOtH  = Number(otHoursMap[isoDate] || 0);

  const admH = isFull
    ? (Number(adminFullHoursMap[isoDate] || 0) || Number((netAdmH * 8 / 7).toFixed(2)))
    : netAdmH;
  const otH = isFull
    ? (Number(otFullHoursMap[isoDate] || 0) || netOtH)
    : netOtH;
  const rawDirectH = isFull
    ? (Number(directFullHoursMap[isoDate] || 0) || (admH + otH))
    : (Number(directHoursMap[isoDate] || 0) || (admH + otH));

  const supH = Number(supportHoursMap[isoDate] || 0);
  const isSun = isSundayIsoDate(isoDate);

  if (otCostMode === 'FLAT_1X') {
    return {
      admH, otH, dHrs: rawDirectH, effDirectHrs: rawDirectH, sHrs: supH, isSun,
      dCost: rawDirectH * rate,
      sCost: supH * rate
    };
  }

  let effDirectHrs = 0;
  let effSupHrs = 0;
  if (isSun) {
    effDirectHrs = rawDirectH * 2.0;
    effSupHrs = supH * 2.0;
  } else {
    effDirectHrs = (admH > 0 || otH > 0) ? (admH * 1.0 + otH * 1.5) : rawDirectH;
    effSupHrs = supH * 1.0;
  }

  return {
    admH, otH, dHrs: rawDirectH, effDirectHrs, sHrs: supH, isSun,
    dCost: effDirectHrs * rate,
    sCost: effSupHrs * rate
  };
}

function refreshAllUI(forceRender = true) {
  const selProject = document.getElementById('dashProjectFilter')?.value || 'ALL';
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const selYear = parseInt(document.getElementById('dashYear')?.value, 10) || 2026;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const hourMode = document.getElementById('dashHourMode')?.value || 'NET_TIME';
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';

  const serializeState = (st) => st === 'ALL' ? 'ALL' : Array.from(st).join(',');
  const currentSignature = JSON.stringify({
    selProject, selMonthStr, selYear, ctMode, hourMode, otCostMode,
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
  if (currentSignature !== lastRenderSignature) {
    dirtyTabs = { 'tab-dashboard': true, 'tab-data': true, 'tab-analysis': true, 'tab-kaizen': true };
  }
  lastRenderSignature = currentSignature;

  const activeTabId = document.querySelector('.tab-content.active')?.id || 'tab-dashboard';

  const dayAgg = {};
  const txValues = Object.values(outputHistoryMap);
  for (let i = 0; i < txValues.length; i++) {
    const tx = txValues[i];
    if (selProject !== 'ALL' && tx.project !== selProject) continue;
    if (!dayAgg[tx.prodDate]) dayAgg[tx.prodDate] = { rows: 0, qty: 0, sales: 0, stdHours: 0 };
    const slot = dayAgg[tx.prodDate];
    slot.rows++;
    slot.qty += tx.qty;
    slot.sales += tx.sales;
    slot.stdHours += calcPartStdHours(tx.partNumber, tx.qty, ctMode);
  }

  const allDates = Array.from(new Set([
    ...Object.keys(dayAgg), ...Object.keys(directHoursMap), ...Object.keys(supportHoursMap)
  ])).filter(d => d && d.startsWith(String(selYear))).sort();

  const enrichedMap = {};
  const enriched = allDates.map(d => {
    const { rate, target } = getRateAndTargetForDate(d);
    const agg = dayAgg[d];
    const qty = agg ? agg.qty : 0;
    const sales = agg ? agg.sales : 0;
    const stdHrs = agg ? agg.stdHours : 0;

    const costInfo = calcLaborCostsForDate(d, rate, otCostMode, hourMode);
    const dHrs = costInfo.dHrs;
    const effDirectHrs = costInfo.effDirectHrs;
    const sHrs = costInfo.sHrs;

    const stdCost = stdHrs * rate;
    const dCost = costInfo.dCost;
    const sCost = costInfo.sCost;

    const rowObj = {
      date: d, month: d.slice(0, 7), week: getWeekNumber(d),
      qty, sales, stdHrs,
      admHrs: costInfo.admH, otHrs: costInfo.otH, isSun: costInfo.isSun,
      dHrs, effDirectHrs, totalPunchHrs: dHrs, sHrs, rate,
      target: Number(target.toFixed(1)),
      stdCost, dCost, sCost, totalCost: dCost,
      ltsPct: sales > 0 ? Number(((dCost / sales) * 100).toFixed(1)) : 0,
      stdLtsPct: sales > 0 ? Number(((stdCost / sales) * 100).toFixed(1)) : 0,
      supPct: sales > 0 ? Number(((sCost / sales) * 100).toFixed(1)) : 0,
      dirPct: sales > 0 ? Number(((dCost / sales) * 100).toFixed(1)) : 0,
      effPct: effDirectHrs > 0 ? Number(((stdHrs / effDirectHrs) * 100).toFixed(1)) : 0
    };
    enrichedMap[d] = rowObj;
    return rowObj;
  });

  latestEnrichedCache = enriched;

  if (activeTabId === 'tab-dashboard' && dirtyTabs['tab-dashboard']) {
    updateKpisAndDailyChart(enriched, enrichedMap, selMonthStr, selYear, ctMode, otCostMode);
    dirtyTabs['tab-dashboard'] = false;
  }
  if (activeTabId === 'tab-data' && dirtyTabs['tab-data']) {
    const tbodyOut = document.getElementById('tbodyOutputPreview');
    if (tbodyOut) {
      tbodyOut.innerHTML = Object.keys(dayAgg).sort().reverse().map(d => `
        <tr><td><b>${d}</b></td><td>${dayAgg[d].rows}</td><td>${dayAgg[d].qty.toLocaleString()}</td><td>${dayAgg[d].sales.toFixed(1)}</td></tr>
      `).join('');
    }
    if (typeof renderMissingPriceAlerts === 'function') renderMissingPriceAlerts();
    if (typeof renderHrStagePanel === 'function') renderHrStagePanel();
    dirtyTabs['tab-data'] = false;
  }
  if (activeTabId === 'tab-analysis' && dirtyTabs['tab-analysis']) {
    if (typeof renderTablesAndAnalysis === 'function') renderTablesAndAnalysis(enriched, '', selYear);
    dirtyTabs['tab-analysis'] = false;
  }
  if (activeTabId === 'tab-kaizen' && dirtyTabs['tab-kaizen']) {
    if (typeof renderKaizenMenuTab === 'function') renderKaizenMenuTab();
    dirtyTabs['tab-kaizen'] = false;
  }
}
// === KẾT THÚC JS 15/35 ===


// ============================================================================
// === BẮT ĐẦU JS 16/35: CẬP NHẬT 5 THẺ KPI & GỌI BIỂU ĐỒ DASHBOARD          ===
// ============================================================================
function updateKpisAndDailyChart(enriched, enrichedMap, selMonthStr, selYear, ctMode, otCostMode) {
  const [dYear, dMonth] = selMonthStr.split('-').map(Number);
  const daysInMonth = new Date(dYear, dMonth, 0).getDate();
  const dailyLabels = [];
  const dailyLtsData = [];
  const dailySupData = [];
  const dailyTargetData = [];
  const dailyValidRows = [];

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
  const sumEffDirectHrsKpi = dailyValidRows.reduce((a, b) => a + (b.effDirectHrs || b.dHrs), 0);
  const sumAdmHrsKpi = dailyValidRows.reduce((a, b) => a + (b.admHrs || 0), 0);
  const sumOtHrsKpi = dailyValidRows.reduce((a, b) => a + (b.otHrs || 0), 0);
  const sumSupportHrsKpi = dailyValidRows.reduce((a, b) => a + b.sHrs, 0);

  const totalCostKpi = sumDirectCostKpi;
  const weightedLts = sumSalesKpi > 0 ? Number(((totalCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedSup = sumSalesKpi > 0 ? Number(((sumSupportCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedDir = sumSalesKpi > 0 ? Number(((sumDirectCostKpi / sumSalesKpi) * 100).toFixed(1)) : 0;
  const weightedEff = sumEffDirectHrsKpi > 0 ? Number(((sumStdHrsKpi / sumEffDirectHrsKpi) * 100).toFixed(1)) : 0;
  const monthTarget = Number(getRateAndTargetForDate(`${selMonthStr}-01`).target.toFixed(1));

  const diffVal = Number((weightedLts - monthTarget).toFixed(1));
  const diffHrs = Number((sumStdHrsKpi - sumEffDirectHrsKpi).toFixed(1));
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  setTxt('kpiTargetBadge', `Target TB: ${monthTarget.toFixed(1)}%`);
  setTxt('ringLtsTxt', `Tổng: $${totalCostKpi.toFixed(0)}`);
  setTxt('kpiLtsPct', `${weightedLts.toFixed(1)}%`);
  setTxt('kpiLtsDiff', `Lệch: ${diffVal > 0 ? '+' + diffVal.toFixed(1) : diffVal.toFixed(1)}%`);

  setTxt('kpiStdHoursBadge', `Chuẩn (${ctMode}): ${sumStdHrsKpi.toFixed(1)}h`);
  setTxt('ringEffTxt', `${weightedEff.toFixed(1)}%`);
  setTxt('kpiEffPct', `${weightedEff.toFixed(1)}%`);
  setTxt('kpiEffVariance', `Chênh: ${diffHrs > 0 ? '+' + diffHrs.toFixed(1) : diffHrs.toFixed(1)}h`);

  setTxt('kpiPeriodBadge', selMonthStr);
  setTxt('kpiTotalSales', `$${sumSalesKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kpiTotalQty', `${sumQtyKpi.toLocaleString()} pcs`);

  setTxt('kpiDirectPctBadge', `${weightedDir.toFixed(1)}% Sales`);
  setTxt('ringDirectTxt', `${weightedDir.toFixed(1)}%`);
  setTxt('kpiDirectCost', `$${sumDirectCostKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  const dirHrsLabel = (sumAdmHrsKpi > 0 || sumOtHrsKpi > 0)
    ? `HC: ${sumAdmHrsKpi.toFixed(0)}h | OT: ${sumOtHrsKpi.toFixed(0)}h`
    : `HC + OT: ${sumDirectHrsKpi.toFixed(1)}h`;
  setTxt('kpiDirectHours', dirHrsLabel);

  setTxt('kpiSupportPctBadge', `${weightedSup.toFixed(1)}% Sales`);
  setTxt('ringSupportTxt', `${weightedSup.toFixed(1)}%`);
  setTxt('kpiSupportCost', `$${sumSupportCostKpi.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
  setTxt('kpiSupportHours', `Rework (Bóc tách): ${sumSupportHrsKpi.toFixed(1)}h`);

  setTxt('lblTargetTop', `Target: ${monthTarget.toFixed(1)}%`);
  setTxt('lblCtModeTitle', ctMode);

  drawLine('chartDaily', dailyLabels.concat(['YTD']), dailyLtsData.concat([weightedLts]), dailyTargetData.concat([monthTarget]), dailySupData.concat([weightedSup]));

  // Đã sửa đúng 2 tham số (enriched, selYear) và bỏ gọi thừa renderMissingPriceAlerts()
  if (typeof renderWeeklyAndMonthlyCharts === 'function') {
    renderWeeklyAndMonthlyCharts(enriched, selYear);
  }
}
// === KẾT THÚC JS 16/35 ===


// ============================================================================
// === BẮT ĐẦU JS 17/35: PLUGIN HIGHLIGHT CHỦ NHẬT & NHÃN SỐ LIỆU CHART      ===
// ============================================================================
const sundayHighlightPlugin = {
  id: 'sundayHighlight',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!chartArea || !scales || !scales.x) return;
    const labels = chart.data.labels || Array.of();
    const isDark = document.body.classList.contains('dark-mode');

    ctx.save();
    labels.forEach((lbl, idx) => {
      if (!String(lbl).includes('(CN)')) return;
      const xCenter = scales.x.getPixelForTick(idx);
      const step = labels.length > 1
        ? Math.abs(scales.x.getPixelForTick(1) - scales.x.getPixelForTick(0))
        : 36;
      const bandW = Math.max(18, step * 0.82);

      ctx.fillStyle = isDark ? 'rgba(244, 63, 94, 0.14)' : 'rgba(244, 63, 94, 0.10)';
      ctx.fillRect(xCenter - bandW / 2, chartArea.top, bandW, chartArea.bottom - chartArea.top);
    });
    ctx.restore();
  }
};

const customValueLabelsPlugin = {
  id: 'customValueLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const isDark = document.body.classList.contains('dark-mode');
    ctx.save();
    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.textAlign = 'center';

    chart.data.datasets.forEach((ds, dsIdx) => {
      if (ds.label && ds.label.includes('Target')) return;
      const meta = chart.getDatasetMeta(dsIdx);
      if (meta.hidden) return;
      const isLine = ds.type === 'line' || chart.config.type === 'line';

      meta.data.forEach((el, idx) => {
        const val = ds.data[idx];
        if (val === null || val === undefined || val === 0) return;

        let txt = String(val);
        if (ds.label && ds.label.includes('%')) txt = val + '%';
        else if (ds.label && ds.label.includes('(h)')) txt = Math.round(val) + 'h';
        else if (ds.label && ds.label.includes('($)')) txt = val >= 1000 ? '$' + (val / 1000).toFixed(1) + 'k' : '$' + val;

        if (isLine) {
          const textW = ctx.measureText(txt).width;
          const padX = 4;
          const boxH = 14;
          const drawX = el.x;
          const drawY = el.y - 10;

          ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.82)' : 'rgba(255, 255, 255, 0.9)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(drawX - textW / 2 - padX, drawY - boxH + 3, textW + padX * 2, boxH, 4);
          else ctx.rect(drawX - textW / 2 - padX, drawY - boxH + 3, textW + padX * 2, boxH);
          ctx.fill();

          ctx.textBaseline = 'bottom';
          ctx.fillStyle = ds.borderColor || (isDark ? '#f8fafc' : '#0f172a');
          ctx.fillText(txt, drawX, drawY);
        } else {
          const barHeight = Math.abs(el.base - el.y);
          if (barHeight >= 18) {
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(txt, el.x, el.y + 5);
          } else {
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
            ctx.fillText(txt, el.x, el.y - 3);
          }
        }
      });
    });
    ctx.restore();
  }
};
// === KẾT THÚC JS 17/35 ===
// ============================================================================
// === BẮT ĐẦU JS 18/35: VẼ & CẬP NHẬT TẠI CHỖ BIỂU ĐỒ ĐƯỜNG (DAILY/W/M)     ===
// ============================================================================
function drawLine(canvasId, labels, actualData, targetData, supData) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;

  const isDark = document.body.classList.contains('dark-mode');
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const displayLabels = labels.map(lbl => {
    if (canvasId === 'chartDaily' && /^\d{2}$/.test(String(lbl))) {
      const iso = `${selMonthStr}-${lbl}`;
      if (typeof isSundayIsoDate === 'function' && isSundayIsoDate(iso)) return `${lbl}(CN)`;
    }
    return lbl;
  });

  const pointRadii = displayLabels.map(l => String(l).includes('(CN)') ? 6 : 4);
  const pointBorderColors = displayLabels.map(l => String(l).includes('(CN)') ? '#f43f5e' : '#10b981');

  if (charts[canvasId]) {
    const ch = charts[canvasId];
    ch.data.labels = displayLabels;
    ch.data.datasets[0].data = actualData;
    ch.data.datasets[0].pointRadius = pointRadii;
    ch.data.datasets[0].pointBorderColor = pointBorderColors;
    ch.data.datasets[1].data = targetData;
    ch.data.datasets[2].data = supData;
    ch.options.scales.y.ticks.color = tickColor;
    ch.options.scales.y.grid.color = gridColor;
    ch.options.scales.x.grid.color = gridColor;
    ch.options.plugins.legend.labels.color = tickColor;
    ch.update('none');
    return;
  }

  charts[canvasId] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: displayLabels,
      datasets: [
        {
          label: 'Labor / Sale (%)',
          data: actualData,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16,185,129,0.15)',
          borderWidth: 2.5,
          tension: 0.3,
          fill: true,
          pointRadius: pointRadii,
          pointBorderColor: pointBorderColors,
          pointBorderWidth: 2,
          pointHoverRadius: 7,
          spanGaps: false
        },
        {
          label: 'Target (%)',
          data: targetData,
          borderColor: '#ef4444',
          borderDash: new Array(5, 5),
          borderWidth: 1.8,
          pointRadius: 0,
          fill: false
        },
        {
          label: 'Rework / Sale (%)',
          data: supData,
          borderColor: '#ec4899',
          backgroundColor: 'rgba(236,72,153,0.1)',
          borderWidth: 1.8,
          tension: 0.3,
          pointRadius: 3,
          spanGaps: false
        }
      ]
    },
    plugins: [sundayHighlightPlugin, customValueLabelsPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { top: 24 } },
      onClick: (evt, elements) => {
        if (elements && elements.length > 0 && typeof handleChartPointClick === 'function') {
          const idx = elements[0].index;
          const cleanLbl = String(displayLabels[idx]).replace('(CN)', '');
          handleChartPointClick(canvasId, cleanLbl);
        }
      },
      plugins: { legend: { labels: { color: tickColor, font: { size: 11 } } } },
      scales: {
        x: {
          ticks: {
            color: (c) => String(c.tick?.label || '').includes('(CN)') ? '#f43f5e' : tickColor,
            font: (c) => ({ size: 10, weight: String(c.tick?.label || '').includes('(CN)') ? 'bold' : 'normal' })
          },
          grid: { color: gridColor }
        },
        y: { ticks: { color: tickColor, font: { size: 10 }, callback: v => v + '%' }, grid: { color: gridColor }, beginAtZero: true }
      }
    }
  });
}
// === KẾT THÚC JS 18/35 ===
// ============================================================================
// === BẮT ĐẦU JS 19/35: BIỂU ĐỒ TUẦN, THÁNG, TƯƠNG QUAN & HIỆU SUẤT         ===
// ============================================================================
function updateDualChart(canvasId, type, labels, datasets, yLeftCb, yRightCb, yRightColor) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;
  const isDark = document.body.classList.contains('dark-mode');
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  if (charts[canvasId]) {
    const ch = charts[canvasId];
    ch.data.labels = labels;
    datasets.forEach((ds, i) => { if (ch.data.datasets[i]) ch.data.datasets[i].data = ds.data; });
    ch.options.scales.y.ticks.color = tickColor;
    ch.options.scales.y.grid.color = gridColor;
    ch.options.scales.x.grid.color = gridColor;
    ch.options.plugins.legend.labels.color = tickColor;
    ch.update('none');
    return;
  }

  charts[canvasId] = new Chart(ctx, {
    type,
    data: { labels, datasets },
    plugins: [sundayHighlightPlugin, customValueLabelsPlugin],
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, layout: { padding: { top: 24 } },
      plugins: { legend: { labels: { color: tickColor, font: { size: 11 } } } },
      scales: {
        x: {
          ticks: {
            color: (c) => String(c.tick?.label || '').includes('(CN)') ? '#f43f5e' : tickColor,
            font: (c) => ({ size: 10, weight: String(c.tick?.label || '').includes('(CN)') ? 'bold' : 'normal' })
          },
          grid: { color: gridColor }
        },
        y: { position: 'left', ticks: { color: tickColor, font: { size: 10 }, callback: yLeftCb }, grid: { color: gridColor }, beginAtZero: true },
        y1: { position: 'right', ticks: { color: yRightColor, font: { size: 10 }, callback: yRightCb }, grid: { drawOnChartArea: false }, beginAtZero: true }
      }
    }
  });
}

function drawBottomTwoCharts(enriched) {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const mRows = enriched.filter(r => r.month === selMonthStr && isItemChecked(dayFilterState, r.date.slice(8, 10)) && (r.sales > 0 || r.dHrs > 0));
  const dayLabels = mRows.map(r => r.isSun ? `${r.date.slice(8, 10)}(CN)` : r.date.slice(8, 10));

  const validPairs = mRows.filter(r => r.sales > 0 && r.dCost > 0);
  const rVal = computePearsonCorr(validPairs.map(r => r.sales), validPairs.map(r => r.dCost));
  const badge = document.getElementById('lblCorrelationStat');
  if (badge) badge.textContent = `r = ${rVal.toFixed(2)}`;

  updateDualChart('chartCorrelation', 'bar', dayLabels, [
    { label: 'Doanh thu ($)', data: mRows.map(r => r.sales > 0 ? Number(r.sales.toFixed(1)) : null), backgroundColor: 'rgba(56,189,248,0.75)', borderColor: '#0284c7', borderRadius: 4, yAxisID: 'y' },
    { label: 'Chi phí NC ($)', data: mRows.map(r => r.dCost > 0 ? Number(r.dCost.toFixed(1)) : null), type: 'line', borderColor: '#f59e0b', backgroundColor: '#f59e0b', borderWidth: 2.2, tension: 0.3, pointRadius: 3.5, spanGaps: false, yAxisID: 'y1' }
  ], v => '$' + v.toLocaleString(), v => '$' + v.toLocaleString(), '#f59e0b');

  const validEff = mRows.filter(r => r.sales > 0 && r.dHrs > 0);
  const sumStd = validEff.reduce((a, b) => a + b.stdHrs, 0);
  const sumDir = validEff.reduce((a, b) => a + b.dHrs, 0);
  const effBadge = document.getElementById('lblAvgEffBadge');
  if (effBadge) effBadge.textContent = `Hiệu suất TB: ${sumDir > 0 ? ((sumStd / sumDir) * 100).toFixed(1) : '0.0'}%`;

  updateDualChart('chartEfficiency', 'bar', dayLabels, [
    { label: 'Giờ Chuẩn (h)', data: mRows.map(r => r.stdHrs > 0 ? Number(r.stdHrs.toFixed(1)) : null), backgroundColor: 'rgba(16,185,129,0.8)', borderColor: '#059669', borderRadius: 4, yAxisID: 'y' },
    { label: 'Giờ Thực Tế (h)', data: mRows.map(r => r.dHrs > 0 ? Number(r.dHrs.toFixed(1)) : null), backgroundColor: 'rgba(100,116,139,0.65)', borderColor: '#475569', borderRadius: 4, yAxisID: 'y' },
    { label: 'Hiệu suất (%)', data: mRows.map(r => (r.sales > 0 && r.effPct > 0) ? r.effPct : null), type: 'line', borderColor: '#a855f7', backgroundColor: '#a855f7', borderWidth: 2.2, tension: 0.3, pointRadius: 3.5, spanGaps: false, yAxisID: 'y1' }
  ], v => v + 'h', v => v + '%', '#a855f7');
}

function renderWeeklyAndMonthlyCharts(enriched, selYear) {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const weekMap = {};
  enriched.forEach(r => {
    if (r.sales <= 0 || !isItemChecked(weekFilterState, String(r.week))) return;
    if (!weekMap[r.week]) weekMap[r.week] = { sales: 0, dCost: 0, sCost: 0, targetSum: 0, cnt: 0 };
    weekMap[r.week].sales += r.sales;
    weekMap[r.week].dCost += r.dCost;
    weekMap[r.week].sCost += r.sCost;
    weekMap[r.week].targetSum += r.target;
    weekMap[r.week].cnt += 1;
  });

  const wKeys = Object.keys(weekMap).map(Number).sort((a, b) => a - b);
  drawLine('chartWeekly', wKeys.map(w => `W${w}`),
    wKeys.map(w => Number(((weekMap[w].dCost / weekMap[w].sales) * 100).toFixed(1))),
    wKeys.map(w => Number((weekMap[w].targetSum / weekMap[w].cnt).toFixed(1))),
    wKeys.map(w => Number(((weekMap[w].sCost / weekMap[w].sales) * 100).toFixed(1)))
  );

  const mLabels = [], mLts = [], mSup = [], mTgt = [];
  for (let m = 1; m <= 12; m++) {
    const mStr = String(m).padStart(2, '0');
    if (!isItemChecked(monthFilterState, mStr)) continue;
    const prefix = `${selYear}-${mStr}`;
    const mRows = enriched.filter(r => r.month === prefix && r.sales > 0);
    mLabels.push(`T${m}`);
    mTgt.push(Number(getRateAndTargetForDate(`${prefix}-01`).target.toFixed(1)));
    if (mRows.length > 0) {
      const s = mRows.reduce((a, b) => a + b.sales, 0);
      mLts.push(Number(((mRows.reduce((a, b) => a + b.dCost, 0) / s) * 100).toFixed(1)));
      mSup.push(Number(((mRows.reduce((a, b) => a + b.sCost, 0) / s) * 100).toFixed(1)));
    } else {
      mLts.push(null); mSup.push(null);
    }
  }
  drawLine('chartMonthly', mLabels, mLts, mTgt, mSup);
  drawBottomTwoCharts(enriched);
  renderDeepInsights(enriched, selMonthStr);
}
// === KẾT THÚC JS 19/35 ===
// ============================================================================
// === BẮT ĐẦU JS 20/35: TÍNH TOÁN PHÂN TÍCH CHUYÊN SÂU (ROOT CAUSE)          ===
// ============================================================================
function renderDeepInsights(enriched, selMonthStr) {
  const box = document.getElementById('deepInsightsBox');
  if (!box) return;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';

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

  const rate = monthRows[0].rate || 3.5;
  const target = monthRows[0].target || 7.5;
  const stdRatio = sumSales > 0 ? (sumStdCost / sumSales) * 100 : 0;
  const dirRatio = sumSales > 0 ? (sumDirCost / sumSales) * 100 : 0;
  const supRatio = sumSales > 0 ? (sumSupCost / sumSales) * 100 : 0;
  const actRatio = dirRatio;
  const effPct = sumDirHrs > 0 ? (sumStdHrs / sumDirHrs) * 100 : 0;

  const workedDays = monthRows.length;
  const remWorkDays = Math.max(0, 26 - workedDays);
  const forecastSales = sumSales + (sumSales / workedDays) * remWorkDays;
  const forecastCost = sumDirCost + (sumDirCost / workedDays) * remWorkDays;
  const forecastPct = forecastSales > 0 ? (forecastCost / forecastSales) * 100 : actRatio;

  latestInsightSnapshot = {
    selMonthStr, ctMode, otCostMode, rate, target, sumSales, sumQty, sumStdHrs, sumDirHrs, sumSupHrs,
    sumStdCost, sumSupCost, stdRatio, dirRatio, supRatio, actRatio, effPct, forecastPct, remWorkDays
  };

  let rootHtml = '';
  if (sumStdHrs <= 0) {
    rootHtml = `⚠️ Chưa khớp được dữ liệu <b>${ctMode}</b> cho mã hàng tháng này. Hãy nạp tab <b>Cycle time</b> trong Master Data.`;
  } else if (actRatio <= target) {
    rootHtml = `✅ <b>ĐANG ĐẠT TARGET (${actRatio.toFixed(1)}% ≤ ${target.toFixed(1)}%):</b> Định mức ${ctMode} chiếm <b>${stdRatio.toFixed(1)}%</b>, dư biên độ an toàn <b>${(target - actRatio).toFixed(1)}%</b> (Rework chiếm <b>${supRatio.toFixed(1)}%</b>).`;
  } else {
    const byLowPrice = Math.max(0, stdRatio - target);
    const byHighCost = Math.max(0, actRatio - Math.max(stdRatio, target));
    rootHtml = byLowPrice >= byHighCost
      ? `⚠️ <b>Không đạt chủ yếu do GIÁ BÁN THẤP / CT DÀI:</b> Riêng định mức ${ctMode} đã chiếm <b>${stdRatio.toFixed(1)}%</b> (vượt Target <b>+${byLowPrice.toFixed(1)}%</b>).`
      : `⚠️ <b>Không đạt chủ yếu do COST NHÂN CÔNG TĂNG (+${byHighCost.toFixed(1)}%):</b> Định mức ${ctMode} chỉ <b>${stdRatio.toFixed(1)}%</b>, hiệu suất đạt ${effPct.toFixed(1)}% (Rework chiếm <b>${supRatio.toFixed(1)}%</b>).`;
  }

  const probStatus = forecastPct <= target - 0.3
    ? `<span style="color:#10b981;font-weight:800;">KHẢ NĂNG ĐẠT CAO (90%)</span>`
    : (forecastPct <= target + 0.4 ? `<span style="color:#f59e0b;font-weight:800;">SÁT NGƯỠNG TARGET (55%)</span>` : `<span style="color:#ef4444;font-weight:800;">NGUY CƠ VƯỢT TARGET (20%)</span>`);

  const excessCost = sumDirCost - (target / 100) * sumSales;
  const actionHtml = excessCost <= 0
    ? `🎯 <b>Duy trì nhịp hiện tại:</b> Đang tiết kiệm <b>$${Math.abs(excessCost).toFixed(1)}</b> (~<b>${(Math.abs(excessCost) / rate).toFixed(1)}h</b> công) so với trần Target.`
    : `💡 Để về đúng <b>${target.toFixed(1)}%</b>, cần giảm <b>${(excessCost / rate).toFixed(1)}h</b> (~<b>${((excessCost / rate) / Math.max(1, remWorkDays)).toFixed(1)}h/ngày</b> còn lại) hoặc tăng <b>$${((sumDirCost / (target / 100)) - sumSales).toFixed(0)}</b> doanh thu.`;

  box.innerHTML = `
    <div class="insight-item" style="border-top: 3px solid #38bdf8;">
      <div class="insight-head"><span>🔬 1. Chẩn Đoán Gốc Rễ (${ctMode})</span><button type="button" class="btn-formula-link" onclick="openFormulaExplainModal()">📐 Cách tính</button></div>
      <div>${rootHtml}</div>
    </div>
    <div class="insight-item" style="border-top: 3px solid #a855f7;">
      <div class="insight-head"><span>🔮 2. Dự Báo Khả Năng Đạt Target</span><button type="button" class="btn-formula-link" onclick="openFormulaExplainModal()">📊 Chi tiết</button></div>
      <div><div>Trạng thái: ${probStatus}</div><div>Dự báo chốt tháng: <b>${forecastPct.toFixed(1)}%</b> (Target ${target.toFixed(1)}%) • Còn ~<b>${remWorkDays}</b> ngày công.</div></div>
    </div>
    <div class="insight-item" style="border-top: 3px solid #10b981;">
      <div class="insight-head"><span>🚀 3. Giải Pháp Hành Động Đạt Mục Tiêu</span><button type="button" class="btn-formula-link" onclick="jumpToAnalysisTab()">↗ Bảng phân tích</button></div>
      <div>${actionHtml}</div>
    </div>
  `;
}
// === KẾT THÚC JS 20/35 ===
// ============================================================================
// === BẮT ĐẦU JS 21/35: POPUP GIẢI THÍCH CÔNG THỨC CHI TIẾT                  ===
// ============================================================================
window.openFormulaExplainModal = function() {
  const s = latestInsightSnapshot;
  if (!s || !s.selMonthStr) return;

  const ctFormulaStr = s.ctMode === 'CT'
    ? `<code>Σ (Output × CT [phút/100pcs]) / 6000</code>`
    : `<code>Σ (Output × NET_CT [phút/1pc]) / 60</code>`;

  document.getElementById('modalTitle').textContent = `📐 Giải Thích Công Thức & Số Liệu Phân Tích (${s.selMonthStr})`;
  document.getElementById('modalSubtitle').textContent = `Chuẩn CT: ${s.ctMode} • Hệ số lương: ${s.otCostMode === 'OT_MULT' ? 'OT ×1.5 | CN ×2.0' : 'Đồng giá ×1.0'} • Target: ${s.target.toFixed(1)}%`;

  document.getElementById('modalBodyContent').innerHTML = `
    <div class="modal-kpi-strip">
      <div class="m-stat"><small>1. Định mức CT (${s.ctMode})</small><b style="color:#06b6d4">${s.stdRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>2. Tổng CP NC (HC+OT)</small><b style="color:#38bdf8">${s.dirRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>3. Rework (Bóc tách)</small><b style="color:#ec4899">${s.supRatio.toFixed(1)}%</b></div>
      <div class="m-stat"><small>4. Tỷ lệ Labor/Sale</small><b style="color:${s.actRatio <= s.target ? '#10b981' : '#ef4444'}">${s.actRatio.toFixed(1)}%</b></div>
    </div>
    <div class="table-scroll" style="max-height:360px;">
      <table class="styled-table">
        <thead><tr><th>Chỉ số phân tích</th><th>Công thức tính chuẩn</th><th>Con số thực tế kỳ này</th><th>Ý nghĩa quản trị</th></tr></thead>
        <tbody>
          <tr><td><b>Giờ Chuẩn (${s.ctMode})</b></td><td>${ctFormulaStr}</td><td><b>${s.sumStdHrs.toFixed(1)}h</b></td><td>Tổng giờ lý thuyết cần thiết để làm ra ${s.sumQty.toLocaleString()} pcs.</td></tr>
          <tr><td><b>Định mức Labor/Sale</b></td><td><code>(Giờ Chuẩn × Giá NC) / Sales</code></td><td><b>$${s.sumStdCost.toFixed(1)} / $${s.sumSales.toFixed(1)} = ${s.stdRatio.toFixed(1)}%</b></td><td>Nếu Std % &gt; Target (${s.target.toFixed(1)}%) → Do giá bán thấp / CT dài.</td></tr>
          <tr><td><b>Hiệu suất nhân công</b></td><td><code>(Giờ Chuẩn / Giờ HC+OT) × 100%</code></td><td><b>${s.sumStdHrs.toFixed(1)}h / ${s.sumDirHrs.toFixed(1)}h = ${s.effPct.toFixed(1)}%</b></td><td>Hiệu quả sử dụng tổng quỹ giờ Hành chính + OT thực tế.</td></tr>
          <tr><td><b>Thất thoát Rework</b></td><td><code>CP Rework / Sales</code></td><td><b>${s.sumSupHrs.toFixed(1)}h ($${s.sumSupCost.toFixed(1)}) = ${s.supRatio.toFixed(1)}%</b></td><td>Phần giờ bị tiêu tốn cho việc không ra Output.</td></tr>
          <tr><td><b>Dự báo cuối tháng</b></td><td><code>Tổng CP (HC+OT) lũy kế / Sales dự kiến</code></td><td><b>${s.forecastPct.toFixed(1)}%</b> (Còn ${s.remWorkDays} ngày)</td><td>Ước tính điểm chốt sổ cuối tháng theo nhịp độ hiện tại.</td></tr>
        </tbody>
      </table>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 21/35 ===
// ============================================================================
// === BẮT ĐẦU JS 22/35: BẢNG PHÂN TÍCH REWORK & BỘ LỌC TAB PHÂN TÍCH         ===
// ============================================================================
function renderTablesAndAnalysis(enriched, selSupDate, selYear) {
  const dFrom = document.getElementById('anaDateFrom')?.value || '';
  const dTo = document.getElementById('anaDateTo')?.value || '';
  const anaProj = document.getElementById('anaProjectFilter')?.value || 'ALL';
  const anaStat = document.getElementById('anaStatusFilter')?.value || 'ALL';
  const kw = (document.getElementById('anaSearchInput')?.value || '').trim().toLowerCase();
  const shiftHrs = parseFloat(document.getElementById('anaShiftHours')?.value) || 8;
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const hourMode = document.getElementById('dashHourMode')?.value || 'NET_TIME';
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';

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
      if (!tx.prodDate || !tx.prodDate.startsWith(String(selYear)) || tx.project !== anaProj) return;
      if (!projAgg[tx.prodDate]) projAgg[tx.prodDate] = { qty: 0, sales: 0, stdHrs: 0 };
      projAgg[tx.prodDate].qty += tx.qty;
      projAgg[tx.prodDate].sales += tx.sales;
      projAgg[tx.prodDate].stdHrs += calcPartStdHours(tx.partNumber, tx.qty, ctMode);
    });

    baseRows = Object.keys(projAgg).sort().map(d => {
      const { rate, target } = getRateAndTargetForDate(d);
      const q = projAgg[d].qty, s = projAgg[d].sales, stH = projAgg[d].stdHrs;
      const costInfo = calcLaborCostsForDate(d, rate, otCostMode, hourMode);
      const dH = costInfo.dHrs, sH = costInfo.sHrs, stC = stH * rate, dC = costInfo.dCost, sC = costInfo.sCost;
      return {
        date: d, month: d.slice(0, 7), week: getWeekNumber(d), qty: q, sales: s, stdHrs: stH,
        admHrs: costInfo.admH, otHrs: costInfo.otH, isSun: costInfo.isSun, dHrs: dH, sHrs: sH, rate,
        target: Number(target.toFixed(1)), stdCost: stC, dCost: dC, sCost: sC,
        ltsPct: s > 0 ? Number(((dC / s) * 100).toFixed(1)) : 0,
        stdLtsPct: s > 0 ? Number(((stC / s) * 100).toFixed(1)) : 0,
        supPct: s > 0 ? Number(((sC / s) * 100).toFixed(1)) : 0,
        dirPct: s > 0 ? Number(((dC / s) * 100).toFixed(1)) : 0,
        effPct: costInfo.effDirectHrs > 0 ? Number(((stH / costInfo.effDirectHrs) * 100).toFixed(1)) : 0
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

  const groupedSup = {};
  supportDetailsList.forEach(s => {
    if (!s.date.startsWith(String(selYear))) return;
    if (dFrom && s.date < dFrom) return;
    if (dTo && s.date > dTo) return;
    if (kw && !s.note.toLowerCase().includes(kw) && !s.type.toLowerCase().includes(kw)) return;

    const key = s.note || 'Không ghi chú';
    const { rate } = getRateAndTargetForDate(s.date);
    const rewMult = (otCostMode === 'OT_MULT' && isSundayIsoDate(s.date)) ? 2.0 : 1.0;
    if (!groupedSup[key]) groupedSup[key] = { type: s.type || 'Phát sinh', hours: 0, cost: 0, daysSet: new Set() };
    groupedSup[key].hours += s.hours;
    groupedSup[key].cost += s.hours * rate * rewMult;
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
          <td><b style="color:#38bdf8;">${(ops / selectedDayCount).toFixed(1)}</b> <small>OPs/d</small></td>
          <td>$${obj.cost.toFixed(1)}</td>
          <td><div style="display:flex;align-items:center;gap:6px;"><div style="width:42px;height:6px;background:rgba(148,163,184,0.2);border-radius:4px;overflow:hidden;"><div style="width:${pct.toFixed(0)}%;height:100%;background:#ec4899;"></div></div><span>${pct.toFixed(1)}%</span></div></td>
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
// === KẾT THÚC JS 22/35 ===
// ============================================================================
// === BẮT ĐẦU JS 23/35: BIỂU ĐỒ PARETO REWORK (CẬP NHẬT TẠI CHỖ)            ===
// ============================================================================
function drawSupportParetoChart(groupedEntries, totalActiveDays) {
  const ctx = document.getElementById('chartSupportPareto');
  if (!ctx || typeof Chart === 'undefined') return;

  const topItems = groupedEntries.slice(0, 7);
  const labels = topItems.map(([note]) => note.length > 20 ? note.slice(0, 20) + '…' : note);
  const hoursData = topItems.map(([, obj]) => Number(obj.hours.toFixed(1)));
  const daysData = topItems.map(([, obj]) => obj.daysSet.size);

  if (charts['chartSupportPareto']) {
    const ch = charts['chartSupportPareto'];
    ch.data.labels = labels;
    ch.data.datasets[0].data = hoursData;
    ch.data.datasets[1].data = daysData;
    ch.options.scales.y1.max = Math.max(1, totalActiveDays);
    ch.update('none');
    return;
  }

  const isDark = document.body.classList.contains('dark-mode');
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  charts['chartSupportPareto'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Tổng giờ (h)', data: hoursData, backgroundColor: 'rgba(236,72,153,0.75)', borderColor: '#db2777', borderRadius: 4, yAxisID: 'y' },
        { label: 'Số ngày lặp', data: daysData, type: 'line', borderColor: '#38bdf8', backgroundColor: '#38bdf8', borderWidth: 2.2, pointRadius: 4, yAxisID: 'y1' }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { labels: { color: tickColor, font: { size: 10.5 } } } },
      scales: {
        x: { ticks: { color: tickColor, font: { size: 9.5 } }, grid: { color: gridColor } },
        y: { position: 'left', ticks: { color: tickColor, font: { size: 10 }, callback: v => v + 'h' }, grid: { color: gridColor }, beginAtZero: true },
        y1: { position: 'right', max: Math.max(1, totalActiveDays), ticks: { color: '#38bdf8', font: { size: 10 }, stepSize: 1, callback: v => v + 'd' }, grid: { drawOnChartArea: false }, beginAtZero: true }
      }
    }
  });
}
// === KẾT THÚC JS 23/35 ===
// ============================================================================
// === BẮT ĐẦU JS 24/35: 4 THẺ PHÂN TÍCH & BẢNG TỔNG HỢP NGÀY                 ===
// ============================================================================
window.latestAnaRowsCache = window.latestAnaRowsCache || [];
window.latestSupEntriesCache = window.latestSupEntriesCache || [];

function renderAnalysisLowerTables(anaRows, kw, groupedEntries, sumH, sumCost, shiftHrs, anaProj, ctMode) {
  window.latestAnaRowsCache = anaRows;
  window.latestSupEntriesCache = groupedEntries;

  const salesDays = anaRows.filter(r => r.sales > 0);
  const passDays = salesDays.filter(r => r.ltsPct <= r.target);
  const passRate = salesDays.length > 0 ? ((passDays.length / salesDays.length) * 100).toFixed(1) : '0.0';

  const totSales = anaRows.reduce((a, b) => a + b.sales, 0);
  const totDirCost = anaRows.reduce((a, b) => a + b.dCost, 0);
  const totSupCost = anaRows.reduce((a, b) => a + b.sCost, 0);
  const totStdH = anaRows.reduce((a, b) => a + b.stdHrs, 0);
  const totDirH = anaRows.reduce((a, b) => a + b.dHrs, 0);
  const totSupH = anaRows.reduce((a, b) => a + b.sHrs, 0);

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('anaPassDaysVal', `${passDays.length} / ${salesDays.length} ngày`);
  setTxt('anaPassRateBadge', `${passRate}%`);
  setTxt('anaAvgLtsDesc', `${totSales > 0 ? ((totDirCost / totSales) * 100).toFixed(1) : '0.0'}%`);

  setTxt('anaSalesCostVal', `$${totSales.toLocaleString('en-US', { maximumFractionDigits: 0 })} / $${totDirCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}`);
  setTxt('anaNetMarginDesc', `Direct: ${totDirH.toFixed(0)}h • Sup: ${totSupH.toFixed(0)}h`);

  const diffH = totStdH - totDirH;
  setTxt('anaHoursDiffVal', `${totStdH.toFixed(1)}h / ${totDirH.toFixed(1)}h`);
  setTxt('anaEffAvgBadge', `Eff: ${totDirH > 0 ? ((totStdH / totDirH) * 100).toFixed(1) : '0.0'}%`);
  setTxt('anaHoursLostDesc', `${diffH >= 0 ? '+' : ''}${diffH.toFixed(1)}h`);

  setTxt('anaSupImpactVal', `${totSupH.toFixed(1)}h ($${totSupCost.toFixed(0)})`);
  setTxt('anaSupShareBadge', `${totSales > 0 ? ((totSupCost / totSales) * 100).toFixed(1) : '0.0'}% Sales`);
  setTxt('anaTopIssueDesc', groupedEntries.length > 0 ? `Cao nhất: ${groupedEntries[0][0].slice(0, 22)}` : 'Cao nhất: Chưa có');

  const tbodyAct = document.getElementById('tbodyActionPlan');
  const todayIso = new Date().toISOString().slice(0, 10);
  let overdueCount = 0;

  if (tbodyAct) {
    const filteredActs = actionPlans.filter(a => !kw || `${a.issue} ${a.action} ${a.pic}`.toLowerCase().includes(kw));
    tbodyAct.innerHTML = filteredActs.length ? filteredActs.map(a => {
      const isOverdue = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
      if (isOverdue) overdueCount++;
      const statusLabel = isOverdue ? '🚨 Quá hạn' : a.status;
      const statusColor = a.status === 'Hoàn thành' ? '#10b981' : (isOverdue ? '#ef4444' : '#f59e0b');
      const lastHist = (a.history && a.history.length > 0) ? a.history[a.history.length - 1] : 'Chưa có cập nhật';
      return `
        <tr>
          <td><b>${a.issue || '-'}</b></td><td>${a.action}</td><td>${a.pic || '-'}</td><td>${a.deadline || '-'}</td>
          <td><span style="color:${statusColor};font-weight:700;">${statusLabel}</span></td>
          <td style="font-size:11px;opacity:0.85;">${lastHist}</td>
          <td><div style="display:flex;gap:5px;"><button type="button" class="btn-mini" onclick="openActionEditorModal('${a.id}')">✏️ Sửa</button><button type="button" class="btn-del" onclick="deleteActionPlan('${a.id}')">✕</button></div></td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);">Chưa có Action Plan nào.</td></tr>`;
  }

  const ovBadge = document.getElementById('lblActionOverdueBadge');
  if (ovBadge) {
    ovBadge.style.display = overdueCount > 0 ? 'inline-block' : 'none';
    ovBadge.textContent = `${overdueCount} Quá hạn`;
  }

  const tbodyAna = document.getElementById('tbodyAnalysis');
  if (tbodyAna) {
    const validRows = anaRows.filter(r => r.sales > 0 || r.dHrs > 0 || r.sHrs > 0).slice().reverse();
    tbodyAna.innerHTML = validRows.length ? validRows.map(r => {
      const isOver = r.sales > 0 && r.ltsPct > r.target;
      const diag = r.sales <= 0 ? '<span style="opacity:0.6;">Chưa có Output</span>' : (isOver ? '<span style="color:#ef4444;font-weight:700;">🚨 Vượt Target</span>' : '<span style="color:#10b981;font-weight:700;">✅ Đạt chuẩn</span>');
      return `
        <tr onclick="handleChartPointClick('chartDaily', '${r.date.slice(8, 10)}')" style="cursor:pointer;">
          <td><b>${r.date}${r.isSun ? ' <small style="color:#ec4899;">(CN)</small>' : ''}</b></td>
          <td>W${r.week}</td><td>${r.qty.toLocaleString()}</td><td>$${r.sales.toFixed(1)}</td><td>${r.stdHrs.toFixed(1)}h</td><td>${r.dHrs.toFixed(1)}h</td>
          <td><b>${r.effPct.toFixed(1)}%</b></td><td>${r.sHrs.toFixed(1)}h</td><td>$${r.rate.toFixed(2)}</td><td>$${r.dCost.toFixed(1)}</td><td>$${r.sCost.toFixed(1)}</td>
          <td>${r.dirPct.toFixed(1)}%</td><td>${r.supPct.toFixed(1)}%</td>
          <td style="color:${isOver ? '#ef4444' : '#10b981'};font-weight:800;">${r.ltsPct.toFixed(1)}%</td>
          <td>${r.target.toFixed(1)}%</td><td>${diag}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="16" style="text-align:center;color:var(--text-muted);">Không có dữ liệu trong khoảng ngày đã lọc.</td></tr>`;
  }
}
// === KẾT THÚC JS 24/35 ===



// ============================================================================
// === BẮT ĐẦU JS 25/35: POPUP CHI TIẾT KHI BẤM VÀO 4 PANEL PHÂN TÍCH         ===
// ============================================================================
window.openAnalysisPanelDetail = function(panelType) {
  const rows = latestAnaRowsCache.filter(r => r.sales > 0 || r.dHrs > 0 || r.sHrs > 0);
  const titles = {
    TARGET_DAYS: '📅 Chi Tiết Ngày Đạt & Vượt Target Labor to Sale',
    SALES_COST: '💰 Chi Tiết Doanh Thu & Chi Phí Nhân Công Theo Ngày',
    STD_VS_DIR: '⏱️ So Sánh Giờ Chuẩn (CT) vs Giờ Thực Tế (HC + OT)',
    SUPPORT_REWORK: '🛠️ Chi Tiết Hạng Mục Giờ Hỗ Trợ / Rework'
  };

  document.getElementById('modalTitle').textContent = titles[panelType] || 'Chi tiết phân tích';
  document.getElementById('modalSubtitle').textContent = `Tổng hợp theo bộ lọc hiện tại (${rows.length} ngày hoạt động)`;

  if (panelType === 'SUPPORT_REWORK') {
    document.getElementById('modalBodyContent').innerHTML = `
      <div class="table-scroll" style="max-height:360px;">
        <table class="styled-table">
          <thead><tr><th>Phân loại</th><th>Ghi chú chi tiết</th><th>Số ngày lặp</th><th>Tổng giờ</th><th>Chi phí ($)</th></tr></thead>
          <tbody>
            ${latestSupEntriesCache.map(([note, obj]) => `
              <tr><td>${obj.type}</td><td><b>${note}</b></td><td>${obj.daysSet.size} ngày</td><td><b>${obj.hours.toFixed(1)}h</b></td><td>$${obj.cost.toFixed(1)}</td></tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else {
    document.getElementById('modalBodyContent').innerHTML = `
      <div class="table-scroll" style="max-height:360px;">
        <table class="styled-table">
          <thead><tr><th>Ngày</th><th>Sales ($)</th><th>Giờ Chuẩn</th><th>Giờ Thực Tế</th><th>Hiệu Suất</th><th>CP Direct ($)</th><th>Labor/Sale</th><th>Target</th></tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><b>${r.date}</b></td><td>$${r.sales.toFixed(1)}</td><td>${r.stdHrs.toFixed(1)}h</td><td>${r.dHrs.toFixed(1)}h</td>
                <td><b>${r.effPct.toFixed(1)}%</b></td><td>$${r.dCost.toFixed(1)}</td>
                <td style="color:${r.ltsPct <= r.target ? '#10b981' : '#ef4444'};font-weight:700;">${r.ltsPct.toFixed(1)}%</td>
                <td>${r.target.toFixed(1)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }
  document.getElementById('drillModal')?.classList.add('open');
};
// === KẾT THÚC JS 25/35 ===
// ============================================================================
// === BẮT ĐẦU JS 26/35: XUẤT BÁO CÁO EXCEL TOÀN BỘ DATABASE PHÂN TÍCH        ===
// ============================================================================
function bindExportExcelEvent() {
  document.getElementById('btnExportExcel')?.addEventListener('click', () => {
    if (typeof XLSX === 'undefined') return alert('Thư viện xuất Excel chưa tải xong!');
    if (!latestAnaRowsCache || latestAnaRowsCache.length === 0) return alert('Chưa có dữ liệu để xuất Excel!');

    const wb = XLSX.utils.book_new();
    const dailySheetData = [
      ['Ngay_SX', 'Tuan', 'Output_Pcs', 'Sales_USD', 'Gio_Chuan_h', 'Gio_HC_h', 'Gio_OT_h', 'Tong_Gio_Direct_h', 'Hieu_Suat_Pct', 'Gio_Rework_h', 'Gia_NC_USD', 'CP_Direct_USD', 'CP_Rework_USD', 'Labor_Sale_Pct', 'Target_Pct'],
      ...latestAnaRowsCache.map(r => [
        r.date, r.week, r.qty, Number(r.sales.toFixed(2)), Number(r.stdHrs.toFixed(2)),
        Number((r.admHrs || 0).toFixed(2)), Number((r.otHrs || 0).toFixed(2)), Number(r.dHrs.toFixed(2)),
        r.effPct, Number(r.sHrs.toFixed(2)), r.rate, Number(r.dCost.toFixed(2)), Number(r.sCost.toFixed(2)),
        r.ltsPct, r.target
      ])
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dailySheetData), 'Phan_Tich_Ngay');

    const rewSheetData = [
      ['Phan_Loai', 'Ghi_Chu_Chi_Tiet', 'So_Ngay_Lap', 'Tong_Gio_h', 'Chi_Phi_USD'],
      ...latestSupEntriesCache.map(([note, obj]) => [obj.type, note, obj.daysSet.size, Number(obj.hours.toFixed(2)), Number(obj.cost.toFixed(2))])
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rewSheetData), 'Chi_Tiet_Rework');

    XLSX.writeFile(wb, `Bao_Cao_Labor_To_Sale_${new Date().toISOString().slice(0, 10)}.xlsx`);
  });
}
// === KẾT THÚC JS 26/35 ===
// ============================================================================
// === BẮT ĐẦU JS 27/35: MÔ PHỎNG KỊCH BẢN "WHAT-IF" TRÊN TAB KAIZEN          ===
// ============================================================================
window.runWhatIfSimulation = function() {
  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const mRows = latestEnrichedCache.filter(r => r.month === selMonthStr && r.sales > 0);

  const baseSales = mRows.reduce((a, b) => a + b.sales, 0);
  const baseQty = mRows.reduce((a, b) => a + b.qty, 0);
  const baseDirCost = mRows.reduce((a, b) => a + b.dCost, 0);
  const baseSupCost = mRows.reduce((a, b) => a + b.sCost, 0);
  const rate = mRows.length ? mRows[0].rate : 3.5;
  const target = mRows.length ? mRows[0].target : 7.5;
  const activeDays = Math.max(1, mRows.length);

  const baseLts = baseSales > 0 ? (baseDirCost / baseSales) * 100 : 0;
  const baseBadge = document.getElementById('simBaseInfoBadge');
  if (baseBadge) baseBadge.textContent = `Dữ liệu gốc (${selMonthStr}): ${baseLts.toFixed(1)}% (Target ${target.toFixed(1)}%)`;

  const cutSupPct = parseFloat(document.getElementById('simCutSupPct')?.value || '0');
  const cutDirOps = parseFloat(document.getElementById('simCutDirOps')?.value || '0');
  const boostSalesPct = parseFloat(document.getElementById('simBoostSalesPct')?.value || '0');
  const extraPcs = parseFloat(document.getElementById('simExtraPcs')?.value || '0');

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('lblSimCutSup', `${cutSupPct}%`);
  setTxt('lblSimCutDirOps', `${cutDirOps} OPs`);
  setTxt('lblSimBoostSales', `+${boostSalesPct}%`);

  const savedSupDollar = baseSupCost * (cutSupPct / 100);
  const savedDirDollar = cutDirOps * 8 * activeDays * rate;
  const simCost = Math.max(0, baseDirCost - savedSupDollar - savedDirDollar);

  const avgUnitPrice = baseQty > 0 ? (baseSales / baseQty) : 0;
  const simSales = baseSales * (1 + boostSalesPct / 100) + (extraPcs * avgUnitPrice);
  const simLts = simSales > 0 ? (simCost / simSales) * 100 : 0;

  setTxt('simActualPct', `${baseLts.toFixed(1)}%`);
  setTxt('simResultPct', `${simLts.toFixed(1)}%`);

  const pill = document.getElementById('simStatusPill');
  if (pill) {
    const pass = simLts <= target;
    pill.textContent = pass ? '✅ Đạt Target' : `⚠️ Còn vượt ${(simLts - target).toFixed(1)}%`;
    pill.style.background = pass ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)';
    pill.style.color = pass ? '#10b981' : '#ef4444';
  }

  const netBenefit = (baseDirCost - simCost) + ((simSales - baseSales) * (target / 100));
  setTxt('simSavedDollar', `$${netBenefit.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);

  const ansBox = document.getElementById('simAnswerBox');
  if (ansBox) {
    ansBox.innerHTML = `
      • <b>Chi phí giả định:</b> $${simCost.toLocaleString('en-US', { maximumFractionDigits: 0 })} (Tiết kiệm trực tiếp <b>$${(savedSupDollar + savedDirDollar).toFixed(0)}</b> từ cắt giảm Rework & OPs).<br>
      • <b>Doanh thu giả định:</b> $${simSales.toLocaleString('en-US', { maximumFractionDigits: 0 })} → Tỷ lệ Labor/Sale giảm từ <b>${baseLts.toFixed(1)}%</b> xuống <b>${simLts.toFixed(1)}%</b>.
    `;
  }
};

window.applyWhatIfPreset = function(mode) {
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  if (mode === 'RESET') {
    setVal('simCutSupPct', 0); setVal('simCutDirOps', 0); setVal('simBoostSalesPct', 0); setVal('simExtraPcs', 0);
  } else if (mode === 'NO_REWORK') {
    setVal('simCutSupPct', 100);
  } else if (mode === 'AUTO_TARGET') {
    setVal('simCutSupPct', 50); setVal('simCutDirOps', 2); setVal('simBoostSalesPct', 5);
  }
  runWhatIfSimulation();
};
// === KẾT THÚC JS 27/35 ===
// ============================================================================
// === BẮT ĐẦU JS 28/35: XẾP HẠNG PARETO TOP 10 MÃ HÀNG CHIẾM CHI PHÍ CAO NHẤT ===
// ============================================================================
window.renderParetoTopParts = function() {
  const tbody = document.getElementById('tbodyParetoParts');
  if (!tbody) return;

  const selMonthStr = document.getElementById('dashMonth')?.value || new Date().toISOString().slice(0, 7);
  const ctMode = document.getElementById('dashCtMode')?.value || 'NET_CT';
  const sortBy = document.getElementById('paretoSortBy')?.value || 'COST';
  const { rate } = getRateAndTargetForDate(`${selMonthStr}-01`);

  const partAgg = {};
  const txValues = Object.values(outputHistoryMap);
  for (let i = 0; i < txValues.length; i++) {
    const tx = txValues[i];
    if (!tx.prodDate || !tx.prodDate.startsWith(selMonthStr)) continue;
    const pn = cleanKey(tx.partNumber);
    if (!pn) continue;
    if (!partAgg[pn]) {
      partAgg[pn] = { pn, project: tx.project || 'Khác', qty: 0, sales: 0, stdHrs: 0 };
    }
    partAgg[pn].qty += tx.qty;
    partAgg[pn].sales += tx.sales;
    partAgg[pn].stdHrs += calcPartStdHours(pn, tx.qty, ctMode);
  }

  let totalAllStdCost = 0;
  const list = Object.values(partAgg).map(p => {
    const rec = findCycleTimeRecord(p.pn);
    const stdCost = p.stdHrs * rate;
    totalAllStdCost += stdCost;
    const ratioPct = p.sales > 0 ? (stdCost / p.sales) * 100 : 0;
    const ctSec = rec ? (rec.ct * 0.6) : 0;
    return { ...p, stdCost, ratioPct, ctSec };
  });

  list.sort((a, b) => sortBy === 'RATIO' ? (b.ratioPct - a.ratioPct) : (b.stdCost - a.stdCost));

  const top10 = list.slice(0, 10);
  const top10Cost = top10.reduce((a, b) => a + b.stdCost, 0);
  const topShare = totalAllStdCost > 0 ? ((top10Cost / totalAllStdCost) * 100).toFixed(1) : '0.0';

  const shareBadge = document.getElementById('lblParetoTopShare');
  if (shareBadge) shareBadge.textContent = `Top 10 chiếm ${topShare}% tổng chi phí chuẩn`;

  tbody.innerHTML = top10.length ? top10.map((p, idx) => {
    const share = totalAllStdCost > 0 ? ((p.stdCost / totalAllStdCost) * 100).toFixed(1) : '0.0';
    return `
      <tr>
        <td><b>#${idx + 1}</b></td>
        <td>${p.project}</td>
        <td><b style="color:#38bdf8;">${p.pn}</b></td>
        <td>${p.qty.toLocaleString()}</td>
        <td>$${p.sales.toFixed(1)}</td>
        <td>${p.ctSec.toFixed(1)}s</td>
        <td>${p.stdHrs.toFixed(1)}h</td>
        <td><b>$${p.stdCost.toFixed(1)}</b></td>
        <td style="font-weight:700;color:${p.ratioPct > 8 ? '#ef4444' : '#10b981'};">${p.ratioPct.toFixed(1)}%</td>
        <td>${share}%</td>
        <td><button type="button" class="btn-mini btn-accent" onclick="openActionEditorModal(null, 'Tối ưu CT mã ${p.pn}')">+ Kaizen</button></td>
      </tr>
    `;
  }).join('') : `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);">Chưa có dữ liệu mã hàng trong tháng ${selMonthStr}.</td></tr>`;
};
// === KẾT THÚC JS 28/35 ===
// ============================================================================
// === BẮT ĐẦU JS 29/35: SỔ TAY KAIZEN & BÁO CÁO HÀNH ĐỘNG                    ===
// ============================================================================
window.renderKaizenMenuTab = function() {
  runWhatIfSimulation();
  renderParetoTopParts();

  const tbody = document.getElementById('tbodyKaizenFull');
  if (!tbody) return;

  const catFilter = document.getElementById('kzCatFilter')?.value || 'ALL';
  const statFilter = document.getElementById('kzStatusFilter')?.value || 'ALL';
  const kw = (document.getElementById('kzSearchInput')?.value || '').trim().toLowerCase();
  const todayIso = new Date().toISOString().slice(0, 10);

  let doneCnt = 0, inProgCnt = 0, overdueCnt = 0, totalSavedHrs = 0;

  actionPlans.forEach(a => {
    const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
    if (a.status === 'Hoàn thành') doneCnt++;
    else inProgCnt++;
    if (isOver) overdueCnt++;
    totalSavedHrs += Number(a.savedHrsMonth || 0);
  });

  const totCnt = actionPlans.length;
  const donePct = totCnt > 0 ? ((doneCnt / totCnt) * 100).toFixed(1) : '0.0';
  const savedCostMonth = totalSavedHrs * 3.5;
  const savedOps = totalSavedHrs / 208;

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('kzTotalCount', String(totCnt));
  setTxt('kzDoneRatio', `Hoàn thành: ${doneCnt} (${donePct}%)`);
  setTxt('kzTotalSavedCost', `$${savedCostMonth.toFixed(1)}`);
  setTxt('kzSavedHours', `${totalSavedHrs.toFixed(1)} giờ/tháng`);
  setTxt('kzTotalSavedOps', `${savedOps.toFixed(1)} OPs`);
  setTxt('kzInProgressCount', String(inProgCnt));
  setTxt('kzOverdueCount', `Quá hạn: ${overdueCnt}`);

  const filtered = actionPlans.filter(a => {
    const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
    const effStatus = isOver ? 'Quá hạn' : a.status;
    if (catFilter !== 'ALL' && (a.category || '') !== catFilter) return false;
    if (statFilter !== 'ALL' && effStatus !== statFilter) return false;
    if (kw && !`${a.id} ${a.issue} ${a.action} ${a.pic}`.toLowerCase().includes(kw)) return false;
    return true;
  });

  tbody.innerHTML = filtered.length ? filtered.map(a => {
    const isOver = a.status !== 'Hoàn thành' && a.deadline && a.deadline < todayIso;
    const statusLabel = isOver ? '🚨 Quá hạn' : a.status;
    const statusColor = a.status === 'Hoàn thành' ? '#10b981' : (isOver ? '#ef4444' : '#f59e0b');
    const savedUsd = (Number(a.savedHrsMonth || 0) * 3.5).toFixed(1);
    const lastLog = (a.history && a.history.length > 0) ? a.history[a.history.length - 1] : 'Khởi tạo';

    return `
      <tr>
        <td><b>${a.id}</b></td>
        <td><span style="font-size:11px;">${a.category || 'Tối ưu vận hành / Khác'}</span></td>
        <td><b>${a.issue || '-'}</b></td>
        <td>${a.action}</td>
        <td>${a.beforeAfter || '-'}</td>
        <td><b style="color:#10b981;">$${savedUsd}</b> <small>(${Number(a.savedHrsMonth || 0)}h)</small></td>
        <td>${a.pic || '-'}</td>
        <td>${a.deadline || '-'}</td>
        <td><span style="color:${statusColor};font-weight:700;">${statusLabel}</span></td>
        <td style="font-size:11px;opacity:0.85;">${lastLog}</td>
        <td>
          <div style="display:flex;gap:5px;">
            <button type="button" class="btn-mini btn-accent" onclick="openActionEditorModal('${a.id}')">✏️ Cập nhật</button>
            <button type="button" class="btn-del" onclick="deleteActionPlan('${a.id}')">✕</button>
          </div>
        </td>
      </tr>
    `;
  }).join('') : `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);">Không có sáng kiến cải tiến nào phù hợp.</td></tr>`;
};
// === KẾT THÚC JS 29/35 ===
// ============================================================================
// === BẮT ĐẦU JS 30/35: THÊM, SỬA, XÓA ACTION PLAN & XUẤT EXCEL KAIZEN       ===
// ============================================================================
window.openActionEditorModal = function(actionId, defaultIssue = '') {
  const existing = actionId ? actionPlans.find(x => x.id === actionId) : null;
  document.getElementById('modalTitle').textContent = existing ? `✏️ Cập Nhật Hành Động (${existing.id})` : '🚀 Ghi Nhận Hành Động Cải Tiến Mới';
  document.getElementById('modalSubtitle').textContent = 'Lưu trữ lịch sử tiến độ và đồng bộ trực tiếp lên Google Sheet';

  document.getElementById('modalBodyContent').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="form-group">
        <label>Nhóm cải tiến:</label>
        <select id="edActCat">
          <option value="Jig / Auto / Layout" ${existing?.category === 'Jig / Auto / Layout' ? 'selected' : ''}>⚙️ Jig / Auto / Layout</option>
          <option value="Cắt giảm Rework / Support" ${existing?.category === 'Cắt giảm Rework / Support' ? 'selected' : ''}>🛠️ Cắt giảm Rework / Support</option>
          <option value="Cân bằng chuyền / Tăng UPH" ${existing?.category === 'Cân bằng chuyền / Tăng UPH' ? 'selected' : ''}>⚡ Cân bằng chuyền / Tăng UPH</option>
          <option value="Tối ưu vận hành / Khác" ${existing?.category === 'Tối ưu vận hành / Khác' ? 'selected' : ''}>📌 Tối ưu vận hành / Khác</option>
        </select>
      </div>
      <div class="form-group">
        <label>Trạng thái:</label>
        <select id="edActStatus">
          <option value="Mới tạo" ${existing?.status === 'Mới tạo' ? 'selected' : ''}>🆕 Mới tạo</option>
          <option value="Đang thực hiện" ${!existing || existing?.status === 'Đang thực hiện' ? 'selected' : ''}>⏳ Đang thực hiện</option>
          <option value="Hoàn thành" ${existing?.status === 'Hoàn thành' ? 'selected' : ''}>✅ Hoàn thành</option>
        </select>
      </div>
      <div class="form-group">
        <label>Vấn đề / Hạng mục gốc:</label>
        <input type="text" id="edActIssue" value="${existing ? existing.issue : defaultIssue}" placeholder="VD: Cà keo JK/JX...">
      </div>
      <div class="form-group">
        <label>Người phụ trách (PIC):</label>
        <input type="text" id="edActPic" value="${existing ? existing.pic : ''}" placeholder="VD: Nguyễn Văn A (IE)">
      </div>
      <div class="form-group" style="grid-column:1 / -1;">
        <label>Hành động khắc phục / Giải pháp cải tiến:</label>
        <input type="text" id="edActAction" value="${existing ? existing.action : ''}" placeholder="Mô tả cụ thể giải pháp...">
      </div>
      <div class="form-group">
        <label>Before → After:</label>
        <input type="text" id="edActBA" value="${existing ? (existing.beforeAfter || '') : ''}" placeholder="VD: 4 OPs → 2 OPs">
      </div>
      <div class="form-group">
        <label>Giờ tiết kiệm dự kiến / tháng (h):</label>
        <input type="number" id="edActSavedHrs" value="${existing ? (existing.savedHrsMonth || 0) : 0}" step="1">
      </div>
      <div class="form-group">
        <label>Hạn hoàn thành (Due Date):</label>
        <input type="date" id="edActDue" value="${existing ? (existing.deadline || '') : new Date().toISOString().slice(0, 10)}">
      </div>
      <div class="form-group">
        <label>Ghi chú tiến độ mới:</label>
        <input type="text" id="edActNote" placeholder="Nhập cập nhật tiến độ hôm nay...">
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
      <button type="button" class="btn-mini" onclick="closeDrillModal()">Hủy</button>
      <button type="button" class="btn-mini btn-accent" onclick="saveActionFromModal('${existing ? existing.id : ''}')">💾 Lưu Hành Động</button>
    </div>
  `;
  document.getElementById('drillModal')?.classList.add('open');
};

window.saveActionFromModal = function(existingId) {
  const cat = document.getElementById('edActCat')?.value || 'Tối ưu vận hành / Khác';
  const status = document.getElementById('edActStatus')?.value || 'Đang thực hiện';
  const issue = document.getElementById('edActIssue')?.value.trim() || '';
  const pic = document.getElementById('edActPic')?.value.trim() || '';
  const action = document.getElementById('edActAction')?.value.trim() || '';
  const beforeAfter = document.getElementById('edActBA')?.value.trim() || '';
  const savedHrsMonth = parseFloat(document.getElementById('edActSavedHrs')?.value || '0') || 0;
  const deadline = document.getElementById('edActDue')?.value || '';
  const note = document.getElementById('edActNote')?.value.trim() || '';

  if (!action) return alert('⚠️ Vui lòng nhập nội dung Hành động khắc phục!');

  const nowTag = `${new Date().toISOString().slice(0, 10)}: ${note || status}`;
  if (existingId) {
    const item = actionPlans.find(x => x.id === existingId);
    if (item) {
      item.category = cat; item.status = status; item.issue = issue; item.pic = pic;
      item.action = action; item.beforeAfter = beforeAfter; item.savedHrsMonth = savedHrsMonth; item.deadline = deadline;
      if (!Array.isArray(item.history)) item.history = [];
      item.history.push(nowTag);
    }
  } else {
    const newId = 'KZ-' + String(actionPlans.length + 1).padStart(4, '0');
    actionPlans.push({
      id: newId, category: cat, issue, action, beforeAfter, savedHrsMonth, deadline, pic, status,
      history: [nowTag]
    });
  }

  closeDrillModal();
  saveActionsLocalAndCloud();
  refreshAllUI(true);
};

window.deleteActionPlan = function(id) {
  if (!confirm(`Xóa hành động "${id}"?`)) return;
  actionPlans = actionPlans.filter(x => x.id !== id);
  saveActionsLocalAndCloud();
  refreshAllUI(true);
};

window.saveActionsLocalAndCloud = async function() {
  if (!appConfig.urlGas) return;
  try {
    await fetch(appConfig.urlGas, {
      method: 'POST',
      body: JSON.stringify({ actionPlans: actionPlans })
    });
  } catch (e) {
    console.error('Lỗi lưu Action Plan:', e);
  }
};

window.exportKaizenReportExcel = function() {
  if (typeof XLSX === 'undefined') return alert('Thư viện Excel chưa tải xong!');
  const wsData = [
    ['Ma_KZ', 'Nhom_Cai_Tien', 'Van_De_Goc', 'Hanh_Dong', 'Before_After', 'Tiet_Kiem_Gio_Thang', 'PIC', 'Due_Date', 'Trang_Thai'],
    ...actionPlans.map(a => [a.id, a.category, a.issue, a.action, a.beforeAfter, a.savedHrsMonth, a.pic, a.deadline, a.status])
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'Kaizen_Action_Plan');
  XLSX.writeFile(wb, `Bao_Cao_Kaizen_${new Date().toISOString().slice(0, 10)}.xlsx`);
};

function bindActionSyncButton() {
  document.getElementById('btnSyncActionsToGS')?.addEventListener('click', () => {
    saveActionsLocalAndCloud();
    alert('✅ Đã đồng bộ danh sách Action Plan lên Google Sheet!');
  });
}
// === KẾT THÚC JS 30/35 ===
// ============================================================================
// === BẮT ĐẦU JS 31/35: QUÉT & CẢNH BÁO MÃ HÀNG THIẾU ĐƠN GIÁ                ===
// ============================================================================
function getMissingPricePartsList() {
  const missingMap = {};
  const txValues = Object.values(outputHistoryMap);

  for (let i = 0; i < txValues.length; i++) {
    const tx = txValues[i];
    const pn = cleanKey(tx.partNumber);
    if (!pn) continue;

    const masterPr = Number(masterDB.prices[pn] || 0);
    const txPr = Number(tx.unitPrice || 0);

    if (txPr <= 0 && masterPr > 0) {
      tx.unitPrice = masterPr;
      tx.sales = Number((tx.qty * masterPr).toFixed(4));
      continue;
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
  }

  return Object.values(missingMap).sort((a, b) => b.totalQty - a.totalQty);
}

window.renderMissingPriceAlerts = function() {
  const allMissing = getMissingPricePartsList();
  const count = allMissing.length;

  const navImportBtn = document.querySelector('.nav-btn[data-tab="tab-data"]');
  if (navImportBtn) {
    let badge = navImportBtn.querySelector('.nav-warn-badge');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-warn-badge';
        badge.style.cssText = 'background:#ef4444;color:#fff;font-size:10px;font-weight:800;padding:2px 6px;border-radius:10px;margin-left:6px;vertical-align:middle;box-shadow:0 0 8px rgba(239,68,68,0.6);';
        navImportBtn.appendChild(badge);
      }
      badge.textContent = `⚠️ ${count}`;
    } else if (badge) {
      badge.remove();
    }
  }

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
            style="width: 130px; padding: 5px 8px; border-radius: 6px; border: 1px solid #38bdf8; background: var(--input-bg); color: var(--text-color); font-weight: 700;">
        </td>
        <td>
          <div style="display: flex; gap: 6px;">
            <button type="button" class="btn-mini btn-accent" onclick="saveSingleMissingPrice('${item.pn}')">💾 Lưu giá</button>
            <button type="button" class="btn-del" onclick="deleteMissingPricePart('${item.pn}')">🗑️ Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
};
// === KẾT THÚC JS 31/35 ===
// ============================================================================
// === BẮT ĐẦU JS 32/35: LƯU GIÁ MỚI, XÓA MÃ THIẾU GIÁ & XUẤT EXCEL           ===
// ============================================================================
window.saveSingleMissingPrice = async function(pn) {
  const safeId = pn.replace(/[^a-zA-Z0-9]/g, '_');
  const inp = document.getElementById(`inpPrice_${safeId}`);
  const newPrice = parseFloat(String(inp?.value || '0').replace(',', '.'));

  if (!newPrice || newPrice <= 0) {
    alert(`⚠️ Vui lòng nhập đơn giá hợp lệ (> 0) cho mã ${pn}!`);
    inp?.focus();
    return;
  }

  masterDB.prices[pn] = newPrice;
  masterDB.rawArrays.prices = Object.entries(masterDB.prices).map(([k, v]) => [k, v]);

  let updatedRowsCount = 0;
  Object.values(outputHistoryMap).forEach(tx => {
    if (cleanKey(tx.partNumber) === pn) {
      tx.unitPrice = newPrice;
      tx.sales = Number((tx.qty * newPrice).toFixed(4));
      updatedRowsCount++;
    }
  });

  refreshAllUI(true);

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
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'Missing_Prices');
  XLSX.writeFile(wb, `Danh_Sach_Ma_Thieu_Gia_${new Date().toISOString().slice(0, 10)}.xlsx`);
};
// === KẾT THÚC JS 32/35 ===
// ============================================================================
// === BẮT ĐẦU JS 33/35: NHÂN SỰ CÔNG ĐOẠN - BỘ LỌC & HÀM TÍNH GIỜ / CHI PHÍ  ===
// ============================================================================
window.laborStageList = window.laborStageList || [];

window.resetHrStageFilter = function() {
  ['hrDateFrom', 'hrDateTo', 'hrSearchInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const stgSel = document.getElementById('hrStageFilter');
  if (stgSel) stgSel.value = 'ALL';
  renderHrStagePanel();
};

function getStageRowHours(row, hourMode) {
  if (hourMode === 'FULL_TIME') {
    return {
      adm: Number(row.admFullH || row.admH || 0),
      ot: Number(row.otFullH || row.otH || 0)
    };
  }
  return {
    adm: Number(row.admH || 0),
    ot: Number(row.otH || 0)
  };
}

function calcStageRowCost(row, otCostMode, hourMode) {
  const { rate } = getRateAndTargetForDate(row.date);
  const isSun = typeof isSundayIsoDate === 'function' ? isSundayIsoDate(row.date) : false;
  const hrs = getStageRowHours(row, hourMode);

  if (otCostMode === 'FLAT_1X') {
    return (hrs.adm + hrs.ot) * rate;
  }
  if (isSun) {
    return (hrs.adm + hrs.ot) * 2.0 * rate;
  }
  return (hrs.adm * 1.0 + hrs.ot * 1.5) * rate;
}
// === KẾT THÚC JS 33/35 ===

// ============================================================================
// === BẮT ĐẦU JS 34/35: RENDER BẢNG NHÂN SỰ CÔNG ĐOẠN & XUẤT EXCEL          ===
// ============================================================================
window.renderHrStagePanel = function() {
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';
  const hourMode = document.getElementById('dashHourMode')?.value || 'NET_TIME';
  const modeBadge = document.getElementById('hrCostModeBadge');
  if (modeBadge) {
    const hTxt = hourMode === 'FULL_TIME' ? 'Full-Time (8h)' : 'Net-Time (7h)';
    const cTxt = otCostMode === 'OT_MULT' ? 'OT ×1.5 | CN ×2.0' : 'Đồng giá ×1.0';
    modeBadge.textContent = `⏳ ${hTxt} • 💰 ${cTxt}`;
  }

  const stgSel = document.getElementById('hrStageFilter');
  if (stgSel) {
    const curVal = stgSel.value;
    const stages = Array.from(new Set(laborStageList.map(x => x.stage).filter(Boolean))).sort();
    stgSel.innerHTML = '<option value="ALL">🏭 Tất cả công đoạn</option>' +
      stages.map(s => `<option value="${s}">${s}</option>`).join('');
    if (stages.includes(curVal)) stgSel.value = curVal;
  }

  const dFrom = document.getElementById('hrDateFrom')?.value || '';
  const dTo = document.getElementById('hrDateTo')?.value || '';
  const selStage = stgSel?.value || 'ALL';
  const kw = (document.getElementById('hrSearchInput')?.value || '').trim().toLowerCase();

  const filtered = laborStageList.filter(r => {
    if (dFrom && r.date < dFrom) return false;
    if (dTo && r.date > dTo) return false;
    if (selStage !== 'ALL' && r.stage !== selStage) return false;
    if (kw && !`${r.stage} ${r.absentNotes}`.toLowerCase().includes(kw)) return false;
    return true;
  });

  let totPresent = 0, totAbsent = 0, totLeaders = 0, totOtPeople = 0, totAdmH = 0, totOtH = 0, totCost = 0;
  const stageAgg = {};

  filtered.forEach(r => {
    const hrs = getStageRowHours(r, hourMode);
    const cost = calcStageRowCost(r, otCostMode, hourMode);
    totPresent += r.present;
    totAbsent += r.absent;
    totLeaders += r.leaders;
    totOtPeople += r.otHeadcount;
    totAdmH += hrs.adm;
    totOtH += hrs.ot;
    totCost += cost;

    if (!stageAgg[r.stage]) {
      stageAgg[r.stage] = {
        stage: r.stage, days: new Set(), present: 0, absent: 0, leaders: 0,
        otHeadcount: 0, admH: 0, otH: 0, cost: 0
      };
    }
    const g = stageAgg[r.stage];
    g.days.add(r.date);
    g.present += r.present;
    g.absent += r.absent;
    g.leaders += r.leaders;
    g.otHeadcount += r.otHeadcount;
    g.admH += hrs.adm;
    g.otH += hrs.ot;
    g.cost += cost;
  });

  const totHeadcount = totPresent + totAbsent;
  const absentPct = totHeadcount > 0 ? ((totAbsent / totHeadcount) * 100).toFixed(1) : '0.0';

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('hrSumPresent', `${totPresent.toLocaleString()} lượt`);
  setTxt('hrSumOtPeople', `${totOtPeople.toLocaleString()} lượt (${totOtH.toFixed(1)}h)`);
  setTxt('hrSumAbsent', `${totAbsent.toLocaleString()} lượt (${absentPct}%)`);
  setTxt('hrSumCost', `$${totCost.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);

  const tbodyStg = document.getElementById('tbodyHrByStage');
  if (tbodyStg) {
    const stgList = Object.values(stageAgg).sort((a, b) => b.cost - a.cost);
    tbodyStg.innerHTML = stgList.length ? stgList.map(g => {
      const rateAbs = (g.present + g.absent) > 0 ? ((g.absent / (g.present + g.absent)) * 100).toFixed(1) : '0.0';
      return `
        <tr>
          <td><b>${g.stage}</b></td>
          <td>${g.days.size}</td>
          <td style="color:#10b981;font-weight:700;">${g.present.toLocaleString()}</td>
          <td>${g.leaders.toLocaleString()}</td>
          <td style="color:#ef4444;font-weight:700;">${g.absent.toLocaleString()}</td>
          <td>${rateAbs}%</td>
          <td style="color:#f59e0b;font-weight:700;">${g.otHeadcount.toLocaleString()}</td>
          <td>${g.admH.toFixed(1)}h</td>
          <td>${g.otH.toFixed(1)}h</td>
          <td><b style="color:#38bdf8;">$${g.cost.toFixed(1)}</b></td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="10" style="text-align:center;color:var(--text-muted);">Chưa có dữ liệu nhân sự theo công đoạn (Hãy bấm Đồng Bộ Toàn Bộ).</td></tr>`;
  }

  const tfootStg = document.getElementById('tfootHrByStage');
  if (tfootStg) {
    tfootStg.innerHTML = `<tr><td colspan="2"><b>Tổng Cộng</b></td><td><b>${totPresent.toLocaleString()}</b></td><td><b>${totLeaders.toLocaleString()}</b></td><td><b>${totAbsent.toLocaleString()}</b></td><td><b>${absentPct}%</b></td><td><b>${totOtPeople.toLocaleString()}</b></td><td><b>${totAdmH.toFixed(1)}h</b></td><td><b>${totOtH.toFixed(1)}h</b></td><td><b style="color:#38bdf8;">$${totCost.toFixed(1)}</b></td></tr>`;
  }

  const tbodyDet = document.getElementById('tbodyHrDailyDetail');
  if (tbodyDet) {
    tbodyDet.innerHTML = filtered.slice(0, 150).map(r => {
      const isSun = typeof isSundayIsoDate === 'function' ? isSundayIsoDate(r.date) : false;
      const hrs = getStageRowHours(r, hourMode);
      const cost = calcStageRowCost(r, otCostMode, hourMode);
      return `
        <tr>
          <td><b>${r.date}</b></td>
          <td>${isSun ? '<b style="color:#f43f5e;">CN (×2)</b>' : 'Thường'}</td>
          <td><b>${r.stage}</b></td>
          <td style="color:#10b981;font-weight:700;">${r.present}</td>
          <td style="color:${r.absent > 0 ? '#ef4444' : 'inherit'};font-weight:700;">${r.absent}</td>
          <td style="color:#f59e0b;font-weight:700;">${r.otHeadcount}</td>
          <td>${hrs.adm.toFixed(1)}h / ${hrs.ot.toFixed(1)}h</td>
          <td><b>$${cost.toFixed(1)}</b></td>
          <td style="font-size:11.5px;">${r.absentNotes || '—'}</td>
        </tr>
      `;
    }).join('');
  }
};

window.exportHrStageExcel = function() {
  if (typeof XLSX === 'undefined') return alert('Thư viện Excel chưa sẵn sàng!');
  if (!laborStageList.length) return alert('Chưa có dữ liệu nhân sự để xuất!');
  const otCostMode = document.getElementById('dashOtCostMode')?.value || 'OT_MULT';
  const hourMode = document.getElementById('dashHourMode')?.value || 'NET_TIME';

  const wsData = [
    ['Ngay', 'Cong_Doan', 'Di_Lam', 'Vang_Nghi', 'Leader', 'So_Nguoi_OT', 'Gio_HC_h', 'Gio_OT_h', 'Chi_Phi_USD', 'Ghi_Chu_Vang_Nghi'],
    ...laborStageList.map(r => {
      const hrs = getStageRowHours(r, hourMode);
      return [
        r.date, r.stage, r.present, r.absent, r.leaders, r.otHeadcount,
        hrs.adm, hrs.ot, Number(calcStageRowCost(r, otCostMode, hourMode).toFixed(2)), r.absentNotes
      ];
    })
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'Nhan_Su_Cong_Doan');
  XLSX.writeFile(wb, `Bao_Cao_Nhan_Su_Cong_Doan_${new Date().toISOString().slice(0, 10)}.xlsx`);
};
// === KẾT THÚC JS 34/35 ===

// ============================================================================
// === BẮT ĐẦU JS 35/35: KHỞI TẠO HỆ THỐNG (TẢI 1 LẦN + ĐỒNG BỘ CHỦ ĐỘNG)    ===
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  const monthInp = document.getElementById('dashMonth');
  if (monthInp && !monthInp.value) {
    monthInp.value = '2026-12';
  }
  const urlInp = document.getElementById('cfgUrlGas');
  if (urlInp && appConfig.urlGas) {
    urlInp.value = appConfig.urlGas;
  }

  startRealtimeClock();
  bindNavigationAndTheme();
  buildMultiDropdowns();
  updateFilterButtonTexts();
  renderRateTargetTable();
  bindRateTargetEvents();
  bindMasterDataUploadEvent();
  bindOutputFileUploadEvent();
  bindCloudSyncButtons();
  bindGlobalFilterEvents();
  bindExportExcelEvent();
  bindActionSyncButton();

  loadInstantCacheOnBoot();
  pullAllFromDatabase(false);
});
// === KẾT THÚC JS 35/35 ===

