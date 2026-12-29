/**
 * BriefReady Frontend Controller
 * Handles validation, POST /generate-brief communication, dynamic rendering,
 * interactive deliverables checklist, and Edit / Copy / Generate Again controls.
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

  // Application state
  let currentBrief = null;
  let customEditedBriefText = null;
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
  const briefEditor = document.getElementById("brief-editor");
  const briefEditorTextarea = document.getElementById("brief-editor-textarea");
  const editBriefBtn = document.getElementById("edit-brief-btn");
  const editBriefLabel = document.getElementById("edit-brief-label");
  const copyBriefBtn = document.getElementById("copy-brief-btn");
  const copyBriefLabel = document.getElementById("copy-brief-label");
  const regenerateBtn = document.getElementById("regenerate-btn");
  const saveBriefBtn = document.getElementById("save-brief-btn");
  const cancelEditBtn = document.getElementById("cancel-edit-btn");
  const customEditBanner = document.getElementById("custom-edit-banner");
  const resetBriefViewBtn = document.getElementById("reset-brief-view-btn");
  const toastEl = document.getElementById("toast");

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2800);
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
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(helper);
    if (!ok) {
      throw new Error("Copy failed");
    }
  }

  function formatModeBadge(mode) {
    if (mode === "ai-gemini" || mode === "ai-openai") {
      return "AI-Powered Analysis";
    }
    return "Rule-Based Analysis";
  }

  // ---------------------------------------------------------------------------
  // Plain-text Brief Builder (used for Edit & Copy)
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
    lines.push(data.original_request);
    lines.push("");

    lines.push("2. CONFIRMED REQUIREMENTS");
    lines.push("-------------------------");
    if (data.confirmed_requirements.length) {
      data.confirmed_requirements.forEach((item) => lines.push(`- ${item.text}`));
    } else {
      lines.push("- No concrete requirements were clearly confirmed in the original message.");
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
        lines.push(`${mark} ${item.title} (${item.category})`);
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
        // Keep the Final Project Brief synced when not manually overridden
        if (customEditedBriefText === null) {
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
      li.textContent = "No additional client questions were generated.";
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

  function createBriefSection(titleText) {
    const section = document.createElement("div");
    section.className = "brief-doc-section";
    const h4 = document.createElement("h4");
    h4.textContent = titleText;
    section.appendChild(h4);
    return section;
  }

  function renderFinalBriefDocument() {
    if (!currentBrief) return;
    briefDocument.innerHTML = "";

    if (customEditedBriefText !== null) {
      customEditBanner.classList.remove("hidden");
      const pre = document.createElement("pre");
      pre.className = "brief-custom-pre";
      pre.textContent = customEditedBriefText;
      briefDocument.appendChild(pre);
      return;
    }

    customEditBanner.classList.add("hidden");

    // 1. Original Request
    const s1 = createBriefSection("1. Original Client Request");
    const quote = document.createElement("blockquote");
    quote.className = "brief-original-quote";
    quote.textContent = currentBrief.original_request;
    s1.appendChild(quote);
    briefDocument.appendChild(s1);

    // 2. Confirmed Requirements
    const s2 = createBriefSection("2. Confirmed Requirements");
    const u2 = document.createElement("ul");
    u2.className = "brief-doc-list";
    if (currentBrief.confirmed_requirements.length) {
      currentBrief.confirmed_requirements.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item.text;
        u2.appendChild(li);
      });
    } else {
      const li = document.createElement("li");
      li.textContent = "No concrete requirements were clearly confirmed in the original message.";
      u2.appendChild(li);
    }
    s2.appendChild(u2);
    briefDocument.appendChild(s2);

    // 3. Unclear Requirements
    const s3 = createBriefSection("3. Unclear Requirements");
    const u3 = document.createElement("ul");
    u3.className = "brief-doc-list";
    if (currentBrief.unclear_requirements.length) {
      currentBrief.unclear_requirements.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item.reason ? `${item.text} — ${item.reason}` : item.text;
        u3.appendChild(li);
      });
    } else {
      const li = document.createElement("li");
      li.textContent = "No ambiguous wording detected.";
      u3.appendChild(li);
    }
    s3.appendChild(u3);
    briefDocument.appendChild(s3);

    // 4. Missing Information
    const s4 = createBriefSection("4. Missing Information");
    const u4 = document.createElement("ul");
    u4.className = "brief-doc-list";
    if (currentBrief.missing_information.length) {
      currentBrief.missing_information.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = `${item.category}: ${item.detail}`;
        u4.appendChild(li);
      });
    } else {
      const li = document.createElement("li");
      li.textContent = "No major missing information identified.";
      u4.appendChild(li);
    }
    s4.appendChild(u4);
    briefDocument.appendChild(s4);

    // 5. Deliverables Checklist
    const s5 = createBriefSection("5. Deliverables Checklist");
    const u5 = document.createElement("ul");
    u5.className = "brief-doc-list checklist-preview";
    currentBrief.deliverables.forEach((item) => {
      const li = document.createElement("li");
      const status = item.checked ? "☑" : "☐";
      li.textContent = `${status} ${item.title} (${item.category})`;
      u5.appendChild(li);
    });
    s5.appendChild(u5);
    briefDocument.appendChild(s5);

    // 6. Questions for the Client
    const s6 = createBriefSection("6. Questions for the Client");
    const o6 = document.createElement("ol");
    o6.className = "brief-doc-list";
    currentBrief.client_questions.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item.question;
      o6.appendChild(li);
    });
    s6.appendChild(o6);
    briefDocument.appendChild(s6);
  }

  function exitEditMode() {
    briefEditor.classList.add("hidden");
    briefDocument.classList.remove("hidden");
    editBriefLabel.textContent = "Edit Brief";
  }

  function renderResults(data) {
    currentBrief = data;
    customEditedBriefText = null;
    exitEditMode();

    projectTypeBadge.textContent = data.project_type || "Project Brief";
    analysisModeBadge.textContent = formatModeBadge(data.analysis_mode);
    resultsSummary.textContent = data.summary || "";

    renderConfirmed(data.confirmed_requirements || []);
    renderUnclear(data.unclear_requirements || []);
    renderMissing(data.missing_information || []);
    renderDeliverables(data.deliverables || []);
    renderQuestions(data.client_questions || []);
    renderFinalBriefDocument();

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
    if (!currentBrief || !currentBrief.client_questions.length) return;
    const text = currentBrief.client_questions
      .map((q, i) => `${i + 1}. ${q.question}`)
      .join("\n");
    try {
      await copyToClipboard(text);
      showToast("Client questions copied!");
    } catch (_err) {
      showToast("Could not copy automatically. Please select and copy manually.");
    }
  });

  editBriefBtn.addEventListener("click", () => {
    if (!currentBrief) return;
    const isEditing = !briefEditor.classList.contains("hidden");
    if (isEditing) {
      exitEditMode();
      return;
    }
    briefEditorTextarea.value =
      customEditedBriefText !== null
        ? customEditedBriefText
        : buildBriefPlainText(currentBrief);
    briefDocument.classList.add("hidden");
    briefEditor.classList.remove("hidden");
    editBriefLabel.textContent = "Close Editor";
    briefEditorTextarea.focus();
  });

  saveBriefBtn.addEventListener("click", () => {
    if (!currentBrief) return;
    const updated = briefEditorTextarea.value.trim();
    if (!updated) {
      showToast("Brief cannot be empty.");
      briefEditorTextarea.focus();
      return;
    }
    customEditedBriefText = updated;
    exitEditMode();
    renderFinalBriefDocument();
    showToast("Brief edits saved.");
  });

  cancelEditBtn.addEventListener("click", () => {
    exitEditMode();
  });

  resetBriefViewBtn.addEventListener("click", () => {
    customEditedBriefText = null;
    renderFinalBriefDocument();
    showToast("Restored generated brief view.");
  });

  copyBriefBtn.addEventListener("click", async () => {
    if (!currentBrief) return;
    const textToCopy = !briefEditor.classList.contains("hidden")
      ? briefEditorTextarea.value
      : customEditedBriefText !== null
        ? customEditedBriefText
        : buildBriefPlainText(currentBrief);

    try {
      await copyToClipboard(textToCopy);
      copyBriefLabel.textContent = "Copied!";
      showToast("Final project brief copied to clipboard!");
      window.setTimeout(() => {
        copyBriefLabel.textContent = "Copy Brief";
      }, 2200);
    } catch (_err) {
      showToast("Could not copy automatically. Please use Edit Brief to copy manually.");
    }
  });

  regenerateBtn.addEventListener("click", () => {
    submitAnalysis(true);
  });

  // Initialize character counter on load
  updateCounts();
})();
