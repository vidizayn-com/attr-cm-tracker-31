// Report eligibility rules check (no test framework needed).
//   node scripts/check-report-eligibility.mjs [--verbose]
// Fixtures: the 18 test patients (T-00..T-17) the business confirmed on 2026-11-24, extended with passing
// values for the new SUT fields, plus the business-doc examples that need the new fields (Ornek 5, 7, 8, 9, 10),
// follow-up/15th-month cases, FLC ratio thresholds and report-number suggestions.
// Business answers of 2026-11-25: hematologist exclusion, BNP stays, ATTRv needs a basis, the 5th report carries
// the hospitalisation / ER check (6-month look-back), modified BMI is a ready value in mg/dl.
import {
  evaluateReportEligibility,
  evaluateReportDocumentData,
  flcStatusFromRatio,
  suggestReportNumber,
  hospitalizationWindow,
} from "../src/lib/reportEligibility.ts";
import { formatPatientSaveError } from "../src/utils/errorUtils.ts";
import { toLocalIsoDate, lastRecordedReportNo, sortReportHistory, snapshotRows } from "../src/lib/reportHistory.ts";

const verbose = process.argv.includes("--verbose");

// Reference patient: every first-report criterion passes (= T-00).
const ref = {
  ntProBnpValue: "800", bnpValue: "", gfr30Value: "55", echoIvsValue: "13",
  hemSerumImmunofixation: "Normal", hemUrineImmunofixation: "Normal", hemFreeLightChain: "Normal",
  nmBoneScintigraphyGrade: "Grade 2", geneticsAnomaly: "ATTRwt",
  // new SUT fields (passing defaults)
  walk6mDistance: "180", nyhaClass: "III", severeLiverFailure: "No", hfTreatmentLastYear: "Yes",
  liverOrHeartTransplant: "No", modifiedBmi: "1250", hemPlasmaElectrophoresis: "Normal",
  hospitalizationLast6M: "No", ivDiureticErLast6M: "No",
};
const P = (over = {}) => ({ ...ref, ...over });

let pass = 0;
let bad = 0;
function expectCase(id, reportNo, over, wantEligible, wantCodes = []) {
  const r = evaluateReportEligibility(P(over), reportNo);
  const codes = r.issues.map((i) => i.code).sort();
  const want = [...wantCodes].sort();
  const ok = r.eligible === wantEligible && JSON.stringify(codes) === JSON.stringify(want);
  ok ? pass++ : bad++;
  console.log(`${ok ? "OK  " : "FAIL"} ${id.padEnd(38)} rapor ${reportNo} -> ${r.eligible ? "CIKAR " : "CIKMAZ"} [${codes.join(", ")}]${ok ? "" : `  beklenen: ${wantEligible ? "CIKAR" : "CIKMAZ"} [${want.join(", ")}]`}`);
  if (verbose) for (const i of r.issues) console.log(`       - (${i.kind}) ${i.message}`);
}
function expectEq(name, got, want) {
  const ok = got === want;
  ok ? pass++ : bad++;
  console.log(`${ok ? "OK  " : "FAIL"} ${name.padEnd(40)} ${got}${ok ? "" : `  beklenen: ${want}`}`);
}

