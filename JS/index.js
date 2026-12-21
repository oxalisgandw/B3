// js/index.js：首頁。輸入自己的代號、檢查伺服器連線、準備示範用的診所與醫師

const serverUrl = document.getElementById("serverUrl");
const myIdInput = document.getElementById("myIdInput");
const serverState = document.getElementById("serverState");
const clinicInfo = document.getElementById("clinicInfo");
const doctorList = document.getElementById("doctorList");

// 「儲存」按鈕：把自己的代號存在瀏覽器裡，然後重新載入頁面
function saveMyId() {
  const id = myIdInput.value.trim();
  // 代號會放進網址與 identifier，所以只收英文、數字、- 和 _
  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    showMessage("代號只能用英文、數字、- 和 _，而且不能空白", true);
    return;
  }
  localStorage.setItem("clinicMyId", id);
  location.reload();       // 重新載入，fhir.js 才會讀到新的代號
}

async function checkServer() {
  serverUrl.textContent = FHIR_BASE;
  try {
    // 每一台 FHIR 伺服器都有 /metadata，回傳它的能力說明
    const cap = await fhir("GET", "metadata");
    serverState.textContent = "連線正常，FHIR 版本 " + cap.fhirVersion;
    serverState.className = "text-success";
  } catch (err) {
    serverState.textContent = "連不上：" + err.message;
    serverState.className = "text-danger";
  }
}

async function loadClinic() {
  try {
    const clinic = await getClinic();
    if (!clinic) {
      clinicInfo.textContent = "還沒有診所，請按下面的按鈕建立。";
      return;
    }
    clinicInfo.textContent = clinic.name + "（Organization/" + clinic.id + "）";
  } catch (err) {
    clinicInfo.textContent = "讀取失敗：" + err.message;
  }
}

async function loadDoctors() {
  try {
    const bundle = await fhir("GET", "Practitioner?identifier=" + DOC_SYSTEM + "|");
    const entries = bundle.entry || [];
    if (entries.length === 0) {
      doctorList.textContent = "還沒有醫師，請按下面的按鈕建立。";
      return;
    }
    const names = [];
    for (const e of entries) names.push(patientName(e.resource) + "（Practitioner/" + e.resource.id + "）");
    doctorList.textContent = "已有 " + entries.length + " 位醫師：" + names.join("、");
  } catch (err) {
    doctorList.textContent = "讀取失敗：" + err.message;
  }
}

// 建立診所（Organization）。已經有了就不再建
async function seedClinic() {
  const bundle = await fhir("GET", "Organization?identifier=" + ORG_SYSTEM + "|");
  if (bundle.entry) return;

  await fhir("POST", "Organization", {
    resourceType: "Organization",
    identifier: [{ system: ORG_SYSTEM, value: "CLINIC" }],
    name: "示範診所",
    active: true
  });
}

// 建立兩位醫師（Practitioner）。已經有了就不再建
async function seedDoctors() {
  const bundle = await fhir("GET", "Practitioner?identifier=" + DOC_SYSTEM + "|");
  if (bundle.entry) return;

  const doctors = [{ no: "D001", name: "陳醫師" },
                   { no: "D002", name: "林醫師" }];
  for (const d of doctors) {
    await fhir("POST", "Practitioner", {
      resourceType: "Practitioner",
      identifier: [{ system: DOC_SYSTEM, value: d.no }],
      name: [{ text: d.name }]
    });
  }
}

// 按鈕：建立示範診所與醫師
async function seedData() {
  if (!MY_ID) {
    showMessage("請先輸入自己的代號並按儲存", true);
    return;
  }
  try {
    await seedClinic();
    await seedDoctors();
    showMessage("示範診所與醫師已經準備好");
    loadClinic();
    loadDoctors();
  } catch (err) {
    showMessage("建立失敗：" + err.message, true);
  }
}

// 頁面一打開
myIdInput.value = MY_ID;
checkServer();
if (MY_ID) {
  loadClinic();
  loadDoctors();
} else {
  // 還沒輸入代號：先不查資料，請使用者輸入
  showMessage("第一次使用：請先在下面輸入自己的代號（學號），再按「儲存」");
  clinicInfo.textContent = "輸入代號之後才會顯示";
  doctorList.textContent = "輸入代號之後才會顯示";
}
