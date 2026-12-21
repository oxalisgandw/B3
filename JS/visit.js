// js/visit.js：看診頁（第 4、5、6 章）

const encounterId = new URLSearchParams(location.search).get("encounter");
let enc;                    // 這次看診的 Encounter
const labOrders = {};       // 這次開過的檢驗單，用 id 當索引

const visitHeader = document.getElementById("visitHeader");
const labSelect = document.getElementById("labSelect");
const labRows = document.getElementById("labRows");
const dxSelect = document.getElementById("dxSelect");
const conditionRows = document.getElementById("conditionRows");
const drugSelect = document.getElementById("drugSelect");
const howInput = document.getElementById("howInput");
const qtyInput = document.getElementById("qtyInput");
const medRows = document.getElementById("medRows");

// 常用的檢驗項目、診斷、藥品，整理成表，下拉選單從這裡產生
const LAB_ITEMS = [
    { code: "2345-7", text: "血糖", unit: "mg/dL" },
    { code: "4548-4", text: "糖化血色素", unit: "%" },
    { code: "2093-3", text: "總膽固醇", unit: "mg/dL" }
];
const DIAGNOSES = [
    { code: "E11.9", text: "第二型糖尿病" },
    { code: "I10", text: "高血壓" },
    { code: "J06.9", text: "急性上呼吸道感染" }
];
const DRUGS = [
    { code: "A10BA02", text: "Metformin 500 mg 錠劑" },
    { code: "C08CA01", text: "Amlodipine 5 mg 錠劑" },
    { code: "N02BE01", text: "Acetaminophen 500 mg 錠劑" }
];

// 用一張表的內容產生下拉選單，value 放的是第幾項
function fillSelect(select, items) {
    let html = "";
    for (let i = 0; i < items.length; i++) {
        html += `<option value="${i}">${items[i].text}（${items[i].code}）</option>`;
    }
    select.innerHTML = html;
}

// ---------- 第 4 章：頁面一打開，先把 Encounter 讀進來 ----------
async function init() {
    if (!encounterId) {
        showMessage("網址少了 ?encounter=…。請從「預約掛號」按「開始看診」進來", true);
        return;
    }
    fillSelect(labSelect, LAB_ITEMS);
    fillSelect(dxSelect, DIAGNOSES);
    fillSelect(drugSelect, DRUGS);
    try {
        enc = await fhir("GET", "Encounter/" + encounterId);
        const patient = await fhir("GET", enc.subject.reference);
        let doctor = "";
        if (enc.participant && enc.participant[0].individual) doctor = enc.participant[0].individual.display || "";
        let org = "", orgRef = "";
        if (enc.serviceProvider) { org = enc.serviceProvider.display || ""; orgRef = enc.serviceProvider.reference || ""; }
        visitHeader.innerHTML =
            `<div class="fs-4 fw-bold">${esc(patientName(patient))}　${genderText(patient.gender)}　${esc(patient.birthDate)}</div>
       <div>${esc(org)}・${esc(doctor)}・${showTime(enc.period.start)} 開始・${enc.status === "finished" ? "已結束" : "看診中"}</div>
       <div class="mt-1">${idTag(enc)}　${idTag(patient)}　<code class="text-secondary small">${esc(enc.appointment ? enc.appointment[0].reference : "")}</code>　<code class="text-secondary small">${esc(orgRef)}</code></div>`;
        if (enc.status === "finished") {
            showMessage("這次看診已經結束，不能再修改。可以到就診紀錄查看");
            for (const b of document.querySelectorAll("button")) b.disabled = true;
        }
        loadLabs();
        loadConditions();
        loadMedications();
    } catch (err) {
        showMessage("讀取失敗：" + err.message, true);
    }
}

// ---------- 第 5 章：檢驗 ----------
// 開檢驗單。item 是 LAB_ITEMS 裡的一項
async function orderLab(item) {
    const sr = {
        resourceType: "ServiceRequest",
        status: "active",
        intent: "order",
        code: cc("http://loinc.org", item.code, item.text),
        subject: enc.subject,
        encounter: { reference: "Encounter/" + enc.id },
        authoredOn: new Date().toISOString()
    };
    const saved = await fhir("POST", "ServiceRequest", sr);
    return saved;          // 登錄結果時還要用到
}

// 登錄檢驗結果。sr 是那張檢驗單
async function saveResult(sr, item, value) {
    const obs = {
        resourceType: "Observation",
        status: "final",
        category: [cc(OBS_CATEGORY, "laboratory")],
        code: sr.code,
        subject: sr.subject,
        encounter: sr.encounter,
        basedOn: [{ reference: "ServiceRequest/" + sr.id }],
        effectiveDateTime: new Date().toISOString(),
        valueQuantity: {
            value: Number(value), unit: item.unit,
            system: "http://unitsofmeasure.org", code: item.unit
        }
    };
    await fhir("POST", "Observation", obs);

    sr.status = "completed";       // 檢驗單也跟著結案
    await fhir("PUT", "ServiceRequest/" + sr.id, sr);
}

// 按鈕：開檢驗單
async function clickOrderLab() {
    try {
        await orderLab(LAB_ITEMS[labSelect.value]);
        loadLabs();
    } catch (err) {
        showMessage("開檢驗單失敗：" + err.message, true);
    }
}