console.log("== Teyitli 18 hasta (Excel T-00..T-17), ilk rapor ==");
expectCase("T-00 referans", 1, {}, true);
expectCase("T-01 NT-proBNP 450", 1, { ntProBnpValue: "450" }, false, ["ntprobnp"]);
expectCase("T-02 yalniz BNP 100", 1, { ntProBnpValue: "", bnpValue: "100" }, false, ["ntprobnp"]);
expectCase("T-03 GFR 27", 1, { gfr30Value: "27" }, false, ["gfr"]);
expectCase("T-04 FLC Abnormal", 1, { hemFreeLightChain: "Abnormal" }, false, ["hem_flc"]);
expectCase("T-05 3. rapor GFR 28", 3, { gfr30Value: "28" }, false, ["gfr"]);
expectCase("T-06 6. rapor GFR 25", 6, { gfr30Value: "25" }, false, ["gfr"]);
expectCase("T-07 serum IFE Abnormal", 1, { hemSerumImmunofixation: "Abnormal" }, false, ["hem_serum"]);
expectCase("T-08 idrar IFE Not Done", 1, { hemUrineImmunofixation: "Not Done" }, false, ["hem_urine"]);
expectCase("T-09 sintigrafi Grade 1", 1, { nmBoneScintigraphyGrade: "Grade 1" }, false, ["scint"]);
expectCase("T-10 genetik Pending", 1, { geneticsAnomaly: "Pending" }, false, ["genetics"]);
// 2026-11-25: ATTRv now needs a recorded basis (the business confirmed T-11 with the basis filled in).
expectCase("T-11 genetik ATTRv + dayanak", 1, { geneticsAnomaly: "ATTRv", attrvBasis: "Pathogenic-Supportive" }, true);
expectCase("T-12 genetik None (12-09: rapor cikmaz)", 1, { geneticsAnomaly: "None" }, false, ["genetics"]);
expectCase("T-13 EF 35 / yas 60 (kriter degil)", 1, { echoEfValue: "35", ef40Value: "35", age65Value: "60" }, true);
expectCase("T-14 NT-proBNP tam 600", 1, { ntProBnpValue: "600" }, false, ["ntprobnp"]);
expectCase("T-15 GFR tam 30", 1, { gfr30Value: "30" }, false, ["gfr"]);
expectCase("T-16 duvar tam 12 mm", 1, { echoIvsValue: "12" }, false, ["wall"]);
expectCase("T-17 NT-proBNP 450 + GFR 27", 1, { ntProBnpValue: "450", gfr30Value: "27" }, false, ["ntprobnp", "gfr"]);

console.log("\n== Dokumandaki ornekler (yeni alanlarla) ==");
expectCase("Ornek 2 FLC orani 2,12", 1, { flcRatio: "2,12", hemFreeLightChain: "Normal" }, false, ["hem_flc"]);
expectCase("Ornek 4 BNP 100", 1, { ntProBnpValue: "", bnpValue: "100", gfr30Value: "40", flcRatio: "0,50" }, false, ["ntprobnp"]);
expectCase("Ornek 5 6dk 85 m", 1, { ntProBnpValue: "", bnpValue: "250", echoIvsValue: "14", gfr30Value: "40", walk6mDistance: "85", flcRatio: "0,50" }, false, ["walk"]);
expectCase("Ornek 7 4. rapor 90 m + NYHA IV", 4, { gfr30Value: "40", walk6mDistance: "90", nyhaClass: "IV" }, false, ["walk", "nyha"]);
expectCase("Ornek 8 5. rapor yatis/acil yok", 5, { gfr30Value: "40", walk6mDistance: "125", hospitalizationLast6M: "", ivDiureticErLast6M: "" }, false, ["hosp", "er"]);
expectCase("Ornek 9 5. rapor yatis var", 5, { gfr30Value: "40", walk6mDistance: "125", hospitalizationLast6M: "Yes" }, false, ["hosp"]);
expectCase("Ornek 10 5. rapor acil var", 5, { gfr30Value: "40", walk6mDistance: "125", ivDiureticErLast6M: "Yes" }, false, ["er"]);

