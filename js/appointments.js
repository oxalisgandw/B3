// js/appointments.js：預約掛號（第 3 章），以及「開始看診」（第 4 章）

const doctorSelect = document.getElementById("doctorSelect");
const dateInput = document.getElementById("dateInput");
const patientSelect = document.getElementById("patientSelect");
const startInput = document.getElementById("startInput");
const endInput = document.getElementById("endInput");
const reasonInput = document.getElementById("reasonInput");
const appointmentRows = document.getElementById("appointmentRows");

const STATUS_TEXT = { booked: "已預約", arrived: "已報到", fulfilled: "已完成", cancelled: "已取消", noshow: "未到" };

// 今天的日期，格式 YYYY-MM-DD
function today() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
}

// "2026-10-12", "09:00" → "2026-10-12T09:00:00+08:00"
function toInstant(date, time) {
    return date + "T" + time + ":00+08:00";
}

// 下拉選單目前選到的那一項，畫面上顯示的文字
function selectedText(select) {
    return select.options[select.selectedIndex].text;
}

// 從掛號單的參加者裡找出病人或醫師。type 填 "Patient" 或 "Practitioner"
function findActor(appt, type) {
    for (const p of appt.participant) {
        if (p.actor.reference.startsWith(type + "/")) return p.actor;
    }
    return null;
}

// 頁面載入時，把病人與醫師放進下拉選單
async function loadOptions() {
    const patients = await fhir("GET", "Patient?_count=50&identifier=" + MRN_SYSTEM + "|");
    let html = "";
    for (const e of patients.entry || []) {
        html += `<option value="${e.resource.id}">${esc(patientName(e.resource))}</option>`;
    }
    patientSelect.innerHTML = html;

    const doctors = await fhir("GET", "Practitioner?identifier=" + DOC_SYSTEM + "|");
    html = "";
    for (const e of doctors.entry || []) {
        html += `<option value="${e.resource.id}">${esc(patientName(e.resource))}</option>`;
    }
    doctorSelect.innerHTML = html;
}

// 建立掛號
async function createAppointment() {
    if (!patientSelect.value || !doctorSelect.value) {
        showMessage("要先有病人與醫師才能掛號。病人到「病患管理」新增，醫師到首頁建立", true);
        return;
    }
    const appt = {
        resourceType: "Appointment",
        status: "booked",
        description: reasonInput.value,
        start: toInstant(dateInput.value, startInput.value),
        end: toInstant(dateInput.value, endInput.value),
        participant: [
            {
                actor: {
                    reference: "Patient/" + patientSelect.value,
                    display: selectedText(patientSelect)
                },
                status: "accepted"
            },
            {
                actor: {
                    reference: "Practitioner/" + doctorSelect.value,
                    display: selectedText(doctorSelect)
                },
                status: "accepted"
            }
        ]
    };
    try {
        await fhir("POST", "Appointment", appt);
        showMessage("已掛號");
        reasonInput.value = "";
        loadAppointments();
    } catch (err) {
        showMessage("掛號失敗：" + err.message, true);
    }
}

// 查詢：某位醫師某一天的掛號，照時間排
async function loadAppointments() {
    if (!doctorSelect.value) {
        appointmentRows.innerHTML = '<tr><td colspan="6" class="text-muted">還沒有醫師，請先到首頁建立</td></tr>';
        return;
    }
    try {
        // 三個條件：哪位醫師、哪一天、照時間排
        const bundle = await fhir("GET",
            "Appointment?practitioner=" + doctorSelect.value +
            "&date=" + dateInput.value + "&_sort=date");
        const entries = bundle.entry || [];
        let html = "";
        for (const e of entries) {
            const a = e.resource;
            const who = findActor(a, "Patient");
            html += `<tr>
                <td>${idTag(a)}</td>
                <td>${showTime(a.start).slice(-5)}</td>
                <td>${esc(who ? who.display : "")}</td>
                <td>${esc(a.description)}</td>
                <td>${STATUS_TEXT[a.status] || a.status}</td>
                <td>${buttonsFor(a)}</td>
            </tr>`;
        }
        if (entries.length === 0) html = '<tr><td colspan="6" class="text-muted">這一天沒有掛號</td></tr>';
        appointmentRows.innerHTML = html;
    } catch (err) {
        showMessage("查詢失敗：" + err.message, true);
    }
}