// 按鈕：登錄某一張檢驗單的結果
async function clickSaveResult(srId) {
    const sr = labOrders[srId];
    const value = document.getElementById("result-" + srId).value;
    if (value === "") {
        showMessage("請先輸入檢驗數值", true);
        return;
    }
    // 用檢驗單上的代碼，回頭找它是 LAB_ITEMS 裡的哪一項（為了拿單位）
    let item = null;
    for (const it of LAB_ITEMS) {
        if (it.code === sr.code.coding[0].code) item = it;
    }
    try {
        await saveResult(sr, item, value);
        loadLabs();
    } catch (err) {
        showMessage("登錄結果失敗：" + err.message, true);
    }
}

// 列出這次看診的檢驗單與結果
async function loadLabs() {
    const orders = await fhir("GET", "ServiceRequest?encounter=" + enc.id);
    const results = await fhir("GET", "Observation?encounter=" + enc.id);
    // 先把結果照「它是哪一張檢驗單的」整理好
    const resultOf = {};
    for (const e of results.entry || []) {
        const obs = e.resource;
        if (obs.basedOn) resultOf[obs.basedOn[0].reference] = obs;
    }
    let html = "";
    for (const e of orders.entry || []) {
        const sr = e.resource;
        labOrders[sr.id] = sr;
        const obs = resultOf["ServiceRequest/" + sr.id];
        let resultCell;
        if (obs) {
            resultCell = `<b>${obs.valueQuantity.value}</b> ${esc(obs.valueQuantity.unit)}　${idTag(obs)}`;
        } else if (enc.status === "finished") {
            resultCell = "尚無結果";
        } else {
            resultCell = `<div class="input-group input-group-sm" style="max-width:220px">
        <input id="result-${sr.id}" type="number" step="any" class="form-control" placeholder="數值">
        <button class="btn btn-outline-primary" onclick="clickSaveResult('${sr.id}')">登錄結果</button></div>`;
        }
        html += `<tr><td>${idTag(sr)}</td><td>${esc(sr.code.text)}</td><td>${sr.status === "completed" ? "已完成" : "等待結果"}</td><td>${resultCell}</td></tr>`;
    }
    labRows.innerHTML = html || '<tr><td colspan="4" class="text-muted">還沒有檢驗單</td></tr>';
}

// ---------- 第 6 章：診斷 ----------
// dx 是 DIAGNOSES 裡的一項
async function addCondition(dx) {
    const cond = {
        resourceType: "Condition",
        clinicalStatus: cc(SYS_CLINICAL, "active"),
        verificationStatus: cc(SYS_VERIFY, "confirmed"),
        category: [cc(SYS_CATEGORY, "encounter-diagnosis")],
        code: cc(SYS_ICD10, dx.code, dx.text),
        subject: enc.subject,
        encounter: { reference: "Encounter/" + enc.id },
        recordedDate: new Date().toISOString()
    };
    await fhir("POST", "Condition", cond);
}

async function clickAddCondition() {
    try {
        await addCondition(DIAGNOSES[dxSelect.value]);
        loadConditions();
    } catch (err) {
        showMessage("加診斷失敗：" + err.message, true);
    }
}

async function loadConditions() {
    const bundle = await fhir("GET", "Condition?encounter=" + enc.id);
    let html = "";
    for (const e of bundle.entry || []) {
        const c = e.resource;
        html += `<tr><td>${idTag(c)}</td><td>${esc(c.code.coding[0].code)}</td><td>${esc(c.code.text)}</td></tr>`;
    }
    conditionRows.innerHTML = html || '<tr><td colspan="3" class="text-muted">還沒有診斷</td></tr>';
}

// ---------- 第 6 章：處方 ----------
async function addMedication(drug, howToTake, quantity) {
    const mr = {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        medicationCodeableConcept:
            cc("http://www.whocc.no/atc", drug.code, drug.text),
        subject: enc.subject,
        encounter: { reference: "Encounter/" + enc.id },
        authoredOn: new Date().toISOString(),
        dosageInstruction: [{ text: howToTake }],
        dispenseRequest: {
            quantity: { value: Number(quantity), unit: "錠" }
        }
    };
    await fhir("POST", "MedicationRequest", mr);
}

async function clickAddMedication() {
    if (!howInput.value || !qtyInput.value) {
        showMessage("吃法與數量都要填", true);
        return;
    }
    try {
        await addMedication(DRUGS[drugSelect.value], howInput.value, qtyInput.value);
        loadMedications();
    } catch (err) {
        showMessage("開處方失敗：" + err.message, true);
    }
}

async function loadMedications() {
    const bundle = await fhir("GET", "MedicationRequest?encounter=" + enc.id);
    let html = "";
    for (const e of bundle.entry || []) {
        const m = e.resource;
        html += `<tr><td>${idTag(m)}</td><td>${esc(m.medicationCodeableConcept.text)}</td>
      <td>${esc(m.dosageInstruction[0].text)}</td>
      <td>${m.dispenseRequest.quantity.value} ${esc(m.dispenseRequest.quantity.unit)}</td></tr>`;
    }
    medRows.innerHTML = html || '<tr><td colspan="4" class="text-muted">還沒有處方</td></tr>';
}

// ---------- 第 4 章：結束看診，兩張單子一起更新 ----------
async function finishVisit() {
    if (!confirm("結束之後就不能再修改。確定要結束看診嗎？")) return;
    try {
        const enc = await fhir("GET", "Encounter/" + encounterId);
        enc.status = "finished";
        enc.period.end = new Date().toISOString();
        await fhir("PUT", "Encounter/" + encounterId, enc);

        // "Appointment/678" → "678"
        const apptId = enc.appointment[0].reference.split("/")[1];
        await setAppointmentStatus(apptId, "fulfilled");

        location.href = "record.html?encounter=" + encounterId;
    } catch (err) {
        showMessage("結束看診失敗：" + err.message, true);
    }
}

init();