console.log("\n== Cikmasi gereken takip raporlari ==");
expectCase("2. rapor uygun", 2, { gfr30Value: "45", walk6mDistance: "130", nyhaClass: "II" }, true);
expectCase("3. rapor uygun", 3, { gfr30Value: "40", walk6mDistance: "125" }, true);
expectCase("4. rapor uygun", 4, { gfr30Value: "40", walk6mDistance: "125" }, true);
expectCase("5. rapor uygun", 5, { gfr30Value: "40", walk6mDistance: "125" }, true);
expectCase("6. rapor (yatis/acil sorulmaz)", 6, { gfr30Value: "35", walk6mDistance: "130", nyhaClass: "II", hospitalizationLast6M: "Yes", ivDiureticErLast6M: "Yes" }, true);
expectCase("takipte ilk rapor kriterleri aranmaz", 2, { ntProBnpValue: "100", hemFreeLightChain: "Abnormal", nmBoneScintigraphyGrade: "Grade 0", geneticsAnomaly: "Pending", modifiedBmi: "10" }, true);
expectCase("takip: karaciger yetmezligi var", 3, { severeLiverFailure: "Yes" }, false, ["liver"]);
expectCase("takip: karaciger bilgisi yok", 3, { severeLiverFailure: "" }, false, ["liver"]);

console.log("\n== Eksik / belirsiz deger = cikmaz ==");
expectCase("ilk rapor: 6dk girilmemis", 1, { walk6mDistance: "" }, false, ["walk"]);
expectCase("ilk rapor: NYHA girilmemis", 1, { nyhaClass: "" }, false, ["nyha"]);
expectCase("ilk rapor: NYHA IV", 1, { nyhaClass: "IV" }, false, ["nyha"]);
expectCase("ilk rapor: KY tedavisi yok", 1, { hfTreatmentLastYear: "No" }, false, ["hf_year"]);
expectCase("ilk rapor: nakil gecirmis", 1, { liverOrHeartTransplant: "Yes" }, false, ["transplant"]);
expectCase("ilk rapor: mBMI 600 (sinir)", 1, { modifiedBmi: "600" }, false, ["mbmi"]);
expectCase("ilk rapor: plazma EF Abnormal", 1, { hemPlasmaElectrophoresis: "Abnormal" }, false, ["hem_plasma"]);
expectCase("ilk rapor: eski serbest metin 'Negatif'", 1, { hemSerumImmunofixation: "Negatif" }, true);
expectCase("ilk rapor: taninmayan hematoloji metni", 1, { hemSerumImmunofixation: "belki" }, false, ["hem_serum"]);
expectCase("ilk rapor: BNP 150 (sinir) + NT yok", 1, { ntProBnpValue: "", bnpValue: "150" }, false, ["ntprobnp"]);
expectCase("ilk rapor: NT-proBNP yok, BNP 151", 1, { ntProBnpValue: "", bnpValue: "151" }, true);
expectCase("ilk rapor: NT dusuk ama BNP yuksek", 1, { ntProBnpValue: "450", bnpValue: "200" }, true);
expectCase("ilk rapor: duvar cm girilmis (1,3)", 1, { echoIvsValue: "1,3" }, false, ["wall"]);

console.log("\n== Is birimi yanitlari 2026-11-25: hematolog istisnasi ==");
expectCase("serum IFE Abnormal + hematolog disladi", 1, { hemSerumImmunofixation: "Abnormal", hematologistExcluded: "Yes" }, true);
expectCase("FLC Abnormal + hematolog disladi", 1, { hemFreeLightChain: "Abnormal", hematologistExcluded: "Yes" }, true);
expectCase("FLC orani 2,12 + hematolog disladi", 1, { flcRatio: "2,12", hematologistExcluded: "Yes" }, true);
expectCase("dort test Abnormal + hematolog disladi", 1, { hemSerumImmunofixation: "Abnormal", hemUrineImmunofixation: "Abnormal", hemPlasmaElectrophoresis: "Abnormal", hemFreeLightChain: "Abnormal", hematologistExcluded: "Yes" }, true);
expectCase("Abnormal + kutu 'No'", 1, { hemSerumImmunofixation: "Abnormal", hematologistExcluded: "No" }, false, ["hem_serum"]);
expectCase("Abnormal + kutu bos", 1, { hemSerumImmunofixation: "Abnormal", hematologistExcluded: "" }, false, ["hem_serum"]);
expectCase("idrar IFE Not Done + hematolog disladi (12-09: kutu isaretliyse deger onemsiz)", 1, { hemUrineImmunofixation: "Not Done", hematologistExcluded: "Yes" }, true);
expectCase("idrar IFE Not Done, kutu bos", 1, { hemUrineImmunofixation: "Not Done" }, false, ["hem_urine"]);
expectCase("Abnormal + Not Done + hematolog disladi", 1, { hemSerumImmunofixation: "Abnormal", hemUrineImmunofixation: "Not Done", hematologistExcluded: "Yes" }, true);
expectCase("sonuc girilmemis + hematolog disladi", 1, { hemPlasmaElectrophoresis: "", hematologistExcluded: "Yes" }, true);
expectCase("taninmayan metin + hematolog disladi", 1, { hemSerumImmunofixation: "belki", hematologistExcluded: "Yes" }, true);
expectCase("hepsi Normal + hematolog disladi (etkisiz)", 1, { hematologistExcluded: "Yes" }, true);
expectCase("hematolog disladi ama baska kriter basarisiz", 1, { hemSerumImmunofixation: "Abnormal", hematologistExcluded: "Yes", gfr30Value: "27" }, false, ["gfr"]);

