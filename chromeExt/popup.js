// ==== CONFIG & GLOBAL STATE ====

let surveyConfig = null;
let PREVIEW_SEPARATOR = " - ";
let PREVIEW_FALLBACK = "Prázdný report";

const PART_KEYS = ["date", "greeting", "extra", "calc"];

let SURVEY_CODE = "";
let answerSeq = 0;
let currentAnswerId = null;

let customPageOverrides = {};
let lastPageParts = {};
let currentPageOrder = [];

let fieldInstances = [];
let pageDivs = [];
let visiblePageIndices = [];

let currentPage = 1;
let maxPage = 1;
let isLocked = false;

// DOM refs
let pagesContainer;
let summaryPage;
let previewDiv;
let nextPageButton;
let prevPageButton;
let pageDots;
let copyButton;
let exportXmlButton;
let confirmCheckbox;

// ==== LOAD CONFIG ====

async function loadSurveyConfig() {
  try {
    const url = chrome.runtime.getURL("survey-config.json");
    const res = await fetch(url);
    surveyConfig = res.ok ? await res.json() : null;
  } catch (e) {
    console.error("Failed to load survey-config.json", e);
    surveyConfig = null;
  }
}

function ensureSurveyConfig() {
  if (!surveyConfig) {
    surveyConfig = {
      code: "",
      preview: { separator: " - ", fallback: "Prázdný report" },
      pages: []
    };
  }
  if (!surveyConfig.preview) {
    surveyConfig.preview = { separator: " - ", fallback: "Prázdný report" };
  }
  if (!Array.isArray(surveyConfig.pages)) surveyConfig.pages = [];

  PREVIEW_SEPARATOR = surveyConfig.preview.separator || " - ";
  PREVIEW_FALLBACK = surveyConfig.preview.fallback || "Prázdný report";

  // CODE from builder
  SURVEY_CODE = surveyConfig.code || "";
}

// ==== RENDERING FROM CONFIG ====

function renderSurveyFromConfig() {
  pagesContainer.innerHTML = "";
  fieldInstances = [];
  pageDivs = [];

  const pages = surveyConfig.pages;

  if (!pages.length) {
    const info = document.createElement("p");
    info.className = "info-text";
    info.textContent =
      "Žádné stránky v konfiguraci. V builderu přidejte stránky a otázky.";
    pagesContainer.appendChild(info);
    return;
  }

  pages.forEach((page, pIdx) => {
    const pageDiv = document.createElement("div");
    pageDiv.className = "page";
    pageDiv.dataset.pageIndex = String(pIdx);
    pageDiv.style.display = "none";

    const titleEl = document.createElement("h3");
    titleEl.textContent = page.title || `Stránka ${pIdx + 1}`;
    pageDiv.appendChild(titleEl);

    const fields = Array.isArray(page.fields) ? page.fields : [];

    fields.forEach((field, fIdx) => {
      const fi = createFieldInstance(pageDiv, page, pIdx, field, fIdx);
      fieldInstances.push(fi);
    });

    pagesContainer.appendChild(pageDiv);
    pageDivs.push(pageDiv);
  });
}

// ==== CALC EVALUATION (NO eval / Function) ====

function evaluateCalc(tokens, rawValues) {
  const numbers = [];
  let rawIndex = 0;

  tokens.forEach((t) => {
    if (t === "n") {
      const raw = rawValues[rawIndex++] ?? "";
      const n = parseFloat(raw);
      numbers.push(Number.isFinite(n) ? n : 0);
    }
  });

  if (!numbers.length) {
    return { expr: "", result: null, valid: false };
  }

  const exprParts = [];
  let numIndex = 0;
  tokens.forEach((t) => {
    if (t === "n") {
      exprParts.push(String(numbers[numIndex++]));
    } else {
      exprParts.push(t);
    }
  });
  const expr = exprParts.join(" ");

  // simple left-to-right evaluation: n op n op n...
  let result = numbers[0];
  numIndex = 1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "+" || t === "-" || t === "*" || t === "/") {
      const n = numbers[numIndex++] ?? 0;
      if (t === "+") result += n;
      else if (t === "-") result -= n;
      else if (t === "*") result *= n;
      else if (t === "/") result = result / n;
    }
  }

  const valid = Number.isFinite(result);
  return { expr, result, valid };
}

