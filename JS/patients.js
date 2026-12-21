// js/patients.js：病患管理（第 2 章）

const nameInput = document.getElementById("nameInput");
const genderSelect = document.getElementById("genderSelect");
const birthInput = document.getElementById("birthInput");
const mrnInput = document.getElementById("mrnInput");
const keyword = document.getElementById("keyword");
const patientRows = document.getElementById("patientRows");
const formTitle = document.getElementById("formTitle");
const cancelButton = document.getElementById("cancelButton");

const clinicLine = document.getElementById("clinicLine");

let clinic = null;             // 自己的診所（Organization），頁面載入時讀進來
let editingId = null;          // 正在編輯哪一位；null 表示新增

// 儲存：新增用 POST，編輯用 PUT
async function savePatient() {
  if (!nameInput.value || !mrnInput.value) {
    showMessage("姓名與病歷號都要填", true);
    return;
  }
  if (!clinic) {
    showMessage("還沒有診所資料。請先到首頁按「建立示範診所與醫師」", true);
    return;
  }
  const patient = {
    resourceType: "Patient",
    identifier: [{ system: MRN_SYSTEM, value: mrnInput.value }],
    name: [{ text: nameInput.value }],
    gender: genderSelect.value,
    // 這位病人是哪一家機構的病人
    managingOrganization: { reference: "Organization/" + clinic.id, display: clinic.name }
  };
  if (birthInput.value) patient.birthDate = birthInput.value;

  try {
    if (editingId) {
      patient.id = editingId;     // PUT 的內容一定要帶 id
      await fhir("PUT", "Patient/" + editingId, patient);
      showMessage("已更新");
    } else {
      const saved = await fhir("POST", "Patient", patient);
      showMessage("已新增，id = " + saved.id);
    }
    resetForm();
    loadPatients();
  } catch (err) {
    showMessage("儲存失敗：" + err.message, true);
  }
}

// 查詢：只找帶有自己記號的病人
async function loadPatients() {
  let query = "Patient?_count=20&identifier=" + MRN_SYSTEM + "|";
  if (keyword.value) query += "&name=" + keyword.value;

  try {
    const bundle = await fhir("GET", query);
    // 沒有結果時 entry 不存在
    const entries = bundle.entry || [];
    let html = "";
    for (const e of entries) {
      const p = e.resource;
      html += `<tr>
        <td>${idTag(p)}</td>
        <td>${esc(patientName(p))}</td>
        <td>${genderText(p.gender)}</td><td>${esc(p.birthDate)}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editPatient('${p.id}')">編輯</button>
          <button class="btn btn-sm btn-outline-danger" onclick="deletePatient('${p.id}')">刪除</button>
          <a class="btn btn-sm btn-outline-secondary" href="record.html?patient=${p.id}">就診紀錄</a>
        </td>
      </tr>`;
    }
    if (entries.length === 0) html = '<tr><td colspan="5" class="text-muted">沒有資料</td></tr>';
    patientRows.innerHTML = html;
  } catch (err) {
    showMessage("查詢失敗：" + err.message, true);
  }
}

// 編輯：把那位病人讀出來，放回左邊的表單
async function editPatient(id) {
  try {
    const p = await fhir("GET", "Patient/" + id);
    nameInput.value = patientName(p);
    genderSelect.value = p.gender || "unknown";
    birthInput.value = p.birthDate || "";
    mrnInput.value = p.identifier[0].value;
    editingId = id;
    formTitle.textContent = "編輯病人 Patient/" + id;
    cancelButton.classList.remove("d-none");
  } catch (err) {
    showMessage("讀取失敗：" + err.message, true);
  }
}

//刪除
async function deletePatient(id) {
  if (!confirm("確定要刪除嗎？")) return;
  try {
    await fhir("DELETE", "Patient/" + id);
    showMessage("已刪除");
    loadPatients();
  } catch (err) {
    showMessage("刪不掉：" + err.message, true);
  }
}

//重整
function resetForm() {
  nameInput.value = "";
  genderSelect.value = "male";
  birthInput.value = "";
  mrnInput.value = "";
  editingId = null;
  formTitle.textContent = "新增病人";
  cancelButton.classList.add("d-none");
}

// 頁面一打開：先把診所讀進來，再列出病人
async function init() {
  try {
    clinic = await getClinic();
    if (clinic) clinicLine.innerHTML = "所屬機構：" + esc(clinic.name) + "　" + idTag(clinic);
    else showMessage("還沒有診所資料。請先到首頁按「建立示範診所與醫師」", true);
  } catch (err) {
    showMessage("讀取診所失敗：" + err.message, true);
  }
  loadPatients();
}

init();