console.log("\n== Is birimi yanitlari 2026-11-25: ATTRv dayanagi ==");
expectCase("ATTRv, dayanak yok", 1, { geneticsAnomaly: "ATTRv" }, false, ["attrv_basis"]);
expectCase("ATTRv, dayanak bos metin", 1, { geneticsAnomaly: "ATTRv", attrvBasis: "  " }, false, ["attrv_basis"]);
expectCase("ATTRv + VUS / biyopsi", 1, { geneticsAnomaly: "ATTRv", attrvBasis: "VUS-Biopsy" }, true);
expectCase("ATTRv + patojenik / destekleyici bulgu", 1, { geneticsAnomaly: "ATTRv", attrvBasis: "Pathogenic-Supportive" }, true);
expectCase("ATTRv + taninmayan dayanak", 1, { geneticsAnomaly: "ATTRv", attrvBasis: "baska" }, false, ["attrv_basis"]);
expectCase("ATTRwt + dayanak secili (etkisiz)", 1, { geneticsAnomaly: "ATTRwt", attrvBasis: "VUS-Biopsy" }, true);
expectCase("None + dayanak yok", 1, { geneticsAnomaly: "None" }, false, ["genetics"]);
expectCase("None, 2. rapor (ilk rapor kriteri)", 2, { geneticsAnomaly: "None" }, true);
expectCase("ATTRv dayanaksiz, 2. rapor (ilk rapor kriteri)", 2, { geneticsAnomaly: "ATTRv" }, true);
expectCase("ATTRv dayanaksiz + GFR 27", 1, { geneticsAnomaly: "ATTRv", gfr30Value: "27" }, false, ["attrv_basis", "gfr"]);

console.log("\n== Is birimi yanitlari 2026-11-25: 5. rapora eklenmesi gereken 6 madde ==");
expectCase("5. rapor: GFR girilmemis", 5, { gfr30Value: "" }, false, ["gfr"]);
expectCase("5. rapor: GFR tam 30", 5, { gfr30Value: "30" }, false, ["gfr"]);
expectCase("5. rapor: karaciger bilgisi yok", 5, { severeLiverFailure: "" }, false, ["liver"]);
expectCase("5. rapor: karaciger yetmezligi var", 5, { severeLiverFailure: "Yes" }, false, ["liver"]);
expectCase("5. rapor: 6dk girilmemis", 5, { walk6mDistance: "" }, false, ["walk"]);
expectCase("5. rapor: 6dk tam 100 m", 5, { walk6mDistance: "100" }, false, ["walk"]);
expectCase("5. rapor: NYHA girilmemis", 5, { nyhaClass: "" }, false, ["nyha"]);
expectCase("5. rapor: NYHA IV", 5, { nyhaClass: "IV" }, false, ["nyha"]);
expectCase("5. rapor: yatis bilgisi yok", 5, { hospitalizationLast6M: "" }, false, ["hosp"]);
expectCase("5. rapor: yatis var", 5, { hospitalizationLast6M: "Yes" }, false, ["hosp"]);
expectCase("5. rapor: acil bilgisi yok", 5, { ivDiureticErLast6M: "" }, false, ["er"]);
expectCase("5. rapor: acil var", 5, { ivDiureticErLast6M: "Yes" }, false, ["er"]);
expectCase("5. rapor: alti madde de uygun", 5, { gfr30Value: "31", severeLiverFailure: "No", walk6mDistance: "101", nyhaClass: "I", hospitalizationLast6M: "No", ivDiureticErLast6M: "No" }, true);
expectCase("4. rapor: yatis var sorulmaz", 4, { hospitalizationLast6M: "Yes", ivDiureticErLast6M: "Yes" }, true);