// ==== FIELD CREATION ====

function createFieldInstance(pageDiv, pageConfig, pIdx, fieldConfig, fIdx) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";

  const type = fieldConfig.type || "text";

  const includeInPreview =
    fieldConfig.includeInPreview === true ||
    (typeof fieldConfig.previewKey === "string" &&
      fieldConfig.previewKey.length > 0);

  const fieldInstance = {
    pageIndex: pIdx,
    fieldIndex: fIdx,
    fieldConfig,
    type,
    includeInPreview,
    elements: {},
    options: null // radio options, if any
  };

  const defaultValue =
    fieldConfig.defaultValue !== undefined ? fieldConfig.defaultValue : "";

  // --- TEXT ---
  if (type === "text") {
    const labelEl = document.createElement("label");
    labelEl.textContent = fieldConfig.label || "Text:";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = fieldConfig.placeholder || "";
    if (defaultValue !== "") input.value = String(defaultValue);

    labelEl.appendChild(input);
    wrapper.appendChild(labelEl);

    fieldInstance.elements.input = input;
    input.addEventListener("input", () => updatePreview(pIdx));
  }

  // --- DATE ---
  else if (type === "date") {
    const labelEl = document.createElement("label");
    labelEl.textContent = fieldConfig.label || "Datum:";

    const input = document.createElement("input");
    input.type = "date";

    if (typeof defaultValue === "string" && defaultValue.length) {
      const dv = defaultValue.toLowerCase();
      if (dv === "today") {
        const d = new Date();
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        input.value = `${yyyy}-${mm}-${dd}`;
      } else {
        input.value = defaultValue;
      }
    }

    labelEl.appendChild(input);
    wrapper.appendChild(labelEl);

    fieldInstance.elements.input = input;
    input.addEventListener("input", () => updatePreview(pIdx));
  }

  // --- RADIO ---
  else if (type === "radio") {
    const titleDiv = document.createElement("div");
    titleDiv.className = "field-title";
    titleDiv.textContent = fieldConfig.label || "Výběr:";
    wrapper.appendChild(titleDiv);

    const groupDiv = document.createElement("div");
    groupDiv.className = "radio-group";

    const options =
      Array.isArray(fieldConfig.options) && fieldConfig.options.length
        ? fieldConfig.options
        : [
            {
              label: "A",
              value: "A",
              previewText: "Možnost A",
              default: true
            },
            {
              label: "B",
              value: "B",
              previewText: "Možnost B",
              default: false
            }
          ];

    fieldInstance.options = options;

    const anyDefaultOpt = options.some((o) => o.default);
    const fieldLevelDefault =
      defaultValue !== "" ? String(defaultValue) : null;

    options.forEach((opt, optIdx) => {
      const optLabel = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = `field-radio-${pIdx}-${fIdx}`;
      const val = opt.value || opt.label || "";
      radio.value = val;

      let checked = false;
      if (opt.default) {
        checked = true;
      } else if (
        !anyDefaultOpt &&
        fieldLevelDefault &&
        fieldLevelDefault === val
      ) {
        checked = true;
      }
      if (checked) radio.checked = true;

      optLabel.appendChild(radio);
      optLabel.appendChild(
        document.createTextNode(
          " " + (opt.label || opt.value || `Možnost ${optIdx + 1}`)
        )
      );
      groupDiv.appendChild(optLabel);

      radio.addEventListener("change", () => updatePreview(pIdx));
    });

    wrapper.appendChild(groupDiv);
    fieldInstance.elements.radios = groupDiv.querySelectorAll(
      "input[type='radio']"
    );
  }

  // --- CALC (formula or ellipsoid) ---
  else if (type === "calc") {
    const mode = fieldConfig.calcMode || "formula"; // "formula" | "ellipsoid"

    const titleDiv = document.createElement("div");
    titleDiv.className = "field-title";
    titleDiv.textContent =
      fieldConfig.label ||
      (mode === "ellipsoid" ? "Objem elipsoidu:" : "Výpočet:");
    wrapper.appendChild(titleDiv);

    // ----- ELLIPSOID MODE -----
    if (mode === "ellipsoid") {
      const calcWrap = document.createElement("div");
      calcWrap.className = "calc-wrapper";

      const aInput = document.createElement("input");
      aInput.type = "number";
      aInput.placeholder = "a";
      aInput.className = "calc-input";

      const bInput = document.createElement("input");
      bInput.type = "number";
      bInput.placeholder = "b";
      bInput.className = "calc-input";

      const cInput = document.createElement("input");
      cInput.type = "number";
      cInput.placeholder = "c";
      cInput.className = "calc-input";

      calcWrap.appendChild(document.createTextNode("a: "));
      calcWrap.appendChild(aInput);
      calcWrap.appendChild(document.createTextNode("  b: "));
      calcWrap.appendChild(bInput);
      calcWrap.appendChild(document.createTextNode("  c: "));
      calcWrap.appendChild(cInput);

      const eqSpan = document.createElement("span");
      eqSpan.textContent = "  =>  ";
      calcWrap.appendChild(eqSpan);

      const resultSpan = document.createElement("span");
      resultSpan.className = "calc-result";
      resultSpan.textContent = "—";
      calcWrap.appendChild(resultSpan);

      const help = document.createElement("p");
      help.style.fontSize = "12px";
      help.style.color = "#555";
      help.textContent =
        "Objem elipsoidu: V = 4/3 · π · a · b · c. Zadejte délky tří poloos.";
      wrapper.appendChild(calcWrap);
      wrapper.appendChild(help);

      fieldInstance.elements.aInput = aInput;
      fieldInstance.elements.bInput = bInput;
      fieldInstance.elements.cInput = cInput;
      fieldInstance.elements.resultSpan = resultSpan;
      fieldInstance.elements.calcMode = "ellipsoid";

      const computeEllipsoid = () => {
        const a = parseFloat(aInput.value);
        const b = parseFloat(bInput.value);
        const c = parseFloat(cInput.value);

        const aa = Number.isFinite(a) ? a : 0;
        const bb = Number.isFinite(b) ? b : 0;
        const cc = Number.isFinite(c) ? c : 0;

        const volume = (4 / 3) * Math.PI * aa * bb * cc;
        const valid =
          aa > 0 && bb > 0 && cc > 0 && Number.isFinite(volume);

        if (valid) {
          resultSpan.textContent = volume.toFixed(2);
        } else {
          resultSpan.textContent = "—";
        }
        updatePreview(pIdx);
      };

      aInput.addEventListener("input", computeEllipsoid);
      bInput.addEventListener("input", computeEllipsoid);
      cInput.addEventListener("input", computeEllipsoid);
    }

    // ----- GENERIC FORMULA MODE -----
    else {
      const formula = (fieldConfig.formula || "n + n").trim();
      const tokens = formula.split(/\s+/); // e.g. ["n","+","n","*","n"]

      const calcWrap = document.createElement("div");
      calcWrap.className = "calc-wrapper";

      const inputs = [];
      tokens.forEach((tok) => {
        if (tok === "n") {
          const input = document.createElement("input");
          input.type = "number";
          input.className = "calc-input";
          input.placeholder = "0";
          if (
            defaultValue !== "" &&
            inputs.length === 0 &&
            !isNaN(parseFloat(defaultValue))
          ) {
            input.value = String(defaultValue);
          }
          inputs.push(input);
          calcWrap.appendChild(input);
        } else {
          const span = document.createElement("span");
          span.textContent = " " + tok + " ";
          calcWrap.appendChild(span);
        }
      });

      const eqSpan = document.createElement("span");
      eqSpan.textContent = " = ";
      calcWrap.appendChild(eqSpan);

      const resultSpan = document.createElement("span");
      resultSpan.className = "calc-result";
      resultSpan.textContent = "—";
      calcWrap.appendChild(resultSpan);

      wrapper.appendChild(calcWrap);

      fieldInstance.elements.inputs = inputs;
      fieldInstance.elements.resultSpan = resultSpan;
      fieldInstance.elements.formulaTokens = tokens;
      fieldInstance.elements.calcMode = "formula";

      const compute = () => {
        const rawValues = inputs.map((inp) => inp.value);
        const { expr, result, valid } = evaluateCalc(tokens, rawValues);
        if (valid) resultSpan.textContent = result;
        else resultSpan.textContent = "—";
        updatePreview(pIdx);
      };

      inputs.forEach((inp) => inp.addEventListener("input", compute));
      compute(); // initial
    }
  }

  // --- FALLBACK TEXT ---
  else {
    const labelEl = document.createElement("label");
    labelEl.textContent = fieldConfig.label || "Text:";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = fieldConfig.placeholder || "";
    if (defaultValue !== "") input.value = String(defaultValue);

    labelEl.appendChild(input);
    wrapper.appendChild(labelEl);
    fieldInstance.elements.input = input;
    input.addEventListener("input", () => updatePreview(pIdx));
  }

  pageDiv.appendChild(wrapper);
  return fieldInstance;
}

