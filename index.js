const $ = (sel) => document.querySelector(sel);

// 기존 앱에 있던 요금이 기본값. 설정 화면에서 바꿀 수 있다.
const DEFAULT_FEES = { baseMin: 30, baseFee: 3000, unitMin: 10, unitFee: 1000, maxFee: 30000 };

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));

// "carList" 키와 {carNumber, inCarTime} 모양은 예전 버전 데이터를 그대로 읽기 위해 유지
let cars = load("carList", []).map((c, i) => ({ id: c.id || `${Date.parse(c.inCarTime)}-${i}`, ...c }));
let history = load("history", []);
let fees = { ...DEFAULT_FEES, ...load("fees", {}) };

const minutesBetween = (from, to) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 60000));

const feeFor = (min, f = fees) => {
  const oneDay = (m) => {
    const fee = m <= f.baseMin ? f.baseFee : f.baseFee + Math.ceil((m - f.baseMin) / f.unitMin) * f.unitFee;
    return f.maxFee > 0 ? Math.min(fee, f.maxFee) : fee;
  };
  if (f.maxFee <= 0) return oneDay(min);
  // 24시간을 넘기면 하루마다 최대 요금을 더한다
  const days = Math.floor(min / 1440);
  const rest = min % 1440;
  return days * f.maxFee + (days > 0 && rest === 0 ? 0 : oneDay(rest));
};