console.log("\n== Is birimi yanitlari 2026-11-25: BNP ve modifiye VKI ==");
expectCase("BNP 151, NT-proBNP yok (gecerli)", 1, { ntProBnpValue: "", bnpValue: "151" }, true);
expectCase("BNP 150 tam esik", 1, { ntProBnpValue: "", bnpValue: "150" }, false, ["ntprobnp"]);
expectCase("mBMI hazir deger 601", 1, { modifiedBmi: "601" }, true);
expectCase("mBMI hazir deger 600 (sinir)", 1, { modifiedBmi: "600" }, false, ["mbmi"]);
expectCase("mBMI virgullu 1250,5", 1, { modifiedBmi: "1250,5" }, true);
expectCase("mBMI girilmemis", 1, { modifiedBmi: "" }, false, ["mbmi"]);

console.log("\n== 5. raporun 6 aylik geriye bakis araligi (9.-15. ay) ==");
const iso = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);
const w1 = hospitalizationWindow("2025-01-10");
expectEq("baslangic 10.01.2025 -> aralik basi", iso(w1 && w1.from), "2025-07-10");
expectEq("baslangic 10.01.2025 -> aralik sonu (5. rapor)", iso(w1 && w1.to), "2026-01-10");
const w2 = hospitalizationWindow("2025-08-31");
expectEq("baslangic 31.08.2025 -> aralik basi (ay sonu)", iso(w2 && w2.from), "2026-02-28");
expectEq("baslangic 31.08.2025 -> aralik sonu", iso(w2 && w2.to), "2026-08-31");
expectEq("baslangic tarihi yok -> aralik yok", String(hospitalizationWindow(null)), "null");
expectEq("gecersiz tarih -> aralik yok", String(hospitalizationWindow("abc")), "null");

console.log("\n== SERBEST HAFIF ZINCIR (SUT: <0,25 / >1,62; GFR<45 ise >=2,0) ==");
expectEq("0,25 / GFR 60", flcStatusFromRatio(0.25, 60), "Normal");
expectEq("0,24 / GFR 60", flcStatusFromRatio(0.24, 60), "Abnormal");
expectEq("1,62 / GFR 60", flcStatusFromRatio(1.62, 60), "Normal");
expectEq("1,63 / GFR 60", flcStatusFromRatio(1.63, 60), "Abnormal");
expectEq("1,8 / GFR 40 (12-09: GFR istisnasi yok)", flcStatusFromRatio(1.8, 40), "Abnormal");
expectEq("1,62 / GFR 40", flcStatusFromRatio(1.62, 40), "Normal");
expectEq("1,8 / GFR 45", flcStatusFromRatio(1.8, 45), "Abnormal");
expectEq("1,8 / GFR bilinmiyor", flcStatusFromRatio(1.8, null), "Abnormal");
expectCase("FLC 1,8 + GFR 40 (istisna kaldirildi)", 1, { flcRatio: "1,8", gfr30Value: "40" }, false, ["hem_flc"]);
expectCase("FLC 1,8 + GFR 55", 1, { flcRatio: "1,8", gfr30Value: "55" }, false, ["hem_flc"]);