// ==== UNIQUE ANSWER ID ====

function generateAnswerId() {
  answerSeq += 1;
  const code = SURVEY_CODE || "SR";
  const millis = Date.now();
  const seq = String(answerSeq).padStart(3, "0");
  return `${code}-${millis}-${seq}`;
}

function getOrCreateAnswerId() {
  if (!currentAnswerId) {
    currentAnswerId = generateAnswerId();
  }
  return currentAnswerId;
}

// ==== DATA COLLECTION ====

function collectFieldValues() {
  const values = [];

  fieldInstances.forEach((inst) => {
    const { type, fieldConfig, pageIndex, fieldIndex, includeInPreview } = inst;

    let value = "";         // RAW (branching, XML rawValue)
    let displayValue = "";  // PRETTY (preview, XML <value>)
    let dateInfo = null;
    let calcInfo = null;

    if (type === "text") {
      const v = inst.elements.input?.value.trim() || "";
      value = v;
      displayValue = v;

    } else if (type === "date") {
      const iso = inst.elements.input?.value || "";
      value = iso;
      if (iso) {
        const d = new Date(iso);
        const formatted = isNaN(d)
          ? iso
          : d.toLocaleDateString("cs-CZ", {
              year: "numeric",
              month: "long",
              day: "numeric"
            });
        displayValue = formatted;
        dateInfo = { iso, formatted };
      }

    } else if (type === "radio") {
      const arr = Array.from(inst.elements.radios || []);
      const checked = arr.find((r) => r.checked);

      if (checked) {
        const opts = inst.options || [];
        const opt = opts.find(
          (o) => (o.value || o.label) === checked.value
        );

        // RAW: short code (left side before |)
        value = opt ? (opt.value || opt.label || checked.value) : checked.value;

        // PRETTY: long text (previewText) or label
        displayValue =
          opt && opt.previewText
            ? opt.previewText
            : (opt?.label || checked.value);
      }

    } else if (type === "calc") {
      const mode = inst.fieldConfig.calcMode || "formula";

      // ----- ELLIPSOID MODE -----
      if (mode === "ellipsoid" && inst.elements.aInput) {
        const a = parseFloat(inst.elements.aInput.value);
        const b = parseFloat(inst.elements.bInput.value);
        const c = parseFloat(inst.elements.cInput.value);

        const aa = Number.isFinite(a) ? a : 0;
        const bb = Number.isFinite(b) ? b : 0;
        const cc = Number.isFinite(c) ? c : 0;

        const volume = (4 / 3) * Math.PI * aa * bb * cc;
        const valid =
          aa > 0 && bb > 0 && cc > 0 && Number.isFinite(volume);

        const expr = `4/3 · π · ${aa} · ${bb} · ${cc}`;

        calcInfo = {
          valid,
          expr,
          result: valid ? volume : null
        };

        if (valid) {
          const label = fieldConfig.label || "Objem elipsoidu";
          value = String(volume); // raw numeric
          displayValue = `${label}: ${expr} = ${volume.toFixed(2)}`;
        } else {
          value = "";
          displayValue = "";
        }
      }

      // ----- GENERIC FORMULA MODE -----
      else {
        const tokens = inst.elements.formulaTokens || [];
        const inputs = Array.from(inst.elements.inputs || []);
        const rawValues = inputs.map((el) => el.value);
        const { expr, result, valid } = evaluateCalc(tokens, rawValues);

        calcInfo = {
          valid,
          expr,
          result: valid ? result : null
        };

        if (valid) {
          const label = fieldConfig.label || "Výpočet";
          value = String(result);
          displayValue = `${label}: ${expr} = ${result}`;
        } else {
          value = "";
          displayValue = "";
        }
      }

    } else {
      const v = inst.elements.input?.value.trim() || "";
      value = v;
      displayValue = v;
    }

    values.push({
      pageIndex,
      fieldIndex,
      fieldId: fieldConfig.id || "",
      type,
      label: fieldConfig.label || "",
      previewIncluded: includeInPreview,
      previewKey: fieldConfig.previewKey || "",
      value,
      displayValue,
      dateInfo,
      calcInfo
    });
  });

  return values;
}

