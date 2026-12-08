const elements = {
  apiStatus: document.querySelector(".api-status"),
  apiStatusText: document.querySelector("#api-status-text"),
  todayLabel: document.querySelector("#today-label"),
  reservationCount: document.querySelector("#reservation-count"),
  availableCount: document.querySelector("#available-count"),
  slotFilter: document.querySelector("#slot-filter"),
  bookingDate: document.querySelector("#booking-date"),
  startTime: document.querySelector("#start-time"),
  endTime: document.querySelector("#end-time"),
  slotSummary: document.querySelector("#slot-summary"),
  roomGrid: document.querySelector("#room-grid"),
  selectedRoom: document.querySelector("#selected-room"),
  selectedRoomId: document.querySelector("#selected-room-id"),
  bookingForm: document.querySelector("#booking-form"),
  submitBooking: document.querySelector("#booking-form button[type='submit']"),
  meetingTitle: document.querySelector("#meeting-title"),
  organizer: document.querySelector("#organizer"),
  scheduleDate: document.querySelector("#schedule-date"),
  reservationList: document.querySelector("#reservation-list"),
  cancelDialog: document.querySelector("#cancel-dialog"),
  cancelTitle: document.querySelector("#cancel-title"),
  cancelRoom: document.querySelector("#cancel-room"),
  cancelSlot: document.querySelector("#cancel-slot"),
  cancelError: document.querySelector("#cancel-error"),
  dismissCancel: document.querySelector("#dismiss-cancel"),
  confirmCancel: document.querySelector("#confirm-cancel"),
  toast: document.querySelector("#toast")
};

const API_BASE = new URL("api/", document.baseURI).pathname;

function apiUrl(path) {
  return `${API_BASE}${String(path).replace(/^\/+/, "")}`;
}

const state = {
  rooms: [],
  selectedRoomId: null,
  reservations: [],
  pendingCancel: null,
  pendingCancelButton: null,
  canceling: false,
  toastTimer: null
};

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLongDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(new Date(year, month - 1, day));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function api(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      "content-type": "application/json",
      ...options.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error ?? "请求失败，请稍后重试");
  }
  return body;
}

function setConnectionStatus(connected) {
  elements.apiStatus.classList.toggle("is-offline", !connected);
  elements.apiStatusText.textContent = connected ? "服务连接正常" : "服务暂时离线";
}

function showToast(message, type = "success") {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.className = `toast is-visible ${type}`;
  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 4200);
}

function renderRooms() {
  if (!state.rooms.length) {
    elements.roomGrid.innerHTML = '<div class="empty-state">暂时没有可展示的会议室。</div>';
    return;
  }

  elements.roomGrid.innerHTML = state.rooms.map((room) => `
    <article class="room-card room-${escapeHtml(room.color)} ${room.available ? "" : "is-unavailable"}" data-testid="room-card" data-room-id="${escapeHtml(room.id)}">
      <div class="room-card-top">
        <span class="room-floor">${escapeHtml(room.floor)}</span>
        <span class="availability ${room.available ? "available" : "busy"}">
          ${room.available ? "可预约" : "时段冲突"}
        </span>
      </div>
      <div class="room-visual" aria-hidden="true">
        <span class="room-number">${String(room.capacity).padStart(2, "0")}</span>
        <span>PEOPLE</span>
      </div>
      <h3>${escapeHtml(room.name)}</h3>
      <p class="equipment">${room.equipment.map(escapeHtml).join(" · ")}</p>
      <button class="room-select" type="button" data-testid="book-${escapeHtml(room.id)}" data-room-id="${escapeHtml(room.id)}" ${room.available ? "" : "disabled"}>
        ${room.available ? "选择这间" : "选择其他时段"}
      </button>
    </article>
  `).join("");

  elements.roomGrid.querySelectorAll(".room-select:not([disabled])").forEach((button) => {
    button.addEventListener("click", () => selectRoom(button.dataset.roomId));
  });
}