console.log("\n== Rapor numarasi onerisi (ilk rapor 10.01.2025, 3 ayda bir) ==");
const day = (y, m, d) => new Date(y, m - 1, d);
const cases = [
  [day(2025, 1, 10), 1], [day(2025, 2, 10), 1], [day(2025, 3, 10), 2], [day(2025, 4, 10), 2], [day(2025, 7, 10), 3],
  [day(2025, 10, 10), 4], [day(2026, 1, 10), 5], [day(2026, 4, 10), 6], [day(2026, 7, 10), 7],
];
for (const [today, want] of cases) {
  expectEq(`bugun ${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`, suggestReportNumber("2025-01-10", today), want);
}
expectEq("baslangic tarihi yok", suggestReportNumber(null, day(2026, 1, 10)), 1);

// With a last-report date the suggestion is the number after that report, so an early or late renewal is not mis-numbered.
console.log("\n== Rapor numarasi onerisi: son rapor tarihi varsa onun ardindan (ilk rapor 10.01.2025) ==");
const sug = (today, last) => suggestReportNumber("2025-01-10", today, last);
expectEq("zamaninda: 3. rapor 10.07.2025, bugun 10.10.2025", sug(day(2025, 10, 10), "2025-07-10"), 4);
expectEq("erken yenileme: 2. rapor 10.04.2025, bugun 20.05.2025", sug(day(2025, 5, 20), "2025-04-10"), 3);
expectEq("  ayni gun son rapor olmadan takvimden (eski davranis)", sug(day(2025, 5, 20), undefined), 2);
expectEq("gec yenileme: 2. rapor 10.04.2025, bugun 15.09.2025", sug(day(2025, 9, 15), "2025-04-10"), 3);
expectEq("  ayni gun son rapor olmadan takvimden (eski davranis)", sug(day(2025, 9, 15), undefined), 4);
expectEq("ilk rapor yeni verildi (son rapor = baslangic)", sug(day(2025, 1, 10), "2025-01-10"), 2);
expectEq("son rapor slotundan 1 ay gec: 4. rapor 10.11.2025", sug(day(2026, 1, 10), "2025-11-10"), 5);
expectEq("son rapor saat dilimli metin (T00:00:00.000Z)", sug(day(2025, 10, 10), "2025-07-10T00:00:00.000Z"), 4);
expectEq("son rapor baslangictan once -> takvimden", sug(day(2025, 7, 10), "2024-12-01"), 3);
expectEq("gecersiz son rapor tarihi -> takvimden", sug(day(2025, 7, 10), "abc"), 3);
expectEq("son rapor null -> takvimden", sug(day(2025, 7, 10), null), 3);
expectEq("baslangic yok, son rapor var -> 1", suggestReportNumber(null, day(2025, 7, 10), "2025-04-10"), 1);

// Patient save errors: say what the server said (an empty / malformed email used to be reported as "another record has this email").
console.log("\n== Hasta kayit hatasi cevirisi (formatPatientSaveError) ==");
const realConsoleError = console.error;
function saveErr(raw) {
  console.error = () => {}; // the formatter logs the raw error for developers
  try { return formatPatientSaveError(new Error(raw), "check"); } finally { console.error = realConsoleError; }
}
function expectMsg(raw, mustHave, mustNotHave) {
  const r = saveErr(raw);
  const ok = r.userMessage.includes(mustHave) && (!mustNotHave || !r.userMessage.includes(mustNotHave));
  ok ? pass++ : bad++;
  console.log(`${ok ? "OK  " : "FAIL"} ${raw.padEnd(40)} -> ${r.userMessage}`);
}
expectMsg("email cannot be empty", "cannot be saved empty", "Another record");
expectMsg("email must be a valid email", "not in a valid format", "Another record");
expectMsg("Another doctor already has this email address", "already has this email address");
expectMsg("A patient with this email already exists", "already has this email address");
expectMsg("Something already exists", "already has this email address");
expectMsg("Another doctor already has this phone number", "already has this phone number");
expectMsg("contactNumber must be unique", "already has this phone number");
expectMsg("This attribute must be unique", "An error occurred while saving", "Another record");
expectMsg("contactNumber is a required field", "An error occurred while saving", "Another record");
expectMsg("Failed to fetch", "communication error");
expectMsg("Forbidden", "do not have permission");
expectMsg("boom", "An error occurred while saving");
const cardio = saveErr("Primary Cardiologist is required");
expectEq("birincil kardiyolog eksik -> eksik alan listesi", cardio.missingFields && cardio.missingFields.length === 1 ? "evet" : "hayir", "evet");