// ==== PREVIEW HELPERS ====

function computeBasePartsFromFieldValues(vs) {
  const agg = { date: [], greeting: [], extra: [], calc: [] };

  vs.forEach((v) => {
    if (!v.previewKey || !PART_KEYS.includes(v.previewKey)) return;
    const txt = v.displayValue || v.value || "";
    if (!txt) return;
    agg[v.previewKey].push(txt);
  });

  return {
    date: agg.date.join(" "),
    greeting: agg.greeting.join(" "),
    extra: agg.extra.join(" "),
    calc: agg.calc.join(" ")
  };
}

function computePageBuckets(vs) {
  const res = {};
  vs.forEach((v) => {
    if (!v.previewIncluded) return;
    const txt = v.displayValue || v.value || "";
    if (!txt) return;
    const p = v.pageIndex;
    if (!res[p]) res[p] = [];
    res[p].push(txt);
  });
  const out = {};
  Object.keys(res).forEach((k) => (out[k] = res[k].join(" ")));
  return out;
}

// ==== BRANCHING / PAGE VISIBILITY ====

function isPageVisible(idx, vals) {
  const p = surveyConfig.pages[idx];
  if (!p) return false;
  const conds = Array.isArray(p.showIf) ? p.showIf : [];
  if (!conds.length) return true;

  return conds.every((c) => {
    if (!c || !c.fieldId) return true;
    const fv = vals.find((v) => v.fieldId === c.fieldId);
    if (!fv) return false;
    const expected = c.value != null ? String(c.value) : "";
    const actual = fv.value != null ? String(fv.value) : "";
    const op = (c.operator || "equals").toLowerCase();

    if (op === "notequals") {
      return actual !== expected;
    }
    return actual === expected;
  });
}

