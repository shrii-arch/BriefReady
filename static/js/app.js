/**
 * BriefReady Frontend Controller
 * Handles validation, POST /generate-brief communication, dynamic rendering,
 * independent per-section inline editing across all 6 brief sections,
 * interactive deliverables checklist, and Copy Edited Brief / Generate Again.
 */

(() => {
  "use strict";

  const SAMPLES = {
    bakery:
      "Hi! We run a local bakery and want a modern, warm website for our customers. We need about 5 pages: home page, menu page, about page, gallery, and a contact form. We already have a logo and some photos. Maybe customers can place pre-orders online later, not sure yet. Would like it to feel like a clean artisanal café site and launch ASAP.",
    booking:
      "Looking to build a website for our dental clinic so patients can book appointments online. We need a booking calendar, email reminders, a services page, and a contact form. It should be mobile-friendly, secure, and easy to manage for our reception staff. Our budget is around $3,500 and we'd love to launch by March 15.",
    saas:
      "We're building a SaaS MVP web app in React and Python Flask for small marketing teams to track campaign tasks. Must have login/sign up, an admin dashboard, Stripe subscription billing, and CSV export. We'll need a few user roles eventually. Not sure about hosting yet, and we want a simple, fast, professional interface similar to Linear.",
  };

  const SECTION_META = {
    original: {
      title: "1. Original Client Request",
      hint: "Edit the original client request text below.",
      rows: 5,
    },
    confirmed: {
      title: "2. Confirmed Requirements",
      hint: "One confirmed requirement per line. Remove a line to delete it or add a new line.",
      rows: 6,
    },
    unclear: {
      title: "3. Unclear Requirements",
      hint: "One item per line. Optionally separate item and reason with \" — \".",
      rows: 6,
    },
    missing: {
      title: "4. Missing Information",
      hint: "One item per line. Use \"Category: Detail\" to keep clear labels.",
      rows: 6,
    },
    deliverables: {
      title: "5. Deliverables Checklist",
      hint: "One task per line. Use [x] or [ ] at the start and optional \"(Category)\" at the end.",
      rows: 7,
    },
    questions: {
      title: "6. Questions for the Client",
      hint: "One client question per line.",
      rows: 7,
    },
  };

  const SECTION_KEYS = [
    "original",
    "confirmed",
    "unclear",
    "missing",
    "deliverables",
    "questions",
  ];

  // Application state
  let currentBrief = null;
  let originalGeneratedSnapshot = null;
  const editedSections = new Set();
  const openBriefEditors = new Set(); // tracks open editors inside Final Project Brief
  const openCardEditors = new Set(); // tracks open editors inside top analysis/detail cards
  const briefEditorTextareas = new Map(); // sectionKey -> <textarea>
  const cardEditorTextareas = new Map(); // sectionKey -> <textarea>
  let toastTimer = null;

  // DOM references
  const navLinks = document.getElementById("nav-links");
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");
  const form = document.getElementById("brief-form");
  const textarea = document.getElementById("client-request");
  const charCountEl = document.getElementById("char-count");
  const inputErrorEl = document.getElementById("input-error");
  const relevanceNoticeEl = document.getElementById("relevance-notice");
  const generateBtn = document.getElementById("generate-btn");
  const generateSpinner = document.getElementById("generate-spinner");
  const clearBtn = document.getElementById("clear-btn");
  const loadingPanel = document.getElementById("loading-panel");

  const resultsSection = document.getElementById("results-section");
  const projectTypeBadge = document.getElementById("project-type-badge");
  const analysisModeBadge = document.getElementById("analysis-mode-badge");
  const resultsSummary = document.getElementById("results-summary");

  const statConfirmed = document.getElementById("stat-confirmed");
  const statUnclear = document.getElementById("stat-unclear");
  const statMissing = document.getElementById("stat-missing");
  const statDeliverables = document.getElementById("stat-deliverables");
  const statQuestions = document.getElementById("stat-questions");

  const countConfirmed = document.getElementById("count-confirmed");
  const countUnclear = document.getElementById("count-unclear");
  const countMissing = document.getElementById("count-missing");

  const confirmedList = document.getElementById("confirmed-list");
  const unclearList = document.getElementById("unclear-list");
  const missingList = document.getElementById("missing-list");

  const deliverablesList = document.getElementById("deliverables-list");
  const checklistProgress = document.getElementById("checklist-progress");
  const checklistProgressBar = document.getElementById("checklist-progress-bar");

  const questionsList = document.getElementById("questions-list");
  const copyQuestionsBtn = document.getElementById("copy-questions-btn");

  const briefDocument = document.getElementById("brief-document");
  const editBriefBtn = document.getElementById("edit-brief-btn");
  const editBriefLabel = document.getElementById("edit-brief-label");
  const copyBriefBtn = document.getElementById("copy-brief-btn");
  const copyBriefTopBtn = document.getElementById("copy-brief-top-btn");
  const regenerateBtn = document.getElementById("regenerate-btn");
  const customEditBanner = document.getElementById("custom-edit-banner");
  const resetBriefViewBtn = document.getElementById("reset-brief-view-btn");
  const toastEl = document.getElementById("toast");

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function showToast(message, isError = false) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.toggle("toast-error", Boolean(isError));
    toastEl.classList.remove("hidden");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3200);
  }

  function clearAlerts() {
    inputErrorEl.textContent = "";
    inputErrorEl.classList.add("hidden");
    relevanceNoticeEl.textContent = "";
    relevanceNoticeEl.classList.add("hidden");
    textarea.classList.remove("is-invalid");
  }

  function showError(message) {
    relevanceNoticeEl.classList.add("hidden");
    inputErrorEl.textContent = message;
    inputErrorEl.classList.remove("hidden");
    textarea.classList.add("is-invalid");
  }

  function showRelevanceNotice(message) {
    inputErrorEl.classList.add("hidden");
    relevanceNoticeEl.textContent = message;
    relevanceNoticeEl.classList.remove("hidden");
  }

  function updateCounts() {
    const raw = textarea.value;
    const trimmed = raw.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    charCountEl.textContent = `${words} ${words === 1 ? "word" : "words"} · ${raw.length} chars`;
  }

  function setLoading(isLoading) {
    generateBtn.disabled = isLoading;
    clearBtn.disabled = isLoading;
    regenerateBtn.disabled = isLoading;
    const btnLabel = generateBtn.querySelector(".btn-label");
    if (btnLabel) {
      btnLabel.textContent = isLoading ? "Generating…" : "Generate Brief";
    }
    generateSpinner.classList.toggle("hidden", !isLoading);
    loadingPanel.classList.toggle("hidden", !isLoading);
  }

  function scrollToInput() {
    const section = document.getElementById("project-input");
    if (section) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => textarea.focus({ preventScroll: true }), 420);
    }
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "0";
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.select();
    helper.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } finally {
      document.body.removeChild(helper);
    }
    if (!ok) {
      throw new Error("Clipboard copy blocked by browser.");
    }
  }

  function formatModeBadge(mode) {
    if (mode === "ai-gemini" || mode === "ai-openai") {
      return "AI-Powered Analysis";
    }
    return "Rule-Based Analysis";
  }

  function stripLeadingBullet(line) {
    return line.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, "").trim();
  }

  // ---------------------------------------------------------------------------
  // Serialization / Parsing Helpers (per independent section)
  // ---------------------------------------------------------------------------

  function serializeSection(sectionKey, data) {
    switch (sectionKey) {
      case "original":
        return data.original_request || "";
      case "confirmed":
        return (data.confirmed_requirements || []).map((i) => i.text).join("\n");
      case "unclear":
        return (data.unclear_requirements || [])
          .map((i) => (i.reason ? `${i.text} — ${i.reason}` : i.text))
          .join("\n");
      case "missing":
        return (data.missing_information || [])
          .map((i) => (i.category ? `${i.category}: ${i.detail}` : i.detail))
          .join("\n");
      case "deliverables":
        return (data.deliverables || [])
          .map((i) => `${i.checked ? "[x]" : "[ ]"} ${i.title}${i.category ? ` (${i.category})` : ""}`)
          .join("\n");
      case "questions":
        return (data.client_questions || []).map((i) => i.question).join("\n");
      default:
        return "";
    }
  }

  function parseSectionValue(sectionKey, rawText, previousBrief) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    switch (sectionKey) {
      case "original":
        return rawText.trim();

      case "confirmed":
        return lines
          .map((line, idx) => ({
            id: `c${idx + 1}`,
            text: stripLeadingBullet(line),
            evidence: stripLeadingBullet(line),
          }))
          .filter((i) => i.text.length > 0);

      case "unclear":
        return lines
          .map((line, idx) => {
            const clean = stripLeadingBullet(line);
            const sepMatch = clean.match(/^(.*?)\s+[—–]\s+(.+)$/);
            if (sepMatch) {
              return {
                id: `u${idx + 1}`,
                text: sepMatch[1].trim(),
                reason: sepMatch[2].trim(),
                evidence: sepMatch[1].trim(),
              };
            }
            return {
              id: `u${idx + 1}`,
              text: clean,
              reason: "",
              evidence: clean,
            };
          })
          .filter((i) => i.text.length > 0);

      case "missing":
        return lines
          .map((line, idx) => {
            const clean = stripLeadingBullet(line);
            const bracketMatch = clean.match(/^\[([^\]]+)\]\s*(.+)$/);
            if (bracketMatch) {
              return {
                id: `m${idx + 1}`,
                category: bracketMatch[1].trim(),
                detail: bracketMatch[2].trim(),
              };
            }
            const colonIdx = clean.indexOf(":");
            if (colonIdx > 1 && colonIdx < 45) {
              return {
                id: `m${idx + 1}`,
                category: clean.slice(0, colonIdx).trim(),
                detail: clean.slice(colonIdx + 1).trim(),
              };
            }
            return {
              id: `m${idx + 1}`,
              category: "General",
              detail: clean,
            };
          })
          .filter((i) => i.detail.length > 0);

      case "deliverables": {
        const prevByTitle = new Map();
        (previousBrief.deliverables || []).forEach((d) => {
          prevByTitle.set(d.title.toLowerCase(), Boolean(d.checked));
        });

        return lines
          .map((line, idx) => {
            let checked = null;
            let body = line;
            const checkMatch = line.match(/^(?:[-*•]\s*)?\[([xX\s☑☐])\]\s*(.+)$/);
            if (checkMatch) {
              checked = checkMatch[1].toLowerCase() === "x" || checkMatch[1] === "☑";
              body = checkMatch[2].trim();
            } else {
              body = stripLeadingBullet(line);
            }

            let category = "Custom";
            let title = body;
            const catMatch = body.match(/^(.*?)\s*\(([^()]{2,30})\)\s*$/);
            if (catMatch && catMatch[1].trim()) {
              title = catMatch[1].trim();
              category = catMatch[2].trim();
            }

            if (checked === null) {
              checked = prevByTitle.has(title.toLowerCase())
                ? prevByTitle.get(title.toLowerCase())
                : false;
            }

            return {
              id: `d${idx + 1}`,
              title,
              category,
              checked,
            };
          })
          .filter((i) => i.title.length > 0);
      }

      case "questions": {
        const prevQuestions = previousBrief.client_questions || [];
        return lines
          .map((line, idx) => {
            const question = stripLeadingBullet(line);
            const prevMatch = prevQuestions.find((pq) => pq.question === question);
            return {
              id: `q${idx + 1}`,
              question,
              source: prevMatch ? prevMatch.source : "missing",
              context: prevMatch ? prevMatch.context : "Edited",
            };
          })
          .filter((i) => i.question.length > 0);
      }

      default:
        return null;
    }
  }

  function applySectionUpdate(sectionKey, rawText) {
    if (!currentBrief) return false;
    const beforeSerialized = serializeSection(sectionKey, currentBrief);
    if (rawText.trim() === beforeSerialized.trim()) {
      return false;
    }
    const parsed = parseSectionValue(sectionKey, rawText, currentBrief);

    switch (sectionKey) {
      case "original":
        currentBrief.original_request = parsed;
        break;
      case "confirmed":
        currentBrief.confirmed_requirements = parsed;
        break;
      case "unclear":
        currentBrief.unclear_requirements = parsed;
        break;
      case "missing":
        currentBrief.missing_information = parsed;
        break;
      case "deliverables":
        currentBrief.deliverables = parsed;
        break;
      case "questions":
        currentBrief.client_questions = parsed;
        break;
      default:
        return false;
    }

    editedSections.add(sectionKey);
    return true;
  }

  function buildLatestBriefForCopy() {
    if (!currentBrief) return null;
    const copyData = deepClone(currentBrief);

    // Include any live unsaved typing inside open editors so Copy Brief ALWAYS captures latest text
    SECTION_KEYS.forEach((key) => {
      const liveTextarea = briefEditorTextareas.get(key) || cardEditorTextareas.get(key);
      if (liveTextarea && document.body.contains(liveTextarea)) {
        const parsed = parseSectionValue(key, liveTextarea.value, copyData);
        if (key === "original") copyData.original_request = parsed;
        if (key === "confirmed") copyData.confirmed_requirements = parsed;
        if (key === "unclear") copyData.unclear_requirements = parsed;
        if (key === "missing") copyData.missing_information = parsed;
        if (key === "deliverables") copyData.deliverables = parsed;
        if (key === "questions") copyData.client_questions = parsed;
      }
    });

    return copyData;
  }

  // ---------------------------------------------------------------------------
  // Plain-text Brief Builder (used for Copy Brief)
  // ---------------------------------------------------------------------------

  function buildBriefPlainText(data) {
    const lines = [];
    lines.push("PROJECT BRIEF — BRIEFREADY");
    lines.push("========================================");
    if (data.project_type) {
      lines.push(`Project Type: ${data.project_type}`);
    }
    if (data.summary) {
      lines.push(`Summary: ${data.summary}`);
    }
    lines.push("");

    lines.push("1. ORIGINAL CLIENT REQUEST");
    lines.push("--------------------------");
    lines.push(data.original_request || "(Not specified)");
    lines.push("");

    lines.push("2. CONFIRMED REQUIREMENTS");
    lines.push("-------------------------");
    if (data.confirmed_requirements.length) {
      data.confirmed_requirements.forEach((item) => lines.push(`- ${item.text}`));
    } else {
      lines.push("- No concrete requirements were clearly confirmed.");
    }
    lines.push("");

    lines.push("3. UNCLEAR REQUIREMENTS");
    lines.push("-----------------------");
    if (data.unclear_requirements.length) {
      data.unclear_requirements.forEach((item) => {
        lines.push(`- ${item.text}`);
        if (item.reason) {
          lines.push(`  Why unclear: ${item.reason}`);
        }
      });
    } else {
      lines.push("- No ambiguous or vague phrasing detected.");
    }
    lines.push("");

    lines.push("4. MISSING INFORMATION");
    lines.push("----------------------");
    if (data.missing_information.length) {
      data.missing_information.forEach((item) => {
        lines.push(`- [${item.category}] ${item.detail}`);
      });
    } else {
      lines.push("- No major brief gaps detected.");
    }
    lines.push("");

    lines.push("5. DELIVERABLES CHECKLIST");
    lines.push("-------------------------");
    if (data.deliverables.length) {
      data.deliverables.forEach((item) => {
        const mark = item.checked ? "[x]" : "[ ]";
        lines.push(`${mark} ${item.title}${item.category ? ` (${item.category})` : ""}`);
      });
    } else {
      lines.push("[ ] Define deliverables once requirements are clarified.");
    }
    lines.push("");

    lines.push("6. QUESTIONS FOR THE CLIENT");
    lines.push("---------------------------");
    if (data.client_questions.length) {
      data.client_questions.forEach((item, index) => {
        lines.push(`${index + 1}. ${item.question}`);
      });
    } else {
      lines.push("1. Are there any additional requirements or constraints we should know about?");
    }

    return lines.join("\n");
  }

  // ---------------------------------------------------------------------------
  // Reusable Inline Editor Builder
  // ---------------------------------------------------------------------------

  function buildInlineEditor(sectionKey, initialValue, onSave, onCancel) {
    const meta = SECTION_META[sectionKey];
    const wrapper = document.createElement("div");
    wrapper.className = "inline-section-editor";

    const hint = document.createElement("p");
    hint.className = "inline-editor-hint";
    hint.textContent = meta.hint;
    wrapper.appendChild(hint);

    const ta = document.createElement("textarea");
    ta.rows = meta.rows;
    ta.value = initialValue;
    ta.setAttribute("aria-label", `Edit ${meta.title}`);
    wrapper.appendChild(ta);

    const actions = document.createElement("div");
    actions.className = "inline-editor-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn btn-primary btn-sm";
    saveBtn.textContent = "Save Section";
    saveBtn.addEventListener("click", () => onSave(ta.value));

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-secondary btn-sm";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", onCancel);

    actions.appendChild(saveBtn);
    actions.appendChild(cancelBtn);

    if (editedSections.has(sectionKey) && originalGeneratedSnapshot) {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "link-btn";
      resetBtn.style.marginLeft = "auto";
      resetBtn.textContent = "Reset section";
      resetBtn.addEventListener("click", () => resetSingleSection(sectionKey));
      actions.appendChild(resetBtn);
    }

    wrapper.appendChild(actions);
    return { wrapper, textarea: ta };
  }

  function createPencilIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "13");
    svg.setAttribute("height", "13");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const p1 = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p1.setAttribute("d", "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7");
    const p2 = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p2.setAttribute("d", "M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z");

    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function updateEditBriefButtonLabel() {
    const allOpen = SECTION_KEYS.every((key) => openBriefEditors.has(key));
    editBriefLabel.textContent = allOpen ? "Done Editing" : "Edit Brief";
  }

  function updateEditedBanner() {
    customEditBanner.classList.toggle("hidden", editedSections.size === 0);
  }

  function resetSingleSection(sectionKey) {
    if (!currentBrief || !originalGeneratedSnapshot) return;
    const snap = originalGeneratedSnapshot;
    switch (sectionKey) {
      case "original":
        currentBrief.original_request = snap.original_request;
        break;
      case "confirmed":
        currentBrief.confirmed_requirements = deepClone(snap.confirmed_requirements);
        break;
      case "unclear":
        currentBrief.unclear_requirements = deepClone(snap.unclear_requirements);
        break;
      case "missing":
        currentBrief.missing_information = deepClone(snap.missing_information);
        break;
      case "deliverables":
        currentBrief.deliverables = deepClone(snap.deliverables);
        break;
      case "questions":
        currentBrief.client_questions = deepClone(snap.client_questions);
        break;
      default:
        return;
    }
    editedSections.delete(sectionKey);
    openBriefEditors.delete(sectionKey);
    openCardEditors.delete(sectionKey);
    briefEditorTextareas.delete(sectionKey);
    cardEditorTextareas.delete(sectionKey);
    rerenderAllSections();
    showToast("Section reset to generated content.");
  }

  // ---------------------------------------------------------------------------
  // Rendering Functions (all user content safely inserted via textContent)
  // ---------------------------------------------------------------------------

  function renderEmptyState(container, message) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = message;
    container.appendChild(li);
  }

  function renderConfirmed(items) {
    confirmedList.innerHTML = "";
    countConfirmed.textContent = String(items.length);
    statConfirmed.textContent = String(items.length);

    if (!items.length) {
      renderEmptyState(
        confirmedList,
        "No concrete requirements were clearly confirmed yet. Ask the client questions below before committing to scope."
      );
      return;
    }

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "item-row";
      const mainText = document.createElement("div");
      mainText.textContent = item.text;
      li.appendChild(mainText);
      confirmedList.appendChild(li);
    });
  }

  function renderUnclear(items) {
    unclearList.innerHTML = "";
    countUnclear.textContent = String(items.length);
    statUnclear.textContent = String(items.length);

    if (!items.length) {
      renderEmptyState(unclearList, "No vague or hesitant phrases were flagged in this message.");
      return;
    }

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "item-row";

      const mainText = document.createElement("div");
      mainText.textContent = item.text;
      li.appendChild(mainText);

      if (item.reason) {
        const sub = document.createElement("span");
        sub.className = "item-sub";
        sub.textContent = item.reason;
        li.appendChild(sub);
      }
      unclearList.appendChild(li);
    });
  }

  function renderMissing(items) {
    missingList.innerHTML = "";
    countMissing.textContent = String(items.length);
    statMissing.textContent = String(items.length);

    if (!items.length) {
      renderEmptyState(missingList, "All core project brief details appear to be covered.");
      return;
    }

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "item-row";

      if (item.category) {
        const tag = document.createElement("span");
        tag.className = "item-category-tag";
        tag.textContent = item.category;
        li.appendChild(tag);
      }

      const detail = document.createElement("div");
      detail.textContent = item.detail;
      li.appendChild(detail);

      missingList.appendChild(li);
    });
  }

  function updateChecklistProgress() {
    if (!currentBrief) return;
    const total = currentBrief.deliverables.length;
    const done = currentBrief.deliverables.filter((d) => d.checked).length;
    checklistProgress.textContent = `${done} / ${total} completed`;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    checklistProgressBar.style.width = `${pct}%`;
  }

  function renderDeliverables(items) {
    deliverablesList.innerHTML = "";
    statDeliverables.textContent = String(items.length);

    if (!items.length) {
      renderEmptyState(deliverablesList, "No deliverables listed yet. Click Edit to add tasks.");
      updateChecklistProgress();
      return;
    }

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "checklist-item" + (item.checked ? " is-checked" : "");

      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(item.checked);
      checkbox.setAttribute("aria-label", item.title);

      checkbox.addEventListener("change", () => {
        item.checked = checkbox.checked;
        li.classList.toggle("is-checked", item.checked);
        updateChecklistProgress();
        if (!openBriefEditors.has("deliverables")) {
          renderFinalBriefDocument();
        }
      });

      const content = document.createElement("span");
      content.className = "checklist-content";

      const cat = document.createElement("span");
      cat.className = "checklist-cat";
      cat.textContent = item.category || "Task";

      const title = document.createElement("span");
      title.className = "checklist-title";
      title.textContent = item.title;

      content.appendChild(cat);
      content.appendChild(title);
      label.appendChild(checkbox);
      label.appendChild(content);
      li.appendChild(label);
      deliverablesList.appendChild(li);
    });

    updateChecklistProgress();
  }

  function renderQuestions(items) {
    questionsList.innerHTML = "";
    statQuestions.textContent = String(items.length);

    if (!items.length) {
      const li = document.createElement("li");
      li.className = "empty-state";
      li.textContent = "No client questions listed. Click Edit to add your own.";
      questionsList.appendChild(li);
      return;
    }

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "question-item";

      const body = document.createElement("div");
      body.className = "question-body";

      const qText = document.createElement("div");
      qText.textContent = item.question;
      body.appendChild(qText);

      const meta = document.createElement("div");
      meta.className = "question-meta";

      const badge = document.createElement("span");
      const isUnclear = item.source === "unclear";
      badge.className = `source-badge ${isUnclear ? "source-unclear" : "source-missing"}`;
      badge.textContent = isUnclear ? "From Unclear" : "From Missing";
      meta.appendChild(badge);

      if (item.context) {
        const ctx = document.createElement("span");
        ctx.className = "question-context";
        ctx.textContent = item.context;
        meta.appendChild(ctx);
      }

      body.appendChild(meta);
      li.appendChild(body);
      questionsList.appendChild(li);
    });
  }

  function syncCardEditorUI(sectionKey) {
    const editorContainer = document.getElementById(`card-editor-${sectionKey}`);
    const listMap = {
      confirmed: confirmedList,
      unclear: unclearList,
      missing: missingList,
      deliverables: deliverablesList,
      questions: questionsList,
    };
    const listEl = listMap[sectionKey];
    const editBtn = document.querySelector(`[data-edit-section="${sectionKey}"]`);
    if (!editorContainer || !listEl || !currentBrief) return;

    const isOpen = openCardEditors.has(sectionKey);
    if (editBtn) {
      const label = editBtn.querySelector("span");
      if (label) label.textContent = isOpen ? "Close" : "Edit";
    }

    if (!isOpen) {
      editorContainer.innerHTML = "";
      editorContainer.classList.add("hidden");
      cardEditorTextareas.delete(sectionKey);
      listEl.classList.remove("hidden");
      return;
    }

    const existingValue = cardEditorTextareas.has(sectionKey)
      ? cardEditorTextareas.get(sectionKey).value
      : serializeSection(sectionKey, currentBrief);

    editorContainer.innerHTML = "";
    const { wrapper, textarea: ta } = buildInlineEditor(
      sectionKey,
      existingValue,
      (val) => {
        applySectionUpdate(sectionKey, val);
        openCardEditors.delete(sectionKey);
        cardEditorTextareas.delete(sectionKey);
        rerenderAllSections();
        showToast(`${SECTION_META[sectionKey].title.replace(/^\d+\.\s*/, "")} updated.`);
      },
      () => {
        openCardEditors.delete(sectionKey);
        cardEditorTextareas.delete(sectionKey);
        syncCardEditorUI(sectionKey);
      }
    );
    editorContainer.appendChild(wrapper);
    editorContainer.classList.remove("hidden");
    listEl.classList.add("hidden");
    cardEditorTextareas.set(sectionKey, ta);
    ta.focus();
  }

  function createEditableBriefSection(sectionKey, renderContentFn) {
    const meta = SECTION_META[sectionKey];
    const isEditing = openBriefEditors.has(sectionKey);

    const section = document.createElement("div");
    section.className = "brief-doc-section" + (isEditing ? " is-editing" : "");
    section.setAttribute("data-brief-section", sectionKey);

    const header = document.createElement("div");
    header.className = "brief-doc-section-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "brief-doc-title-group";
    const h4 = document.createElement("h4");
    h4.textContent = meta.title;
    titleGroup.appendChild(h4);

    if (editedSections.has(sectionKey)) {
      const badge = document.createElement("span");
      badge.className = "edited-badge";
      badge.textContent = "Edited";
      titleGroup.appendChild(badge);
    }

    const actions = document.createElement("div");
    actions.className = "brief-doc-section-actions";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "section-edit-btn";
    toggleBtn.setAttribute("aria-label", isEditing ? `Close editor for ${meta.title}` : `Edit ${meta.title}`);
    toggleBtn.appendChild(createPencilIcon());
    const btnSpan = document.createElement("span");
    btnSpan.textContent = isEditing ? "Close" : "Edit";
    toggleBtn.appendChild(btnSpan);

    toggleBtn.addEventListener("click", () => {
      if (openBriefEditors.has(sectionKey)) {
        openBriefEditors.delete(sectionKey);
        briefEditorTextareas.delete(sectionKey);
      } else {
        openBriefEditors.add(sectionKey);
      }
      renderFinalBriefDocument();
      const targetTa = briefEditorTextareas.get(sectionKey);
      if (targetTa) targetTa.focus();
    });

    actions.appendChild(toggleBtn);
    header.appendChild(titleGroup);
    header.appendChild(actions);
    section.appendChild(header);

    if (isEditing) {
      const initialVal = briefEditorTextareas.has(sectionKey)
        ? briefEditorTextareas.get(sectionKey).value
        : serializeSection(sectionKey, currentBrief);

      const { wrapper, textarea: ta } = buildInlineEditor(
        sectionKey,
        initialVal,
        (val) => {
          applySectionUpdate(sectionKey, val);
          openBriefEditors.delete(sectionKey);
          briefEditorTextareas.delete(sectionKey);
          rerenderAllSections();
          showToast(`${meta.title.replace(/^\d+\.\s*/, "")} saved.`);
        },
        () => {
          openBriefEditors.delete(sectionKey);
          briefEditorTextareas.delete(sectionKey);
          renderFinalBriefDocument();
        }
      );
      briefEditorTextareas.set(sectionKey, ta);
      section.appendChild(wrapper);
    } else {
      briefEditorTextareas.delete(sectionKey);
      renderContentFn(section);
    }

    return section;
  }

  function renderFinalBriefDocument() {
    if (!currentBrief) return;

    // Preserve any unsaved typing in other open editors before rebuilding DOM
    const savedDrafts = new Map();
    briefEditorTextareas.forEach((ta, key) => {
      if (openBriefEditors.has(key)) {
        savedDrafts.set(key, ta.value);
      }
    });

    briefDocument.innerHTML = "";

    // 1. Original Request
    briefDocument.appendChild(
      createEditableBriefSection("original", (sec) => {
        const quote = document.createElement("blockquote");
        quote.className = "brief-original-quote";
        quote.textContent = currentBrief.original_request || "(Not specified)";
        sec.appendChild(quote);
      })
    );

    // 2. Confirmed Requirements
    briefDocument.appendChild(
      createEditableBriefSection("confirmed", (sec) => {
        const ul = document.createElement("ul");
        ul.className = "brief-doc-list";
        if (currentBrief.confirmed_requirements.length) {
          currentBrief.confirmed_requirements.forEach((item) => {
            const li = document.createElement("li");
            li.textContent = item.text;
            ul.appendChild(li);
          });
        } else {
          const li = document.createElement("li");
          li.textContent = "No concrete requirements were clearly confirmed.";
          ul.appendChild(li);
        }
        sec.appendChild(ul);
      })
    );

    // 3. Unclear Requirements
    briefDocument.appendChild(
      createEditableBriefSection("unclear", (sec) => {
        const ul = document.createElement("ul");
        ul.className = "brief-doc-list";
        if (currentBrief.unclear_requirements.length) {
          currentBrief.unclear_requirements.forEach((item) => {
            const li = document.createElement("li");
            li.textContent = item.reason ? `${item.text} — ${item.reason}` : item.text;
            ul.appendChild(li);
          });
        } else {
          const li = document.createElement("li");
          li.textContent = "No ambiguous wording detected.";
          ul.appendChild(li);
        }
        sec.appendChild(ul);
      })
    );

    // 4. Missing Information
    briefDocument.appendChild(
      createEditableBriefSection("missing", (sec) => {
        const ul = document.createElement("ul");
        ul.className = "brief-doc-list";
        if (currentBrief.missing_information.length) {
          currentBrief.missing_information.forEach((item) => {
            const li = document.createElement("li");
            li.textContent = `${item.category}: ${item.detail}`;
            ul.appendChild(li);
          });
        } else {
          const li = document.createElement("li");
          li.textContent = "No major missing information identified.";
          ul.appendChild(li);
        }
        sec.appendChild(ul);
      })
    );

    // 5. Deliverables Checklist
    briefDocument.appendChild(
      createEditableBriefSection("deliverables", (sec) => {
        const ul = document.createElement("ul");
        ul.className = "brief-doc-list checklist-preview";
        if (currentBrief.deliverables.length) {
          currentBrief.deliverables.forEach((item) => {
            const li = document.createElement("li");
            const status = item.checked ? "☑" : "☐";
            li.textContent = `${status} ${item.title}${item.category ? ` (${item.category})` : ""}`;
            ul.appendChild(li);
          });
        } else {
          const li = document.createElement("li");
          li.textContent = "☐ Define deliverables once requirements are clarified.";
          ul.appendChild(li);
        }
        sec.appendChild(ul);
      })
    );

    // 6. Questions for the Client
    briefDocument.appendChild(
      createEditableBriefSection("questions", (sec) => {
        const ol = document.createElement("ol");
        ol.className = "brief-doc-list";
        if (currentBrief.client_questions.length) {
          currentBrief.client_questions.forEach((item) => {
            const li = document.createElement("li");
            li.textContent = item.question;
            ol.appendChild(li);
          });
        } else {
          const li = document.createElement("li");
          li.textContent = "Are there any additional requirements or constraints we should know about?";
          ol.appendChild(li);
        }
        sec.appendChild(ol);
      })
    );

    // Restore preserved unsaved drafts across other open editors
    savedDrafts.forEach((val, key) => {
      const ta = briefEditorTextareas.get(key);
      if (ta) ta.value = val;
    });

    updateEditedBanner();
    updateEditBriefButtonLabel();
  }

  function rerenderAllSections() {
    if (!currentBrief) return;
    renderConfirmed(currentBrief.confirmed_requirements || []);
    renderUnclear(currentBrief.unclear_requirements || []);
    renderMissing(currentBrief.missing_information || []);
    renderDeliverables(currentBrief.deliverables || []);
    renderQuestions(currentBrief.client_questions || []);
    ["confirmed", "unclear", "missing", "deliverables", "questions"].forEach(syncCardEditorUI);
    renderFinalBriefDocument();
  }

  function renderResults(data) {
    currentBrief = deepClone(data);
    originalGeneratedSnapshot = deepClone(data);
    editedSections.clear();
    openBriefEditors.clear();
    openCardEditors.clear();
    briefEditorTextareas.clear();
    cardEditorTextareas.clear();

    projectTypeBadge.textContent = currentBrief.project_type || "Project Brief";
    analysisModeBadge.textContent = formatModeBadge(currentBrief.analysis_mode);
    resultsSummary.textContent = currentBrief.summary || "";

    rerenderAllSections();

    resultsSection.classList.remove("hidden");
    resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------------------------------------------------------------------------
  // API Submission
  // ---------------------------------------------------------------------------

  async function submitAnalysis(isRegenerate = false) {
    clearAlerts();
    const requestText = textarea.value.trim();

    if (!requestText) {
      showError("Please enter a client project request before generating a brief.");
      textarea.focus();
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/generate-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: requestText }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload || payload.success === false) {
        const msg =
          (payload && payload.error) ||
          "Could not analyze the request right now. Please try again.";
        showError(msg);
        return;
      }

      if (payload.is_relevant === false) {
        resultsSection.classList.add("hidden");
        currentBrief = null;
        originalGeneratedSnapshot = null;
        showRelevanceNotice(
          payload.message ||
            "This input doesn't look like a project request. Please paste an actual client message."
        );
        return;
      }

      renderResults(payload);
      showToast(isRegenerate ? "Brief regenerated from your request." : "Project brief generated!");
    } catch (_err) {
      showError(
        "Unable to reach the BriefReady server. Make sure the Flask backend is running and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Copy Brief Handler (shared by both Copy Brief buttons)
  // ---------------------------------------------------------------------------

  function setCopyLabels(text) {
    document.querySelectorAll(".copy-brief-label").forEach((el) => {
      el.textContent = text;
    });
  }

  async function handleCopyBrief() {
    if (!currentBrief) return;
    const latestBrief = buildLatestBriefForCopy();
    const textToCopy = buildBriefPlainText(latestBrief);

    try {
      await copyToClipboard(textToCopy);
      setCopyLabels("Copied!");
      showToast("Brief copied successfully!");
      window.setTimeout(() => {
        setCopyLabels("Copy Brief");
      }, 2400);
    } catch (_err) {
      showToast(
        "Clipboard permission denied. Please allow clipboard access or select and copy the brief manually.",
        true
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Event Listeners
  // ---------------------------------------------------------------------------

  if (mobileMenuBtn && navLinks) {
    mobileMenuBtn.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("open");
      mobileMenuBtn.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        navLinks.classList.remove("open");
        mobileMenuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  document.querySelectorAll("[data-scroll-input]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      scrollToInput();
    });
  });

  document.querySelectorAll(".sample-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.getAttribute("data-sample");
      if (key && SAMPLES[key]) {
        textarea.value = SAMPLES[key];
        clearAlerts();
        updateCounts();
        textarea.focus();
      }
    });
  });

  document.querySelectorAll("[data-edit-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!currentBrief) return;
      const sectionKey = btn.getAttribute("data-edit-section");
      if (!sectionKey) return;
      if (openCardEditors.has(sectionKey)) {
        openCardEditors.delete(sectionKey);
        cardEditorTextareas.delete(sectionKey);
      } else {
        openCardEditors.add(sectionKey);
      }
      syncCardEditorUI(sectionKey);
    });
  });

  textarea.addEventListener("input", () => {
    updateCounts();
    if (textarea.value.trim()) {
      inputErrorEl.classList.add("hidden");
      textarea.classList.remove("is-invalid");
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitAnalysis(false);
  });

  clearBtn.addEventListener("click", () => {
    textarea.value = "";
    clearAlerts();
    updateCounts();
    textarea.focus();
    showToast("Input cleared.");
  });

  copyQuestionsBtn.addEventListener("click", async () => {
    if (!currentBrief) return;
    const latest = buildLatestBriefForCopy();
    if (!latest.client_questions.length) return;
    const text = latest.client_questions
      .map((q, i) => `${i + 1}. ${q.question}`)
      .join("\n");
    try {
      await copyToClipboard(text);
      showToast("Client questions copied!");
    } catch (_err) {
      showToast(
        "Clipboard permission denied. Please select and copy the questions manually.",
        true
      );
    }
  });

  editBriefBtn.addEventListener("click", () => {
    if (!currentBrief) return;
    const allOpen = SECTION_KEYS.every((key) => openBriefEditors.has(key));
    if (allOpen) {
      // Save only sections whose text actually changed
      let changedCount = 0;
      SECTION_KEYS.forEach((key) => {
        const ta = briefEditorTextareas.get(key);
        if (ta && applySectionUpdate(key, ta.value)) {
          changedCount += 1;
        }
      });
      openBriefEditors.clear();
      briefEditorTextareas.clear();
      rerenderAllSections();
      showToast(changedCount > 0 ? "All brief section edits saved." : "No changes to save.");
    } else {
      SECTION_KEYS.forEach((key) => openBriefEditors.add(key));
      renderFinalBriefDocument();
      const firstTa = briefEditorTextareas.get("original");
      if (firstTa) firstTa.focus();
    }
  });

  resetBriefViewBtn.addEventListener("click", () => {
    if (!originalGeneratedSnapshot) return;
    renderResults(originalGeneratedSnapshot);
    showToast("Restored original generated brief.");
  });

  copyBriefBtn.addEventListener("click", handleCopyBrief);
  if (copyBriefTopBtn) {
    copyBriefTopBtn.addEventListener("click", handleCopyBrief);
  }

  regenerateBtn.addEventListener("click", () => {
    submitAnalysis(true);
  });

  // Initialize character counter on load
  updateCounts();
})();