function selectRoom(roomId) {
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room) return;

  state.selectedRoomId = roomId;
  elements.selectedRoomId.value = roomId;
  elements.submitBooking.disabled = false;
  elements.selectedRoom.classList.remove("empty");
  elements.selectedRoom.innerHTML = `
    <div class="selected-room-icon room-${escapeHtml(room.color)}" aria-hidden="true">${room.name.slice(0, 1)}</div>
    <div>
      <strong>${escapeHtml(room.name)}</strong>
      <span>${escapeHtml(room.floor)} · ${room.capacity} 人 · ${escapeHtml(elements.startTime.value)}–${escapeHtml(elements.endTime.value)}</span>
    </div>
  `;

  document.querySelectorAll(".room-card").forEach((card) => {
    card.classList.toggle("is-selected", card.dataset.roomId === roomId);
  });
  elements.meetingTitle.focus();
}

function clearSelection() {
  state.selectedRoomId = null;
  elements.selectedRoomId.value = "";
  elements.submitBooking.disabled = true;
  elements.selectedRoom.classList.add("empty");
  elements.selectedRoom.innerHTML = `
    <div class="selected-room-icon" aria-hidden="true">R</div>
    <div>
      <strong>还没有选择会议室</strong>
      <span>从左侧选择一个空闲空间</span>
    </div>
  `;
}

function renderReservations(reservations) {
  state.reservations = reservations;
  elements.reservationCount.textContent = String(reservations.length);
  elements.scheduleDate.textContent = formatLongDate(elements.bookingDate.value);

  if (!reservations.length) {
    elements.reservationList.innerHTML = `
      <div class="empty-schedule">
        <span>今天的日程还很轻盈。</span>
        <p>选择一间会议室，安排第一场讨论吧。</p>
      </div>
    `;
    return;
  }

  elements.reservationList.innerHTML = reservations.map((reservation) => `
    <article class="reservation-row" data-testid="reservation-row" data-reservation-id="${escapeHtml(reservation.id)}">
      <time>${escapeHtml(reservation.startTime)}<span>${escapeHtml(reservation.endTime)}</span></time>
      <div class="reservation-line"><span></span></div>
      <div class="reservation-copy">
        <h3>${escapeHtml(reservation.title)}</h3>
        <p>${escapeHtml(reservation.roomName)} · ${escapeHtml(reservation.organizer)}</p>
      </div>
      <div class="reservation-actions">
        <span class="reservation-state">已确认</span>
        <button class="cancel-button" type="button" data-testid="cancel-reservation"
                data-action="cancel" data-reservation-id="${escapeHtml(reservation.id)}"
                aria-haspopup="dialog" aria-label="取消预约：${escapeHtml(reservation.title)}">
          取消预约
        </button>
      </div>
    </article>
  `).join("");
}

async function loadDashboard() {
  const date = elements.bookingDate.value;
  const startTime = elements.startTime.value;
  const endTime = elements.endTime.value;

  if (startTime >= endTime) {
    showToast("结束时间必须晚于开始时间", "error");
    return;
  }

  elements.slotSummary.textContent = "正在同步空闲状态…";
  try {
    const query = new URLSearchParams({ date, startTime, endTime });
    const [roomsBody, reservationsBody] = await Promise.all([
      api(`rooms?${query}`),
      api(`reservations?date=${encodeURIComponent(date)}`)
    ]);
    state.rooms = roomsBody.rooms;
    const available = state.rooms.filter((room) => room.available).length;
    elements.availableCount.textContent = String(available);
    elements.slotSummary.textContent = `${formatLongDate(date)} · ${startTime}–${endTime} · ${available} 间可用`;
    renderRooms();
    renderReservations(reservationsBody.reservations);
    clearSelection();
    setConnectionStatus(true);
  } catch (error) {
    setConnectionStatus(false);
    elements.roomGrid.innerHTML = `<div class="empty-state error-state">${escapeHtml(error.message)}</div>`;
    elements.slotSummary.textContent = "加载失败";
    showToast(error.message, "error");
  }
}

elements.slotFilter.addEventListener("submit", (event) => {
  event.preventDefault();
  loadDashboard();
});

elements.bookingDate.addEventListener("change", loadDashboard);

