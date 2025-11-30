const defaultConfig = {
  preview: {
    separator: " - ",
    fallback: "Diagnóza:"
  },
  pages: {
    date: {
      title: "Datum (volitelné):"
    },
    greeting: {
      title: "Jaká je forma rakoviny:",
      options: [
        { label: "Smrtelná", value: "Smrtelná", default: true },
        { label: "Docela ok", value: "Docela ok", default: false },
        { label: "Nemusí na kontrolu", value: "Nemusí na kontrolu", default: false }
      ],
      additionalLabel: "Další info:",
      additionalPlaceholder: "Napište podrobnosti"
    },
    calc: {
      title: "Výpočet (více čísel):"
    },
    extra: {
      title: "Další volba:",
      options: [
        { label: "Standardní postup", value: "Standardní postup", default: true },
        { label: "Nutná konzultace", value: "Nutná konzultace", default: false },
        { label: "Urgentní kontakt", value: "Urgentní kontakt", default: false }
      ]
    }
  }
};

let config = JSON.parse(JSON.stringify(defaultConfig));

document.addEventListener('DOMContentLoaded', () => {
  const statusEl = document.getElementById('status');
  const jsonOutput = document.getElementById('jsonOutput');
  const loadFileInput = document.getElementById('loadFile');

  // Inputs
  const dateTitle = document.getElementById('dateTitle');

  const greetingTitle = document.getElementById('greetingTitle');
  const greetingOpt1Label = document.getElementById('greetingOpt1Label');
  const greetingOpt1Default = document.getElementById('greetingOpt1Default');
  const greetingOpt2Label = document.getElementById('greetingOpt2Label');
  const greetingOpt2Default = document.getElementById('greetingOpt2Default');
  const greetingOpt3Label = document.getElementById('greetingOpt3Label');
  const greetingOpt3Default = document.getElementById('greetingOpt3Default');
  const greetingAdditionalLabel = document.getElementById('greetingAdditionalLabel');
  const greetingAdditionalPlaceholder = document.getElementById('greetingAdditionalPlaceholder');

  const calcTitle = document.getElementById('calcTitle');

  const extraTitle = document.getElementById('extraTitle');
  const extraOpt1Label = document.getElementById('extraOpt1Label');
  const extraOpt1Default = document.getElementById('extraOpt1Default');
  const extraOpt2Label = document.getElementById('extraOpt2Label');
  const extraOpt2Default = document.getElementById('extraOpt2Default');
  const extraOpt3Label = document.getElementById('extraOpt3Label');
  const extraOpt3Default = document.getElementById('extraOpt3Default');

  const previewSeparator = document.getElementById('previewSeparator');
  const previewFallback = document.getElementById('previewFallback');

  function syncFormFromConfig() {
    dateTitle.value = config.pages.date.title || "";

    const gr = config.pages.greeting;
    greetingTitle.value = gr.title || "";
    greetingOpt1Label.value = gr.options[0]?.label || "";
    greetingOpt1Default.checked = !!gr.options[0]?.default;
    greetingOpt2Label.value = gr.options[1]?.label || "";
    greetingOpt2Default.checked = !!gr.options[1]?.default;
    greetingOpt3Label.value = gr.options[2]?.label || "";
    greetingOpt3Default.checked = !!gr.options[2]?.default;
    greetingAdditionalLabel.value = gr.additionalLabel || "";
    greetingAdditionalPlaceholder.value = gr.additionalPlaceholder || "";

    calcTitle.value = config.pages.calc.title || "";

    const ex = config.pages.extra;
    extraTitle.value = ex.title || "";
    extraOpt1Label.value = ex.options[0]?.label || "";
    extraOpt1Default.checked = !!ex.options[0]?.default;
    extraOpt2Label.value = ex.options[1]?.label || "";
    extraOpt2Default.checked = !!ex.options[1]?.default;
    extraOpt3Label.value = ex.options[2]?.label || "";
    extraOpt3Default.checked = !!ex.options[2]?.default;

    previewSeparator.value = config.preview.separator || "";
    previewFallback.value = config.preview.fallback || "";

    renderJson();
  }

  function syncConfigFromForm() {
    config.pages.date.title = dateTitle.value.trim() || "Datum (volitelné):";

    const grOpts = [];
    const opt1Label = greetingOpt1Label.value.trim();
    const opt2Label = greetingOpt2Label.value.trim();
    const opt3Label = greetingOpt3Label.value.trim();

    if (opt1Label) {
      grOpts.push({ label: opt1Label, value: opt1Label, default: greetingOpt1Default.checked });
    }
    if (opt2Label) {
      grOpts.push({ label: opt2Label, value: opt2Label, default: greetingOpt2Default.checked });
    }
    if (opt3Label) {
      grOpts.push({ label: opt3Label, value: opt3Label, default: greetingOpt3Default.checked });
    }
    if (!grOpts.length) {
      grOpts.push(...defaultConfig.pages.greeting.options);
    }

    config.pages.greeting = {
      title: greetingTitle.value.trim() || defaultConfig.pages.greeting.title,
      options: grOpts,
      additionalLabel: greetingAdditionalLabel.value.trim() || defaultConfig.pages.greeting.additionalLabel,
      additionalPlaceholder: greetingAdditionalPlaceholder.value.trim() || defaultConfig.pages.greeting.additionalPlaceholder
    };

    config.pages.calc.title = calcTitle.value.trim() || defaultConfig.pages.calc.title;

    const exOpts = [];
    const ex1Label = extraOpt1Label.value.trim();
    const ex2Label = extraOpt2Label.value.trim();
    const ex3Label = extraOpt3Label.value.trim();

    if (ex1Label) {
      exOpts.push({ label: ex1Label, value: ex1Label, default: extraOpt1Default.checked });
    }
    if (ex2Label) {
      exOpts.push({ label: ex2Label, value: ex2Label, default: extraOpt2Default.checked });
    }
    if (ex3Label) {
      exOpts.push({ label: ex3Label, value: ex3Label, default: extraOpt3Default.checked });
    }
    if (!exOpts.length) {
      exOpts.push(...defaultConfig.pages.extra.options);
    }

    config.pages.extra = {
      title: extraTitle.value.trim() || defaultConfig.pages.extra.title,
      options: exOpts
    };

    config.preview.separator = previewSeparator.value || defaultConfig.preview.separator;
    config.preview.fallback = previewFallback.value || defaultConfig.preview.fallback;

    renderJson();
  }

  function renderJson() {
    jsonOutput.value = JSON.stringify(config, null, 2);
  }

  function setStatus(msg) {
    statusEl.textContent = msg;
    if (msg) {
      setTimeout(() => {
        statusEl.textContent = "";
      }, 2000);
    }
  }

  // Wire change handlers
  [
    dateTitle,
    greetingTitle,
    greetingOpt1Label,
    greetingOpt1Default,
    greetingOpt2Label,
    greetingOpt2Default,
    greetingOpt3Label,
    greetingOpt3Default,
    greetingAdditionalLabel,
    greetingAdditionalPlaceholder,
    calcTitle,
    extraTitle,
    extraOpt1Label,
    extraOpt1Default,
    extraOpt2Label,
    extraOpt2Default,
    extraOpt3Label,
    extraOpt3Default,
    previewSeparator,
    previewFallback
  ].forEach(el => {
    el.addEventListener('input', syncConfigFromForm);
    el.addEventListener('change', syncConfigFromForm);
  });

  // Buttons
  document.getElementById('downloadBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'survey-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatus('JSON stažen ✔');
  });

  document.getElementById('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(jsonOutput.value);
      setStatus('JSON zkopírován ✔');
    } catch (e) {
      setStatus('Nelze kopírovat do schránky');
    }
  });

  loadFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        config = parsed;
        syncFormFromConfig();
        setStatus('JSON načten ✔');
      } catch (err) {
        console.error(err);
        setStatus('Neplatný JSON');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // Init
  syncFormFromConfig();
});