// 不同狀態的掛號單，能按的按鈕不一樣
function buttonsFor(a) {
    let html = "";
    if (a.status === "booked") {
        html += `<button class="btn btn-sm btn-primary" onclick="changeStatus('${a.id}', 'arrived')">報到</button> `;
        html += `<button class="btn btn-sm btn-outline-secondary" onclick="changeStatus('${a.id}', 'noshow')">未到</button> `;
        html += `<button class="btn btn-sm btn-outline-secondary" onclick="changeStatus('${a.id}', 'cancelled')">取消</button> `;
    }
    if (a.status === "arrived") {
        html += `<button class="btn btn-sm btn-success" onclick="startVisit('${a.id}')">開始看診</button> `;
        html += `<button class="btn btn-sm btn-outline-secondary" onclick="changeStatus('${a.id}', 'cancelled')">取消</button> `;
    }
    if (a.status === "fulfilled") {
        html += `<button class="btn btn-sm btn-outline-primary" onclick="openRecord('${a.id}')">就診紀錄</button> `;
    } else {
        html += `<button class="btn btn-sm btn-outline-danger" onclick="deleteAppointment('${a.id}')">刪除</button>`;
    }
    return html;
}

// 報到、未到、取消：都是改狀態
async function changeStatus(id, newStatus) {
    try {
        await setAppointmentStatus(id, newStatus);
        loadAppointments();
    } catch (err) {
        showMessage("更新失敗：" + err.message, true);
    }
}

// 刪除只用在資料打錯的時候。正常的取消是改狀態
async function deleteAppointment(id) {
    if (!confirm("刪除只用在資料打錯的時候。確定要刪除嗎？")) return;
    try {
        await fhir("DELETE", "Appointment/" + id);
        loadAppointments();
    } catch (err) {
        showMessage("刪不掉：" + err.message, true);
    }
}

// 開始看診：從掛號單建立 Encounter，再帶著 id 換到看診頁 (最終FUNCTION)
async function startVisit(apptId) {
    try {
        // 這張掛號單如果已經開始看診過，就回到那一次，不要再建一筆
        const existing = await fhir("GET", "Encounter?appointment=Appointment/" + apptId);
        if (existing.entry) {
            location.href = "visit.html?encounter=" + existing.entry[0].resource.id; //換頁傳遞資料location.href 
            return;
        }
        const appt = await fhir("GET", "Appointment/" + apptId);
        const clinic = await getClinic();
        if (!clinic) {
            showMessage("還沒有診所資料。請先到首頁按「建立示範診所與醫師」", true);
            return;
        }
        const enc = {
            resourceType: "Encounter",
            status: "in-progress",
            class: { system: ACT_CODE, code: "AMB" },
            // 這次看診是哪一家機構提供的
            serviceProvider: { reference: "Organization/" + clinic.id, display: clinic.name },
            subject: findActor(appt, "Patient"),
            participant: [{ individual: findActor(appt, "Practitioner") }],
            appointment: [{ reference: "Appointment/" + apptId }],
            period: { start: new Date().toISOString() }
        };
        const saved = await fhir("POST", "Encounter", enc);
        location.href = "visit.html?encounter=" + saved.id;
    } catch (err) {
        showMessage("無法開始看診：" + err.message, true);
    }
}

// 已完成的掛號：找出對應的那次看診，換到就診紀錄頁
async function openRecord(apptId) {
    try {
        const bundle = await fhir("GET", "Encounter?appointment=Appointment/" + apptId);
        if (!bundle.entry) {
            showMessage("找不到這張掛號單的看診紀錄", true);
            return;
        }
        location.href = "record.html?encounter=" + bundle.entry[0].resource.id;
    } catch (err) {
        showMessage("查詢失敗：" + err.message, true);
    }
}


//初始啟動initial
async function init() { 
    dateInput.value = today();
    try {
        await loadOptions();
        loadAppointments();
    } catch (err) {
        showMessage("讀取失敗：" + err.message, true);
    }
}
init();