// Not SUT rules: what the PDF itself needs. Treatment Details for every report; the echo block for the first report only,
// so renewals (report 2+, e.g. Report Tracker patients) are not blocked by the diagnosis work-up.
console.log("\n== Rapor belgesi verisi (SUT disi): Treatment Details + ilk raporda eko ==");
const echoFull = { echoEfValue: "55", echoPwValue: "12", echoLaValue: "42", echoSddValue: "Grade I" };
function expectDoc(id, reportNo, cf, details, wantCodes) {
  const issues = evaluateReportDocumentData(cf, details, reportNo);
  const codes = issues.map((i) => i.code).sort();
  const want = [...wantCodes].sort();
  const ok = JSON.stringify(codes) === JSON.stringify(want);
  ok ? pass++ : bad++;
  console.log(`${ok ? "OK  " : "FAIL"} ${id.padEnd(38)} rapor ${reportNo} -> [${codes.join(", ")}]${ok ? "" : `  beklenen: [${want.join(", ")}]`}`);
  if (verbose) for (const i of issues) console.log(`       - (${i.kind}) ${i.message}`);
  return issues;
}
expectDoc("ilk rapor: eko + tedavi notu tam", 1, echoFull, "tedavi notu", []);
expectDoc("ilk rapor: eko yok", 1, {}, "tedavi notu", ["doc_echo"]);
const partial = expectDoc("ilk rapor: eko kismen dolu", 1, { echoEfValue: "55", echoSddValue: "Grade I" }, "tedavi notu", ["doc_echo"]);
expectEq("  mesajda yalniz eksik alanlar (PW, LA)", partial[0] && partial[0].message.includes("missing: PW, LA.") ? "evet" : "hayir", "evet");
expectDoc("ilk rapor: tedavi notu yok", 1, echoFull, "", ["doc_treatment"]);
expectDoc("ilk rapor: ikisi de yok", 1, {}, undefined, ["doc_echo", "doc_treatment"]);
expectDoc("2. rapor: eko yok, not var -> sorun yok", 2, {}, "tedavi notu", []);
expectDoc("3. rapor: eko yok, not var -> sorun yok", 3, {}, "tedavi notu", []);
expectDoc("5. rapor: eko yok, not var -> sorun yok", 5, {}, "tedavi notu", []);
expectDoc("8. rapor: eko yok, not var -> sorun yok", 8, {}, "tedavi notu", []);
expectDoc("2. rapor: tedavi notu yok", 2, {}, "", ["doc_treatment"]);
expectDoc("2. rapor: tedavi notu yalniz bosluk", 2, {}, "   \n ", ["doc_treatment"]);
expectDoc("2. rapor: tedavi notu null", 2, {}, null, ["doc_treatment"]);
expectDoc("gecersiz rapor no 0 -> ilk rapor gibi", 0, {}, "not", ["doc_echo"]);
expectDoc("gecersiz rapor no NaN -> ilk rapor gibi", Number.NaN, {}, "not", ["doc_echo"]);
expectDoc("rapor no 1,9 -> 1", 1.9, {}, "not", ["doc_echo"]);
expectDoc("rapor no 2,7 -> 2", 2.7, {}, "not", []);