function updateVisiblePages() {
  const vals = collectFieldValues();
  visiblePageIndices = surveyConfig.pages
    .map((p, i) => (isPageVisible(i, vals) ? i : null))
    .filter((i) => i !== null);
  maxPage = visiblePageIndices.length + 1; // +1 summary
  if (maxPage < 1) maxPage = 1;
  if (currentPage > maxPage) currentPage = maxPage;
}

// ==== PREVIEW RENDERING ====

function updatePreview(changedPageIndex) {
  updateVisiblePages();
  const vals = collectFieldValues();
  computeBasePartsFromFieldValues(vals);

  const buckets = computePageBuckets(vals);
  if (changedPageIndex != null) delete customPageOverrides[changedPageIndex];

  const segs = [];
  currentPageOrder = [];
  lastPageParts = {};

  visiblePageIndices.forEach((p) => {
    const base = buckets[p] || "";
    const over = Object.prototype.hasOwnProperty.call(customPageOverrides, p)
      ? customPageOverrides[p]
      : null;
    const final = over ?? base;
    lastPageParts[p] = final;
    if (final) {
      currentPageOrder.push(p);
      segs.push(final);
    }
  });

  previewDiv.textContent = segs.length
    ? segs.join(PREVIEW_SEPARATOR)
    : PREVIEW_FALLBACK;
}

