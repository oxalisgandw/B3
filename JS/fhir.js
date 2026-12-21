// js/fhir.js：每一頁都先載入這一支
// ================= 開工前先改這裡 =================
// 伺服器網址：換成課堂指定的那一台
const FHIR_BASE = "https://hapi.fhir.org/baseR4";
// ==================================================

// 自己的代號（學號）：在首頁輸入，存在這個瀏覽器裡。
// 公開伺服器是大家共用的，靠它分出哪些資料是自己的
const MY_ID = localStorage.getItem("clinicMyId") || "";


// 還沒輸入代號就打開其他頁面：先帶回首頁
if (!MY_ID && !location.pathname.endsWith("index.html")
    && !location.pathname.endsWith("/")) {
    location.href = "index.html";
}

// 幫自己的資料做記號用的 identifier system
const MRN_SYSTEM = "https://example.org/clinic/" + MY_ID + "/mrn";
const DOC_SYSTEM = "https://example.org/clinic/" + MY_ID + "/doctor";
const ORG_SYSTEM = "https://example.org/clinic/" + MY_ID + "/org";

// 很長的代碼系統網址，存成常數，不要每次手打
const ACT_CODE = "http://terminology.hl7.org/CodeSystem/v3-ActCode";
const OBS_CATEGORY = "http://terminology.hl7.org/CodeSystem/observation-category";
const SYS_CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
const SYS_VERIFY = "http://terminology.hl7.org/CodeSystem/condition-ver-status";
const SYS_CATEGORY = "http://terminology.hl7.org/CodeSystem/condition-category";
const SYS_ICD10 = "http://hl7.org/fhir/sid/icd-10-cm";

// 送出一個 FHIR 請求。成功回傳伺服器給的資料，失敗丟出錯誤
async function fhir(method, path, body) {
    const options = {
        method: method,
        headers: { "Content-Type": "application/fhir+json" },
        cache: "no-store"            // 每次都要最新的資料，不要用快取
    };
    if (body) options.body = JSON.stringify(body);

    const res = await fetch(FHIR_BASE + "/" + path, options);
    const text = await res.text();
    let data = null;
    if (text) data = JSON.parse(text);

    if (!res.ok) {                       // 4xx、5xx：伺服器說不行
        let why = "HTTP " + res.status;
        if (data && data.issue) why = data.issue[0].diagnostics;
        throw new Error(why);
    }
    return data;
}




//第二段


// 組一個 CodeableConcept
function cc(system, code, text) {
    const c = { coding: [{ system: system, code: code }] };
    if (text) c.text = text;
    return c;
}

// 取出病人姓名。別人的資料寫法不一定和我們一樣
function patientName(p) {
    if (!p.name || p.name.length === 0) return "（未填姓名）";
    const n = p.name[0];
    // 我們自己存的寫法
    if (n.text) return n.text;
    // 別人可能拆成姓與名
    let s = n.family || "";
    if (n.given) s += n.given.join("");
    return s;
}

// 找出自己的診所（Organization）。還沒建立時回傳 null
async function getClinic() {
    const bundle = await fhir("GET", "Organization?identifier=" + ORG_SYSTEM + "|");
    if (!bundle.entry) return null;
    return bundle.entry[0].resource;
}


// 改掛號單的狀態：讀出來、改一個欄位、整份送回去
async function setAppointmentStatus(id, newStatus) {
    const appt = await fhir("GET", "Appointment/" + id);
    appt.status = newStatus;
    await fhir("PUT", "Appointment/" + id, appt);
}

// ---------- 畫面用的小工具 ----------
// 在頁面最上面顯示一段訊息
function showMessage(text, isError) {
    const box = document.getElementById("message");
    box.textContent = text;
    box.className = "alert " + (isError ? "alert-danger" : "alert-info");
}

// 把文字裡的 < > & " 換掉，放進 innerHTML 才不會被當成 HTML
function esc(value) {
    if (value === undefined || value === null) return "";
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// 把資源的種類與 id 顯示出來，例如 Patient/123。這也正是 Reference 的寫法
function idTag(r) {
    return `<code class="text-secondary small">${r.resourceType}/${r.id}</code>`;
}

const GENDER_TEXT = { male: "男", female: "女", other: "其他", unknown: "不詳" };
function genderText(g) {
    return GENDER_TEXT[g] || "";
}

// "2026-10-12T09:00:00+08:00" → "2026/10/12 09:00"
function showTime(instant) {
    if (!instant) return "";
    return new Date(instant).toLocaleString("zh-TW", {
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false
    });
}