const won = (n) => `${n.toLocaleString("ko-KR")}원`;
const time = (d) => new Date(d).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const startOfDay = (d) => new Date(d).setHours(0, 0, 0, 0);
// 오늘이 아니면 "어제 17:30", "12/15 17:30"처럼 날짜를 붙인다
const when = (d, ref = Date.now()) => {
  const days = Math.round((startOfDay(ref) - startOfDay(d)) / 864e5);
  const x = new Date(d);
  return days === 0 ? time(d) : days === 1 ? `어제 ${time(d)}` : `${x.getMonth() + 1}/${x.getDate()} ${time(d)}`;
};
const duration = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m}분` : m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
};
const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const norm = (s) => s.replace(/\s/g, "");
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// 지역명 번호판(서울12가3456)은 좁은 화면에서 지역명 뒤에서만 줄바꿈
const plateHTML = (num) => esc(num).replace(/^([가-힣]{2})(?=\d)/, "$1<wbr>");
const parkedOnly = ({ outCarTime, minutes, fee, ...car }) => car;

// 자체 점검 (기본 요금 기준)
console.assert(feeFor(0, DEFAULT_FEES) === 3000);
console.assert(feeFor(30, DEFAULT_FEES) === 3000);
console.assert(feeFor(31, DEFAULT_FEES) === 4000);
console.assert(feeFor(300, DEFAULT_FEES) === 30000);
console.assert(feeFor(1440, DEFAULT_FEES) === 30000);
console.assert(feeFor(1441, DEFAULT_FEES) === 33000);
console.assert(feeFor(45, { baseMin: 30, baseFee: 3600, unitMin: 10, unitFee: 1200, maxFee: 0 }) === 6000);
console.assert(duration(180) === "3시간" && duration(61) === "1시간 1분" && duration(5) === "5분");
console.assert(when(new Date(2026, 11, 16, 17, 30), new Date(2026, 11, 17, 9)) === "어제 17:30");

const saveCars = () => {
  store("carList", cars);
  renderCars();
};
const saveHistory = () => store("history", history);
const sameEntry = (a) => (b) => a.id === b.id && a.outCarTime === b.outCarTime;

/* ---------- 확인창 (브라우저 기본 confirm 대신) ---------- */
const $ask = $("#ask-dialog");
const $askInput = $("#ask-input");
// value를 주면 입력칸을 보여주고 입력값(취소면 null)을, 아니면 true/false를 돌려준다
const ask = (msg, { yes = "예", value, danger = false } = {}) =>
  new Promise((resolve) => {
    $("#ask-msg").textContent = msg;
    $("#ask-yes").textContent = yes;
    $("#ask-yes").classList.toggle("is-danger", danger);
    $askInput.hidden = value === undefined;
    $askInput.value = value ?? "";
    $ask.returnValue = "";
    $ask.showModal();
    if (value !== undefined) $askInput.select();
    $ask.addEventListener(
      "close",
      () => {
        const ok = $ask.returnValue === "yes";
        resolve(value === undefined ? ok : ok ? $askInput.value.trim() : null);
      },
      { once: true }
    );
  });

/* ---------- 토스트 + 되돌리기 ---------- */
const $toast = $("#toast");
const $undo = $("#toast-undo");
const popover = !!$toast.showPopover; // 지원하면 top layer에 띄워서 모달 위에도 보이게
const setToast = (show) => {
  if (!popover) return ($toast.hidden = !show);
  if ($toast.matches(":popover-open")) $toast.hidePopover();
  if (show) $toast.showPopover();
};
if (!popover) $toast.hidden = true;
let toastTimer;
const toast = (msg, onUndo) => {
  $("#toast-msg").textContent = msg;
  $undo.hidden = !onUndo;
  $undo.onclick = () => {
    setToast(false);
    onUndo();
  };
  setToast(true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setToast(false), onUndo ? 5000 : 3000);
};
$("#toast-close").onclick = () => {
  clearTimeout(toastTimer);
  setToast(false);
};

/* ---------- 주차 목록 + 검색 ---------- */
const $search = $("#search-input");
const $list = $("#car-list");

const renderCars = () => {
  const q = norm($search.value);
  $("#search-clear").hidden = !q;
  const now = Date.now();
  const shown = cars
    .filter((c) => norm(c.carNumber).includes(q))
    .sort((a, b) => new Date(b.inCarTime) - new Date(a.inCarTime));
  $("#count").textContent = q ? `검색 결과 ${shown.length}대 · 전체 ${cars.length}대` : `주차 중 ${cars.length}대`;

  if (!cars.length) {
    $list.innerHTML = `<li class="empty">주차된 차량이 없어요.<br />아래에 차량번호를 입력하고 입차를 누르세요.</li>`;
    return;
  }
  if (!shown.length) {
    $list.innerHTML = `<li class="empty">'${esc($search.value.trim())}' 번호의 차량이 없어요.</li>`;
    return;
  }
  $list.innerHTML = shown
    .map((c) => {
      const min = minutesBetween(c.inCarTime, now);
      return `<li><button type="button" class="car" data-id="${c.id}">
        <span class="num">${plateHTML(c.carNumber)}</span>
        <strong>${won(feeFor(min))}</strong>
        <span class="car__meta">${when(c.inCarTime, now)} 입차 · ${duration(min)}</span>
      </button></li>`;
    })
    .join("");
};

$search.addEventListener("input", renderCars);
$search.addEventListener("keydown", (e) => {
  if (e.key === "Enter") $search.blur(); // 검색칸의 엔터는 키보드만 닫는다
});
$("#search-clear").addEventListener("click", () => {
  $search.value = "";
  renderCars();
  $search.focus();
});
$list.addEventListener("click", (e) => {
  const btn = e.target.closest(".car");
  if (btn) openOut(btn.dataset.id);
});
setInterval(renderCars, 30000); // 경과시간·요금 갱신

/* ---------- 입차 ---------- */
const $plate = $("#plate-input");
$("#entry-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const carNumber = $plate.value.trim();
  if (!carNumber) return $plate.focus();
  const dup = cars.some((c) => norm(c.carNumber) === norm(carNumber));
  if (dup && !(await ask(`${carNumber} 차량이 이미 주차 중이에요. 그래도 입차할까요?`, { yes: "입차" }))) return;
  const car = { id: String(Date.now()), carNumber, inCarTime: new Date().toISOString() };
  cars.unshift(car);
  $plate.value = "";
  saveCars();
  $plate.focus(); // 다음 차를 바로 입력할 수 있게 키보드 유지
  toast(`${carNumber} 입차했어요`, () => {
    cars = cars.filter((c) => c.id !== car.id);
    saveCars();
    toast(`${carNumber} 입차를 취소했어요`);
  });
});

/* ---------- 출차 ---------- */
const $out = $("#out-dialog");
let pending = null;

const openOut = (id) => {
  const car = cars.find((c) => c.id === id);
  if (!car) return;
  const outCarTime = new Date().toISOString();
  const minutes = minutesBetween(car.inCarTime, outCarTime);
  pending = { ...car, outCarTime, minutes, fee: feeFor(minutes) };
  $("#out-plate").innerHTML = plateHTML(car.carNumber);
  $("#out-in").textContent = when(car.inCarTime);
  $("#out-dur").textContent = duration(minutes);
  $("#out-fee").textContent = won(pending.fee);
  $out.returnValue = "";
  $out.showModal();
};

const restore = (car) => {
  history = history.filter((h) => !sameEntry(car)(h));
  saveHistory();
  cars.unshift(parkedOnly(car));
  saveCars();
  toast(`${car.carNumber} 출차를 취소했어요`);
};

$out.addEventListener("close", async () => {
  const car = pending;
  pending = null;
  if (!car) return;
  const action = $out.returnValue;
  if (action === "out") {
    cars = cars.filter((c) => c.id !== car.id);
    history.unshift(car);
    saveHistory();
    $search.value = "";
    saveCars();
    toast(`${car.carNumber} 출차 · ${won(car.fee)}`, () => restore(car));
  } else if (action === "edit") {
    const next = await ask("바꿀 차량번호를 입력하세요. 입차 시간은 그대로예요.", { yes: "수정", value: car.carNumber });
    if (!next || next === car.carNumber) return;
    cars = cars.map((c) => (c.id === car.id ? { ...c, carNumber: next } : c));
    saveCars();
    toast(`${next} 차량으로 수정했어요`);
  } else if (action === "delete" && (await ask(`${car.carNumber} 차량을 정산 없이 목록에서 지울까요?`, { yes: "삭제", danger: true }))) {
    cars = cars.filter((c) => c.id !== car.id);
    saveCars();
    toast(`${car.carNumber} 차량을 지웠어요`, () => {
      cars.unshift(parkedOnly(car));
      saveCars();
    });
  }
});

// 시트 바깥(어두운 배경)을 누르면 닫기
for (const d of [$out, $ask]) {
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close("cancel");
  });
}

/* ---------- 정산 내역 ---------- */
const $hDate = $("#history-date");
const renderHistory = () => {
  const items = history.filter((h) => dayKey(h.outCarTime) === $hDate.value);
  $("#history-count").textContent = `출차 ${items.length}대`;
  $("#history-sum").textContent = won(items.reduce((s, h) => s + h.fee, 0));
  $("#history-list").innerHTML = items.length
    ? items
        .map(
          (h) => `<li><span class="num num--sm">${plateHTML(h.carNumber)}</span>
          <strong>${won(h.fee)}</strong>
          <span class="history__meta">${when(h.inCarTime, h.outCarTime)} – ${time(h.outCarTime)} · ${duration(h.minutes)}</span>
          <button type="button" class="history__undo" data-id="${h.id}" data-out="${h.outCarTime}">출차 취소</button></li>`
        )
        .join("")
    : `<li class="empty">이 날 출차한 차량이 없어요.</li>`;
};
$("#open-history").addEventListener("click", () => {
  $hDate.value = dayKey(Date.now());
  renderHistory();
  $("#history-dialog").showModal();
});
$hDate.addEventListener("change", renderHistory);
$("#history-list").addEventListener("click", async (e) => {
  const btn = e.target.closest(".history__undo");
  if (!btn) return;
  const car = history.find(sameEntry({ id: btn.dataset.id, outCarTime: btn.dataset.out }));
  if (!car || !(await ask(`${car.carNumber} 출차를 취소하고 주차 목록으로 되돌릴까요?`, { yes: "출차 취소" }))) return;
  restore(car);
  renderHistory();
});

/* ---------- 설정 ---------- */
const $feeForm = $("#fee-form");
const $feeSave = $("#fee-save");
const readForm = () => Object.fromEntries([...new FormData($feeForm)].map(([k, v]) => [k, Number(v)]));
const renderExample = () => {
  const f = readForm();
  if (!(f.unitMin > 0)) return;
  $("#fee-example").textContent = `예시: 1시간 ${won(feeFor(60, f))} · 2시간 ${won(feeFor(120, f))} · 5시간 ${won(feeFor(300, f))}`;
};
const renderBackupStatus = () => {
  const last = load("lastBackup", 0);
  const days = Math.floor((Date.now() - last) / 864e5);
  $("#backup-status").textContent = !last ? "아직 백업한 적이 없어요." : days === 0 ? "마지막 백업: 오늘" : `마지막 백업: ${days}일 전`;
};
const openSettings = () => {
  for (const [k, v] of Object.entries(fees)) $feeForm.elements[k].value = v;
  $feeSave.textContent = "요금 저장";
  renderExample();
  renderBackupStatus();
  $("#settings-dialog").showModal();
};
$("#open-settings").addEventListener("click", openSettings);
$feeForm.addEventListener("input", () => {
  $feeSave.textContent = "요금 저장";
  renderExample();
});
$feeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  fees = readForm();
  store("fees", fees);
  renderCars();
  $feeSave.textContent = "저장했어요";
});

/* ---------- 백업 ---------- */
$("#export-btn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ cars, history, fees }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `주차백업-${dayKey(Date.now())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  // shortcut: 다운로드 버튼을 누른 시점을 백업 시각으로 본다(저장 취소는 알 수 없음)
  store("lastBackup", Date.now());
  renderBackupStatus();
});
$("#import-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (!Array.isArray(data.cars) || !Array.isArray(data.history)) throw new Error();
  } catch {
    return toast("백업 파일을 읽지 못했어요. 이 앱에서 저장한 .json 파일인지 확인하세요.");
  }
  if (!(await ask("지금 데이터를 백업 파일 내용으로 바꿀까요? 지금 데이터는 사라져요.", { yes: "불러오기", danger: true }))) return;
  cars = data.cars;
  history = data.history;
  fees = { ...DEFAULT_FEES, ...data.fees };
  saveHistory();
  store("fees", fees);
  saveCars();
  $("#settings-dialog").close();
  toast("백업을 불러왔어요");
});

/* ---------- 시작 ---------- */
renderCars();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