function handlePreviewManualEdit() {
  const txt = previewDiv.textContent;
  const segs = PREVIEW_SEPARATOR ? txt.split(PREVIEW_SEPARATOR) : [txt];
  const newParts = { ...lastPageParts };
  currentPageOrder.forEach((pIdx, i) => {
    const seg = (segs[i] || "").trim();
    if (seg !== (lastPageParts[pIdx] || "")) customPageOverrides[pIdx] = seg;
    newParts[pIdx] = seg;
  });
  lastPageParts = newParts;
}

// ==== NAVIGATION ====

function updateDots() {
  pageDots.textContent = Array.from({ length: maxPage }, (_, i) =>
    i + 1 === currentPage ? "●" : "○"
  ).join("");
}

function updateNavButtons() {
  if (!prevPageButton || !nextPageButton) return;

  if (isLocked) {
    prevPageButton.disabled = true;
    nextPageButton.disabled = true;
  } else {
    prevPageButton.disabled = currentPage <= 1;
    nextPageButton.disabled = currentPage >= maxPage;
  }
}

function showPage(i) {
  updateVisiblePages();
  if (isLocked) i = maxPage;
  if (i < 1) i = 1;
  if (i > maxPage) i = maxPage;
  currentPage = i;

  pageDivs.forEach((d) => (d.style.display = "none"));

  if (currentPage < maxPage && visiblePageIndices.length) {
    const real = visiblePageIndices[currentPage - 1];
    const div = pageDivs[real];
    if (div) div.style.display = "block";
    summaryPage.style.display = "none";
  } else {
    summaryPage.style.display = "block";
  }

  updateDots();
  updateNavButtons();
}

function goNextPage() {
  if (!isLocked && currentPage < maxPage) showPage(currentPage + 1);
}
function goPrevPage() {
  if (!isLocked && currentPage > 1) showPage(currentPage - 1);
}

// ==== XML EXPORT ====

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function collectSurveyDataForXml() {
  const v = collectFieldValues();
  const p = computeBasePartsFromFieldValues(v);
  const t = previewDiv.textContent || PREVIEW_FALLBACK;
  return { fieldValues: v, previewParts: p, finalText: t };
}

function buildXml() {
  const d = collectSurveyDataForXml();
  const { fieldValues: v, previewParts: p, finalText: t } = d;
  const answerId = getOrCreateAnswerId();

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<survey>\n`;
  xml += `  <meta>\n`;
  xml += `    <answerId>${xmlEscape(answerId)}</answerId>\n`;
  xml += `    <surveyCode>${xmlEscape(SURVEY_CODE || "")}</surveyCode>\n`;
  xml += `  </meta>\n`;
  xml += `  <preview>\n`;
  xml += `    <date>${xmlEscape(p.date || "")}</date>\n`;
  xml += `    <greeting>${xmlEscape(p.greeting || "")}</greeting>\n`;
  xml += `    <extra>${xmlEscape(p.extra || "")}</extra>\n`;
  xml += `    <calc>${xmlEscape(p.calc || "")}</calc>\n`;
  xml += `    <finalText>${xmlEscape(t || "")}</finalText>\n`;
  xml += `  </preview>\n`;
  xml += `  <pages>\n`;

  surveyConfig.pages.forEach((pg, i) => {
    xml += `    <page id="${xmlEscape(pg.id || "")}" index="${i + 1}">\n`;
    xml += `      <title>${xmlEscape(pg.title || "")}</title>\n`;

    const pv = v.filter((x) => x.pageIndex === i);
    (pg.fields || []).forEach((f, j) => {
      const fv = pv.find((x) => x.fieldIndex === j);
      const type = fv ? fv.type : f.type || "";
      const label = fv ? fv.label : f.label || "";
      const pk = f.previewKey || "";

      const rawVal = fv ? fv.value || "" : "";
      const prettyVal = fv ? fv.displayValue || rawVal : rawVal;

      xml += `      <field id="${xmlEscape(
        f.id || ""
      )}" type="${xmlEscape(type)}" label="${xmlEscape(
        label
      )}" previewKey="${xmlEscape(pk)}" rawValue="${xmlEscape(rawVal)}"`;

      if (fv && fv.dateInfo) {
        xml += ` dateIso="${xmlEscape(
          fv.dateInfo.iso
        )}" dateFormatted="${xmlEscape(fv.dateInfo.formatted)}"`;
      }
      if (fv && fv.calcInfo) {
        xml += ` calcValid="${fv.calcInfo.valid}" calcExpression="${xmlEscape(
          fv.calcInfo.expr || ""
        )}"`;
        if (fv.calcInfo.result != null) {
          xml += ` calcResult="${xmlEscape(String(fv.calcInfo.result))}"`;
        }
      }

      xml += `>\n        <value>${xmlEscape(prettyVal)}</value>\n      </field>\n`;
    });

    xml += `    </page>\n`;
  });

  xml += `  </pages>\n`;
  xml += `</survey>\n`;
  return xml;
}