// ---- rapor gecmisi (src/lib/reportHistory.ts): kayitli numara, yerel tarih, siralama, dayanak degerler ----
// Kayitli numara varsa oneri ondan devam eder ve tarih hesabinin onune gecer.
expectEq("oneri: kayitli no 1 -> 2", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", 1), 2);
expectEq("oneri: kayitli no 4 -> 5 (tarihe gore 9 olurdu)", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", 4), 5);
expectEq("oneri: kayitli no var, baslangic tarihi yok", suggestReportNumber(null, new Date(2026, 10, 25), null, 3), 4);
expectEq("oneri: kayitli no yok (null) -> tarih hesabi", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", null), 9);
expectEq("oneri: kayitli no verilmedi -> eski davranis", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10"), 9);
expectEq("oneri: kayitli no 0 yok sayilir", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", 0), 9);
expectEq("oneri: kayitli no 2,5 yok sayilir", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", 2.5), 9);
expectEq("oneri: kayitli no NaN yok sayilir", suggestReportNumber("2025-01-10", new Date(2026, 10, 25), "2026-10-10", Number.NaN), 9);

expectEq("en yuksek kayitli no: gecmis bos", lastRecordedReportNo([]), null);
expectEq("en yuksek kayitli no: 2, 5, 3 -> 5", lastRecordedReportNo([{ reportNo: 2 }, { reportNo: 5 }, { reportNo: 3 }]), 5);
expectEq("en yuksek kayitli no: tekrar basim yukseltmez", lastRecordedReportNo([{ reportNo: 3 }, { reportNo: 3 }]), 3);
expectEq("en yuksek kayitli no: gecersiz degerler atlanir", lastRecordedReportNo([{ reportNo: 0 }, { reportNo: -1 }, { reportNo: Number.NaN }, { reportNo: 2.5 }]), null);

// Rapor tarihi yerel takvim gunudur (toISOString UTC verir; gece 00:00-03:00 arasi onceki gun olurdu).
expectEq("yerel tarih: gece yarisindan sonra", toLocalIsoDate(new Date(2026, 11, 3, 0, 30)), "2026-12-03");
expectEq("yerel tarih: ayin son gunu, 23:59", toLocalIsoDate(new Date(2026, 0, 31, 23, 59)), "2026-01-31");
expectEq("yerel tarih: tek haneli ay ve gun sifirla doldurulur", toLocalIsoDate(new Date(2026, 2, 5, 12)), "2026-03-05");

const hist = [
  { id: 1, reportNo: 1, reportDate: "2026-01-10" },
  { id: 3, reportNo: 2, reportDate: "2026-04-10" },
  { id: 2, reportNo: 2, reportDate: "2026-04-10" },
  { id: 4, reportNo: 3, reportDate: "2026-07-10" },
];
expectEq("gecmis sirasi: en yeni once", sortReportHistory(hist).map((h) => h.id).join(","), "4,3,2,1");
expectEq("gecmis sirasi: girdi listesini degistirmez", hist.map((h) => h.id).join(","), "1,3,2,4");

const snapRows = snapshotRows({
  clinicalFindings: { gfr30Value: "52", walk6mDistance: "170", nyhaClass: "II", severeLiverFailure: "No", ntProBnpValue: "", hospitalizationLast6M: undefined, hematologistExcluded: "Yes" },
});
expectEq(
  "dayanak degerler: yalniz dolu olanlar, sabit sirada",
  snapRows.map((r) => `${r.label}=${r.value}`).join("|"),
  "GFR=52|6-Minute Walk Distance (m)=170|NYHA Class=II|Severe Liver Failure=No|Hematologist Excluded Gammopathy=Yes",
);
expectEq("dayanak degerler: boolean Yes/No yazilir", snapshotRows({ clinicalFindings: { hematologistExcluded: true } }).map((r) => r.value).join(","), "Yes");
expectEq("dayanak degerler: anlik goruntu yok (null)", snapshotRows(null).length, 0);
expectEq("dayanak degerler: klinik bulgu yok", snapshotRows({ treatmentDetails: "x" }).length, 0);

console.log(`\nOZET: ${pass} gecti, ${bad} kaldi`);
process.exit(bad ? 1 : 0);
