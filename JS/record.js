//record.js

// js/record.js：就診紀錄（第 7 章）
// 網址帶 ?encounter=… → 顯示那一次看診的完整紀錄
// 網址帶 ?patient=…   → 列出那位病人歷次的看診

const params = new URLSearchParams(location.search);
const recordArea = document.getElementById("recordArea");

// 一個請求，把這次看診相關的資料全部拿回來，再依 Resource 的種類分裝
async function loadRecord(encounterId) {
    const bundle = await fhir("GET", "Encounter?_id=" + encounterId +
        "&_include=Encounter:subject" +
        "&_include=Encounter:service-provider" +
        "&_revinclude=ServiceRequest:encounter" +
        "&_revinclude=Observation:encounter" +
        "&_revinclude=Condition:encounter" +
        "&_revinclude=MedicationRequest:encounter");

    const box = {};                        // 依 Resource 的種類分裝
    for (const e of bundle.entry || []) {
        const r = e.resource;
        if (!box[r.resourceType]) box[r.resourceType] = [];
        box[r.resourceType].push(r);
    }
    // 之後用 box.Patient[0]、box.Observation 這樣取
    return box;
}

// 把分裝好的資料畫到頁面上
async function showRecord(encounterId) {
    const box = await loadRecord(encounterId);
    if (!box.Encounter) {
        showMessage("找不到這次看診", true);
        return;
    }
    const enc = box.Encounter[0];
    const patient = box.Patient[0];
    let doctor = "";
    if (enc.participant && enc.participant[0].individual) doctor = enc.participant[0].individual.display || "";
    // 診所是用 _include 順便帶回來的。舊資料可能沒有，所以先檢查
    let org = "", orgTag = "";
    if (box.Organization) { org = box.Organization[0].name; orgTag = idTag(box.Organization[0]); }
    let time = showTime(enc.period.start);
    if (enc.period.end) time += "–" + showTime(enc.period.end).slice(-5);

    let html = `<div class="p-3 mb-3 bg-primary-subtle rounded">
      <div class="fs-4 fw-bold">${esc(patientName(patient))}　${genderText(patient.gender)}　${esc(patient.birthDate)}</div>
      <div>${time}　門診　${esc(org)}　${esc(doctor)}　${enc.status === "finished" ? "已結束" : "看診中"}</div>
      <div class="mt-1">${idTag(enc)}　${idTag(patient)}　${orgTag}</div>
    </div>`;

    // 這次看診如果沒有某一種單子，box 裡就沒有那一格，所以都加上 || []
    html += "<h5>檢驗</h5><ul>";
    for (const obs of box.Observation || []) {
        html += `<li>${esc(obs.code.text)}　<b>${obs.valueQuantity.value}</b> ${esc(obs.valueQuantity.unit)}　${idTag(obs)}</li>`;
    }
    // 開了單但還沒有結果的，也列出來
    for (const sr of box.ServiceRequest || []) {
        if (sr.status !== "completed") html += `<li>${esc(sr.code.text)}　<span class="text-muted">等待結果</span>　${idTag(sr)}</li>`;
    }
    if (!box.Observation && !box.ServiceRequest) html += '<li class="text-muted">沒有檢驗</li>';
    html += "</ul>";

    html += "<h5>診斷</h5><ul>";
    for (const c of box.Condition || []) {
        html += `<li>${esc(c.code.coding[0].code)}　${esc(c.code.text)}　${idTag(c)}</li>`;
    }
    if (!box.Condition) html += '<li class="text-muted">沒有診斷</li>';
    html += "</ul>";

    html += "<h5>處方</h5><ul>";
    for (const m of box.MedicationRequest || []) {
        html += `<li>${esc(m.medicationCodeableConcept.text)}　${esc(m.dosageInstruction[0].text)}　共 ${m.dispenseRequest.quantity.value} ${esc(m.dispenseRequest.quantity.unit)}　${idTag(m)}</li>`;
    }
    if (!box.MedicationRequest) html += '<li class="text-muted">沒有處方</li>';
    html += "</ul>";

    html += `<a class="btn btn-outline-secondary" href="record.html?patient=${patient.id}">這位病人的歷次就診</a>`;
    recordArea.innerHTML = html;
}

// 換個方向：列出一位病人歷次的看診，新的排前面
async function showHistory(patientId) {
    const patient = await fhir("GET", "Patient/" + patientId);
    const bundle = await fhir("GET", "Encounter?patient=" + patientId + "&_sort=-date");
    let html = `<h4>${esc(patientName(patient))} 的就診紀錄　${idTag(patient)}</h4><div class="list-group">`;
    for (const e of bundle.entry || []) {
        const enc = e.resource;
        let doctor = "";
        if (enc.participant && enc.participant[0].individual) doctor = enc.participant[0].individual.display || "";
        html += `<a class="list-group-item list-group-item-action" href="record.html?encounter=${enc.id}">
      ${showTime(enc.period.start)}　門診　${esc(doctor)}　${enc.status === "finished" ? "已結束" : "看診中"}　${idTag(enc)}</a>`;
    }
    if (!bundle.entry) html += '<div class="list-group-item text-muted">還沒有看診紀錄</div>';
    html += "</div>";
    recordArea.innerHTML = html;
}

async function init() {
    try {
        if (params.get("encounter")) await showRecord(params.get("encounter"));
        else if (params.get("patient")) await showHistory(params.get("patient"));
        else showMessage("請從「病患管理」點某位病人的「就診紀錄」進來");
    } catch (err) {
        showMessage("讀取失敗：" + err.message, true);
    }
}
init();