elements.bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.selectedRoomId) {
    showToast("请先选择一间会议室", "error");
    return;
  }

  elements.submitBooking.disabled = true;
  elements.submitBooking.textContent = "正在预约…";
  try {
    await api("reservations", {
      method: "POST",
      body: JSON.stringify({
        roomId: state.selectedRoomId,
        date: elements.bookingDate.value,
        startTime: elements.startTime.value,
        endTime: elements.endTime.value,
        organizer: elements.organizer.value,
        title: elements.meetingTitle.value
      })
    });
    elements.bookingForm.reset();
    showToast("预约成功，会议室已经为你保留");
    await loadDashboard();
  } catch (error) {
    showToast(error.message, "error");
    elements.submitBooking.disabled = false;
  } finally {
    elements.submitBooking.textContent = "确认预约";
  }
});

function openCancelDialog(reservationId, trigger) {
  const reservation = state.reservations.find(
    (candidate) => candidate.id === reservationId
  );
  if (!reservation || state.canceling || elements.cancelDialog.open) return;

  state.pendingCancel = reservation;
  state.pendingCancelButton = trigger ?? null;
  elements.cancelTitle.textContent = reservation.title;
  elements.cancelRoom.textContent = reservation.roomName;
  elements.cancelSlot.textContent = `${reservation.startTime}–${reservation.endTime}`;
  elements.cancelError.textContent = "";
  elements.cancelError.hidden = true;
  elements.confirmCancel.disabled = false;
  elements.dismissCancel.disabled = false;
  elements.confirmCancel.textContent = "确认取消";
  elements.cancelDialog.showModal();
}

function closeCancelDialog() {
  if (state.canceling || !elements.cancelDialog.open) return;
  elements.cancelDialog.close();
}

elements.reservationList.addEventListener("click", (event) => {
  const button = event.target.closest('button[data-action="cancel"]');
  if (!button) return;
  openCancelDialog(button.dataset.reservationId, button);
});

elements.dismissCancel.addEventListener("click", closeCancelDialog);

elements.cancelDialog.addEventListener("click", (event) => {
  if (event.target === elements.cancelDialog) closeCancelDialog();
});

elements.cancelDialog.addEventListener("cancel", (event) => {
  if (state.canceling) event.preventDefault();
});

elements.cancelDialog.addEventListener("close", () => {
  state.pendingCancel = null;
  if (state.pendingCancelButton) state.pendingCancelButton.disabled = false;
  state.pendingCancelButton = null;
  elements.cancelError.textContent = "";
  elements.cancelError.hidden = true;
});

elements.confirmCancel.addEventListener("click", async () => {
  if (!state.pendingCancel || state.canceling) return;
  const reservation = state.pendingCancel;

  state.canceling = true;
  elements.cancelDialog.setAttribute("aria-busy", "true");
  elements.confirmCancel.disabled = true;
  elements.dismissCancel.disabled = true;
  elements.confirmCancel.textContent = "正在取消…";
  if (state.pendingCancelButton) state.pendingCancelButton.disabled = true;
  elements.cancelError.textContent = "";
  elements.cancelError.hidden = true;

  try {
    await api(`reservations/${encodeURIComponent(reservation.id)}`, {
      method: "DELETE"
    });
  } catch (error) {
    state.canceling = false;
    elements.cancelDialog.removeAttribute("aria-busy");
    elements.confirmCancel.disabled = false;
    elements.dismissCancel.disabled = false;
    elements.confirmCancel.textContent = "确认取消";
    if (state.pendingCancelButton) state.pendingCancelButton.disabled = false;
    elements.cancelError.textContent = error.message;
    elements.cancelError.hidden = false;
    showToast(error.message, "error");
    return;
  }

  state.canceling = false;
  elements.cancelDialog.removeAttribute("aria-busy");
  elements.cancelDialog.close();
  showToast("预约已取消，会议室和时段已释放");
  await loadDashboard();
});

const today = localDateString();
elements.bookingDate.value = today;
elements.bookingDate.min = today;
elements.todayLabel.textContent = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short"
}).format(new Date());

loadDashboard();