// ==== LOCKING ====

function setLockedState(locked) {
  isLocked = locked;

  const allControls = document.querySelectorAll(
    "input, select, textarea, button"
  );

  allControls.forEach((el) => {
    const id = el.id;

    // Copy / XML: enabled only when locked (confirmed)
    if (id === "copyButton" || id === "exportXmlButton") {
      el.disabled = !locked;
      return;
    }

    // Confirm checkbox: frozen once locked
    if (id === "confirmCheckbox") {
      el.disabled = locked;
      return;
    }

    // Nav buttons controlled by updateNavButtons()
    if (id === "nextPageButton" || id === "prevPageButton") {
      return;
    }

    // Everything else disabled when locked
    el.disabled = locked;
  });

  updateNavButtons();
  showPage(currentPage);
}

// ==== DOMContentLoaded ====

document.addEventListener("DOMContentLoaded", async function () {
  pagesContainer = document.getElementById("pagesContainer");
  summaryPage = document.getElementById("summaryPage");
  previewDiv = document.getElementById("preview");
  nextPageButton = document.getElementById("nextPageButton");
  prevPageButton = document.getElementById("prevPageButton");
  pageDots = document.getElementById("pageDots");
  copyButton = document.getElementById("copyButton");
  exportXmlButton = document.getElementById("exportXmlButton");
  confirmCheckbox = document.getElementById("confirmCheckbox");

  if (copyButton) copyButton.disabled = true;
  if (exportXmlButton) exportXmlButton.disabled = true;

  await loadSurveyConfig();
  ensureSurveyConfig();
  renderSurveyFromConfig();

  previewDiv.textContent = PREVIEW_FALLBACK;

  updateVisiblePages();
  showPage(visiblePageIndices.length ? 1 : maxPage);
  updatePreview(null);

  nextPageButton.addEventListener("click", goNextPage);
  prevPageButton.addEventListener("click", goPrevPage);

  document.addEventListener("keydown", function (e) {
    const key = e.key.toLowerCase();
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable)
    ) {
      return;
    }
    if (key === "n") {
      if (!isLocked && currentPage < maxPage) {
        e.preventDefault();
        goNextPage();
      }
    } else if (key === "b") {
      if (!isLocked && currentPage > 1) {
        e.preventDefault();
        goPrevPage();
      }
    } else if (key === "c") {
      e.preventDefault();
      showPage(maxPage);
    }
  });

  previewDiv.addEventListener("input", handlePreviewManualEdit);

  confirmCheckbox.addEventListener("change", function () {
    if (confirmCheckbox.checked) {
      setLockedState(true);
    } else {
      confirmCheckbox.checked = true;
    }
  });

  copyButton.addEventListener("click", function () {
    const textToCopy = previewDiv.textContent;
    navigator.clipboard
      .writeText(textToCopy)
      .then(() => {
        copyButton.textContent = "Zkopírováno!";
        setTimeout(() => {
          copyButton.textContent = "Kopírovat do schránky";
        }, 2000);
      })
      .catch((err) => {
        console.error("Failed to copy: ", err);
        alert(
          "Nepodařilo se zkopírovat do schránky. Zkuste to prosím znovu."
        );
      });
  });

  exportXmlButton.addEventListener("click", function () {
    const xml = buildXml();
    const blob = new Blob([xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "survey.xml";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
});
