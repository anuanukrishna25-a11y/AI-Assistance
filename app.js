/* AI Career Assistant — Zero-persistence client-side app using Groq (openai/gpt-oss-120b) */
(() => {
  "use strict";

  const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
  const GROQ_MODEL = "openai/gpt-oss-120b";
  const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
  const MAX_RESUME_CHARS = 24000;

  // Strictly in-memory session state (never written to localStorage, sessionStorage, IndexedDB, or cookies)
  const state = {
    apiKey: (window.AI_CAREER_CONFIG && window.AI_CAREER_CONFIG.GROQ_API_KEY) || "",
    resumeText: "",
    resumeFileName: "",
    interview: {
      active: false,
      totalQuestions: 5,
      focus: "",
      role: "",
      currentIndex: 0,
      currentQuestion: null,
      history: [] // { question, category, answer, score, strengths, improvements, sampleAnswer }
    }
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const els = {
    apiKeyBtn: $("apiKeyBtn"),
    apiKeyDot: $("apiKeyDot"),
    apiKeyModal: $("apiKeyModal"),
    apiKeyInput: $("apiKeyInput"),
    saveApiKeyBtn: $("saveApiKeyBtn"),
    closeModalBtn: $("closeModalBtn"),

    dropzone: $("dropzone"),
    resumeFileInput: $("resumeFileInput"),
    pasteToggleRow: $("pasteToggleRow"),
    togglePasteBtn: $("togglePasteBtn"),
    pasteResumeBox: $("pasteResumeBox"),
    pastedResumeInput: $("pastedResumeInput"),
    loadPastedResumeBtn: $("loadPastedResumeBtn"),
    cancelPasteBtn: $("cancelPasteBtn"),
    resumeLoadedBar: $("resumeLoadedBar"),
    resumeFileName: $("resumeFileName"),
    resumeStats: $("resumeStats"),
    togglePreviewBtn: $("togglePreviewBtn"),
    replaceFileBtn: $("replaceFileBtn"),
    clearSessionBtn: $("clearSessionBtn"),
    uploadError: $("uploadError"),
    resumePreviewBox: $("resumePreviewBox"),
    resumePreviewText: $("resumePreviewText"),
    closePreviewBtn: $("closePreviewBtn"),
    noResumeBanner: $("noResumeBanner"),

    tabBtns: document.querySelectorAll(".tab-btn"),
    panels: {
      ats: $("panel-ats"),
      improver: $("panel-improver"),
      interview: $("panel-interview")
    },

    // ATS
    atsJobDesc: $("atsJobDesc"),
    runAtsBtn: $("runAtsBtn"),
    atsError: $("atsError"),
    atsLoading: $("atsLoading"),
    atsResults: $("atsResults"),
    atsGaugeFill: $("atsGaugeFill"),
    atsScoreNum: $("atsScoreNum"),
    atsTierBadge: $("atsTierBadge"),
    atsSummaryText: $("atsSummaryText"),
    atsMissingChips: $("atsMissingChips"),
    atsMatchedChips: $("atsMatchedChips"),
    atsRecommendations: $("atsRecommendations"),

    // Improver
    improverRole: $("improverRole"),
    coverLetterTone: $("coverLetterTone"),
    improverJd: $("improverJd"),
    rewriteBulletsBtn: $("rewriteBulletsBtn"),
    generateCoverBtn: $("generateCoverBtn"),
    improverError: $("improverError"),
    improverLoading: $("improverLoading"),
    improverLoadingText: $("improverLoadingText"),
    rewritesResult: $("rewritesResult"),
    rewritesList: $("rewritesList"),
    coverLetterResult: $("coverLetterResult"),
    coverLetterBody: $("coverLetterBody"),
    copyCoverBtn: $("copyCoverBtn"),
    downloadCoverBtn: $("downloadCoverBtn"),

    // Mock Interview
    interviewSetup: $("interviewSetup"),
    interviewFocus: $("interviewFocus"),
    interviewCount: $("interviewCount"),
    interviewRole: $("interviewRole"),
    startInterviewBtn: $("startInterviewBtn"),
    interviewError: $("interviewError"),
    interviewLoading: $("interviewLoading"),
    interviewLoadingText: $("interviewLoadingText"),
    interviewActive: $("interviewActive"),
    interviewProgressLabel: $("interviewProgressLabel"),
    interviewCategoryBadge: $("interviewCategoryBadge"),
    interviewProgressFill: $("interviewProgressFill"),
    interviewQuestionText: $("interviewQuestionText"),
    interviewQuestionContext: $("interviewQuestionContext"),
    answerFormArea: $("answerFormArea"),
    interviewAnswerInput: $("interviewAnswerInput"),
    submitAnswerBtn: $("submitAnswerBtn"),
    restartInterviewBtn: $("restartInterviewBtn"),
    answerFeedbackArea: $("answerFeedbackArea"),
    answerScoreNum: $("answerScoreNum"),
    answerScoreVerdict: $("answerScoreVerdict"),
    answerStrengthsList: $("answerStrengthsList"),
    answerImprovementsList: $("answerImprovementsList"),
    answerSampleText: $("answerSampleText"),
    nextQuestionBtn: $("nextQuestionBtn"),
    interviewSummary: $("interviewSummary"),
    finalAvgScore: $("finalAvgScore"),
    finalSummaryText: $("finalSummaryText"),
    finalBreakdownList: $("finalBreakdownList"),
    newInterviewBtn: $("newInterviewBtn"),

    toast: $("toast")
  };

  // Configure PDF.js worker only on HTTP/HTTPS (file:// falls back to main-thread parser cleanly)
  if (window.pdfjsLib && window.location.protocol !== "file:") {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => els.toast.classList.add("hidden"), 2500);
  }

  function updateApiKeyIndicator() {
    if (state.apiKey && state.apiKey.trim()) {
      els.apiKeyDot.classList.add("ready");
      els.apiKeyBtn.title = "Groq API key loaded in memory";
    } else {
      els.apiKeyDot.classList.remove("ready");
      els.apiKeyBtn.title = "No Groq API key set — click to configure";
    }
  }

  function showError(el, msg) {
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function hideError(el) {
    el.textContent = "";
    el.classList.add("hidden");
  }

  function updateToolAvailability() {
    const hasResume = Boolean(state.resumeText.trim());
    els.runAtsBtn.disabled = !hasResume;
    els.rewriteBulletsBtn.disabled = !hasResume;
    els.generateCoverBtn.disabled = !hasResume;
    els.startInterviewBtn.disabled = !hasResume;
    els.noResumeBanner.classList.toggle("hidden", hasResume);
  }

  function getTrimmedResume() {
    if (state.resumeText.length <= MAX_RESUME_CHARS) return state.resumeText;
    return state.resumeText.slice(0, MAX_RESUME_CHARS) + "\n...[truncated for length]";
  }

  // ---- Groq API Client ----
  async function callGroq({ systemPrompt, userPrompt, expectJson = false, temperature = 0.35 }) {
    const key = state.apiKey.trim();
    if (!key) {
      openApiModal();
      throw new Error("Please enter your Groq API key to run AI analysis.");
    }

    const payload = {
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature,
      max_completion_tokens: 3200
    };

    if (expectJson) {
      payload.response_format = { type: "json_object" };
    }

    const res = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const apiMsg = data?.error?.message || `Groq API error (HTTP ${res.status})`;
      throw new Error(apiMsg);
    }

    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Groq returned an empty response. Please try again.");
    }

    if (!expectJson) return content.trim();

    return parseJsonSafely(content);
  }

  function parseJsonSafely(raw) {
    const cleaned = raw.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      }
      throw new Error("Could not parse structured AI response. Please retry.");
    }
  }

  // ---- Resume Parsing (PDF / TXT in memory only) ----
  async function extractTextFromTxt(file) {
    const text = await file.text();
    return { text: text.trim(), meta: "TXT file" };
  }

  async function extractTextWithOcr(pdf, onProgress) {
    if (!window.Tesseract) {
      throw new Error("OCR engine could not be loaded. Check your internet connection or paste your resume text.");
    }

    const maxPages = Math.min(pdf.numPages, 5);
    let currentPage = 1;
    let worker = null;

    try {
      worker = await window.Tesseract.createWorker("eng", 1, {
        logger: (info) => {
          if (info && info.status === "recognizing text" && typeof info.progress === "number") {
            const pct = Math.round(info.progress * 100);
            onProgress(`Scanned PDF detected — running OCR (page ${currentPage}/${maxPages}: ${pct}%)...`);
          }
        }
      });

      const ocrPages = [];
      for (let i = 1; i <= maxPages; i += 1) {
        currentPage = i;
        onProgress(`Scanned PDF detected — running OCR (page ${i}/${maxPages})...`);
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");

        await page.render({ canvasContext: ctx, viewport }).promise;
        const { data } = await worker.recognize(canvas);
        if (data?.text?.trim()) {
          ocrPages.push(data.text.trim());
        }
        // Explicitly release canvas backing buffer from memory
        canvas.width = 0;
        canvas.height = 0;
      }

      return ocrPages.join("\n\n").trim();
    } catch (err) {
      if (window.location.protocol === "file:") {
        throw new Error(
          "This PDF is a scanned image, and browser security blocks OCR workers on file:// pages. Run .\\serve.ps1 (http://localhost:8080) for automatic OCR, or click 'Or paste resume text instead' below."
        );
      }
      throw new Error(`OCR failed for scanned PDF (${err.message || "unknown error"}). You can paste your resume text below instead.`);
    } finally {
      if (worker) {
        await worker.terminate().catch(() => {});
      }
    }
  }

  async function extractTextFromPdf(file, onProgress) {
    if (!window.pdfjsLib) {
      throw new Error("PDF parser failed to load. Check your internet connection or upload a TXT resume.");
    }
    const buffer = await file.arrayBuffer();
    const loadingTask = window.pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: window.location.protocol === "file:"
    });
    const pdf = await loadingTask.promise;
    const pages = [];

    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const textItems = content.items.map((item) => item.str || "").join(" ");

      // Also inspect form-field / annotation text in case resume text lives in PDF widgets
      let annotationText = "";
      try {
        const annotations = await page.getAnnotations();
        annotationText = annotations
          .map((a) => a.fieldValue || a.contents || "")
          .filter(Boolean)
          .join(" ");
      } catch {
        // Ignore annotation errors
      }

      const pageText = `${textItems} ${annotationText}`.replace(/\s+/g, " ").trim();
      if (pageText) pages.push(pageText);
    }

    let combined = pages.join("\n\n").trim();
    let methodLabel = `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"} (PDF)`;

    if (combined.length < 25) {
      onProgress("No embedded text found — switching to in-browser OCR...");
      combined = await extractTextWithOcr(pdf, onProgress);
      methodLabel = `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"} (PDF via OCR)`;
    }

    return { text: combined, meta: methodLabel };
  }

  function loadResumeTextIntoMemory(text, fileName, meta) {
    state.resumeText = text;
    state.resumeFileName = fileName;

    const words = text.split(/\s+/).filter(Boolean).length;
    els.dropzone.classList.add("hidden");
    els.pasteToggleRow.classList.add("hidden");
    els.pasteResumeBox.classList.add("hidden");
    els.resumeLoadedBar.classList.remove("hidden");
    els.resumeFileName.textContent = fileName;
    els.resumeStats.textContent = `${words.toLocaleString()} words • ${meta} • In memory only`;
    els.resumePreviewText.textContent = text;
    els.clearSessionBtn.classList.remove("hidden");

    resetToolOutputs();
    updateToolAvailability();
    showToast("Resume loaded in memory");
  }

  async function handleFileSelection(file) {
    if (!file) return;
    hideError(els.uploadError);

    if (file.size > MAX_FILE_BYTES) {
      showError(els.uploadError, "File exceeds 5 MB limit. Please upload a smaller PDF or TXT resume.");
      return;
    }

    const nameLower = file.name.toLowerCase();
    const isPdf = file.type === "application/pdf" || nameLower.endsWith(".pdf");
    const isTxt = file.type === "text/plain" || nameLower.endsWith(".txt");

    if (!isPdf && !isTxt) {
      showError(els.uploadError, "Unsupported file format. Please upload a .pdf or .txt resume.");
      return;
    }

    try {
      els.dropzone.classList.add("hidden");
      els.pasteToggleRow.classList.add("hidden");
      els.pasteResumeBox.classList.add("hidden");
      els.resumeLoadedBar.classList.remove("hidden");
      els.resumeFileName.textContent = file.name;
      els.resumeStats.textContent = "Reading in browser memory...";

      const updateStatus = (msg) => {
        els.resumeStats.textContent = msg;
      };

      const result = isPdf ? await extractTextFromPdf(file, updateStatus) : await extractTextFromTxt(file);
      if (!result.text || result.text.length < 25) {
        throw new Error(
          isPdf
            ? "Could not extract readable text from this PDF even after OCR. Try uploading a clearer PDF/.txt or paste your resume text below."
            : "The uploaded text file appears empty."
        );
      }

      loadResumeTextIntoMemory(result.text, file.name, result.meta);
    } catch (err) {
      clearResumeState(false);
      showError(els.uploadError, err.message || "Failed to read resume file.");
    }
  }

  function resetToolOutputs() {
    els.atsResults.classList.add("hidden");
    hideError(els.atsError);
    els.rewritesResult.classList.add("hidden");
    els.coverLetterResult.classList.add("hidden");
    hideError(els.improverError);
    resetInterviewUI();
  }

  function clearResumeState(notify = true) {
    state.resumeText = "";
    state.resumeFileName = "";
    els.resumeFileInput.value = "";
    els.resumePreviewText.textContent = "";
    els.resumePreviewBox.classList.add("hidden");
    els.resumeLoadedBar.classList.add("hidden");
    els.dropzone.classList.remove("hidden");
    els.pasteToggleRow.classList.remove("hidden");
    els.pasteResumeBox.classList.add("hidden");
    els.pastedResumeInput.value = "";
    els.clearSessionBtn.classList.add("hidden");
    hideError(els.uploadError);
    resetToolOutputs();
    updateToolAvailability();
    if (notify) showToast("Session cleared from memory");
  }

  // ---- Tab Navigation ----
  function switchTab(tabKey) {
    els.tabBtns.forEach((btn) => {
      const isActive = btn.dataset.tab === tabKey;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    Object.entries(els.panels).forEach(([key, panel]) => {
      panel.classList.toggle("hidden", key !== tabKey);
      panel.classList.toggle("active", key === tabKey);
    });
  }

  // ---- Tool 1: ATS Screener ----
  async function runAtsScreener() {
    hideError(els.atsError);
    const jd = els.atsJobDesc.value.trim();
    if (!jd) {
      showError(els.atsError, "Please paste a job description to analyze.");
      return;
    }

    els.runAtsBtn.disabled = true;
    els.atsLoading.classList.remove("hidden");
    els.atsResults.classList.add("hidden");

    try {
      const result = await callGroq({
        expectJson: true,
        temperature: 0.2,
        systemPrompt:
          "You are an expert Applicant Tracking System (ATS) and technical recruiter. Compare the candidate's resume against the job description objectively. Return ONLY valid JSON with keys: score (integer 0-100), summary (string, 2-3 crisp sentences), matched_keywords (array of up to 16 strings), missing_keywords (array of up to 16 strings of important skills/terms from the JD absent from the resume), recommendations (array of 3-5 concrete actionable strings).",
        userPrompt: `RESUME:\n${getTrimmedResume()}\n\nJOB DESCRIPTION:\n${jd.slice(0, 12000)}`
      });

      const score = Math.max(0, Math.min(100, Math.round(Number(result.score) || 0)));
      renderAtsResults({
        score,
        summary: result.summary || "Analysis complete.",
        matched: Array.isArray(result.matched_keywords) ? result.matched_keywords : [],
        missing: Array.isArray(result.missing_keywords) ? result.missing_keywords : [],
        recommendations: Array.isArray(result.recommendations) ? result.recommendations : []
      });
    } catch (err) {
      showError(els.atsError, err.message);
    } finally {
      els.atsLoading.classList.add("hidden");
      updateToolAvailability();
    }
  }

  function renderAtsResults({ score, summary, matched, missing, recommendations }) {
    const circumference = 2 * Math.PI * 52; // 326.73
    const offset = circumference - (score / 100) * circumference;

    els.atsGaugeFill.style.strokeDashoffset = String(offset);
    els.atsScoreNum.textContent = String(score);

    els.atsTierBadge.className = "tier-badge";
    if (score >= 75) {
      els.atsGaugeFill.style.stroke = "#059669";
      els.atsTierBadge.classList.add("tier-strong");
      els.atsTierBadge.textContent = "Strong Match";
    } else if (score >= 50) {
      els.atsGaugeFill.style.stroke = "#d97706";
      els.atsTierBadge.classList.add("tier-moderate");
      els.atsTierBadge.textContent = "Moderate Match";
    } else {
      els.atsGaugeFill.style.stroke = "#dc2626";
      els.atsTierBadge.classList.add("tier-weak");
      els.atsTierBadge.textContent = "Needs Tailoring";
    }

    els.atsSummaryText.textContent = summary;

    els.atsMissingChips.innerHTML = "";
    if (missing.length === 0) {
      els.atsMissingChips.innerHTML = '<span class="muted-small">No major missing keywords detected!</span>';
    } else {
      missing.forEach((kw) => {
        const span = document.createElement("span");
        span.className = "chip chip-missing";
        span.textContent = kw;
        els.atsMissingChips.appendChild(span);
      });
    }

    els.atsMatchedChips.innerHTML = "";
    if (matched.length === 0) {
      els.atsMatchedChips.innerHTML = '<span class="muted-small">No direct keyword matches found.</span>';
    } else {
      matched.forEach((kw) => {
        const span = document.createElement("span");
        span.className = "chip chip-matched";
        span.textContent = kw;
        els.atsMatchedChips.appendChild(span);
      });
    }

    els.atsRecommendations.innerHTML = "";
    recommendations.forEach((rec) => {
      const li = document.createElement("li");
      li.textContent = rec;
      els.atsRecommendations.appendChild(li);
    });

    els.atsResults.classList.remove("hidden");
  }

  // ---- Tool 2: Resume Improver & Cover Letter ----
  function setImproverBusy(busy, message = "") {
    els.rewriteBulletsBtn.disabled = busy || !state.resumeText.trim();
    els.generateCoverBtn.disabled = busy || !state.resumeText.trim();
    els.improverLoading.classList.toggle("hidden", !busy);
    if (message) els.improverLoadingText.textContent = message;
  }

  async function runRewriteBullets() {
    hideError(els.improverError);
    setImproverBusy(true, "Identifying weak lines and crafting impact-driven rewrites...");

    const role = els.improverRole.value.trim();
    const jd = els.improverJd.value.trim();

    try {
      const result = await callGroq({
        expectJson: true,
        temperature: 0.35,
        systemPrompt:
          "You are an executive resume coach. Identify 5 to 7 weak, passive, or vague bullet points/lines from the candidate's resume and rewrite them using strong action verbs, clear scope, and measurable impact (do not invent fake numbers—use placeholders like [X%] only when metric is missing, or sharpen existing facts). Return ONLY valid JSON: { \"rewrites\": [ { \"original\": \"...\", \"improved\": \"...\", \"reason\": \"...\" } ] }.",
        userPrompt: `TARGET ROLE: ${role || "General / Not specified"}\nTARGET JD (if any): ${jd.slice(0, 5000) || "None"}\n\nRESUME:\n${getTrimmedResume()}`
      });

      const items = Array.isArray(result.rewrites) ? result.rewrites : [];
      els.rewritesList.innerHTML = "";

      if (items.length === 0) {
        throw new Error("No rewrite suggestions were returned. Try adding more resume detail.");
      }

      items.forEach((item) => {
        const card = document.createElement("div");
        card.className = "rewrite-card";

        const compare = document.createElement("div");
        compare.className = "rewrite-compare";

        const before = document.createElement("div");
        before.className = "rewrite-box rewrite-before";
        before.innerHTML = '<div class="rewrite-label"><span>Original</span></div>';
        const beforeP = document.createElement("div");
        beforeP.textContent = item.original || "";
        before.appendChild(beforeP);

        const after = document.createElement("div");
        after.className = "rewrite-box rewrite-after";
        const afterHead = document.createElement("div");
        afterHead.className = "rewrite-label";
        afterHead.innerHTML = "<span>Improved</span>";

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "btn btn-ghost btn-sm";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", () => copyToClipboard(item.improved || "", "Improved line copied!"));
        afterHead.appendChild(copyBtn);

        const afterP = document.createElement("div");
        afterP.textContent = item.improved || "";
        after.append(afterHead, afterP);

        compare.append(before, after);

        const why = document.createElement("p");
        why.className = "rewrite-why";
        why.textContent = `Why this works: ${item.reason || "Stronger action verb and clearer outcome."}`;

        card.append(compare, why);
        els.rewritesList.appendChild(card);
      });

      els.rewritesResult.classList.remove("hidden");
    } catch (err) {
      showError(els.improverError, err.message);
    } finally {
      setImproverBusy(false);
    }
  }

  async function runGenerateCoverLetter() {
    hideError(els.improverError);
    setImproverBusy(true, "Drafting a tailored cover letter from your resume...");

    const role = els.improverRole.value.trim();
    const jd = els.improverJd.value.trim();
    const tone = els.coverLetterTone.value;

    try {
      const letter = await callGroq({
        expectJson: false,
        temperature: 0.45,
        systemPrompt:
          "You are an expert career writer. Write a compelling, authentic, modern cover letter (300-420 words) grounded strictly in facts from the candidate's resume. Avoid clichés and generic filler. Output only the cover letter text ready to send.",
        userPrompt: `TONE: ${tone}\nTARGET ROLE / COMPANY: ${role || "Target Role (use tasteful placeholders like [Company Name] if unknown)"}\nJOB DESCRIPTION (if any): ${jd.slice(0, 6000) || "None provided"}\n\nRESUME:\n${getTrimmedResume()}`
      });

      els.coverLetterBody.textContent = letter;
      els.coverLetterResult.classList.remove("hidden");
    } catch (err) {
      showError(els.improverError, err.message);
    } finally {
      setImproverBusy(false);
    }
  }

  async function copyToClipboard(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast("Copy failed — please select and copy manually.");
    }
  }

  // ---- Tool 3: Mock Interview ----
  function resetInterviewUI() {
    state.interview = {
      active: false,
      totalQuestions: 5,
      focus: "",
      role: "",
      currentIndex: 0,
      currentQuestion: null,
      history: []
    };
    els.interviewSetup.classList.remove("hidden");
    els.interviewActive.classList.add("hidden");
    els.interviewSummary.classList.add("hidden");
    els.answerFeedbackArea.classList.add("hidden");
    els.answerFormArea.classList.remove("hidden");
    els.interviewAnswerInput.value = "";
    hideError(els.interviewError);
  }

  async function startMockInterview() {
    hideError(els.interviewError);
    state.interview = {
      active: true,
      totalQuestions: Number(els.interviewCount.value) || 5,
      focus: els.interviewFocus.value,
      role: els.interviewRole.value.trim(),
      currentIndex: 0,
      currentQuestion: null,
      history: []
    };

    els.interviewSetup.classList.add("hidden");
    els.interviewSummary.classList.add("hidden");
    els.interviewActive.classList.add("hidden");

    await fetchNextInterviewQuestion();
  }

  async function fetchNextInterviewQuestion() {
    hideError(els.interviewError);
    els.interviewLoading.classList.remove("hidden");
    els.interviewLoadingText.textContent = `Generating question ${state.interview.currentIndex + 1} of ${state.interview.totalQuestions}...`;
    els.answerFeedbackArea.classList.add("hidden");
    els.answerFormArea.classList.remove("hidden");
    els.interviewAnswerInput.value = "";

    const askedSoFar = state.interview.history.map((h, i) => `${i + 1}. ${h.question}`).join("\n");

    try {
      const qData = await callGroq({
        expectJson: true,
        temperature: 0.5,
        systemPrompt:
          "You are a sharp, supportive hiring manager conducting a mock interview grounded in the candidate's resume. Ask ONE specific, realistic interview question referencing their actual projects, skills, or career progression. Do not repeat previously asked questions. Return ONLY valid JSON: { \"question\": \"...\", \"category\": \"e.g. Technical / Behavioral / Project Deep-Dive\", \"context\": \"Brief 1-sentence note on what the interviewer is looking for\" }.",
        userPrompt: `STYLE: ${state.interview.focus}\nTARGET ROLE: ${state.interview.role || "Inferred from resume"}\nQUESTION NUMBER: ${state.interview.currentIndex + 1} of ${state.interview.totalQuestions}\nPREVIOUSLY ASKED:\n${askedSoFar || "None"}\n\nRESUME:\n${getTrimmedResume()}`
      });

      state.interview.currentQuestion = {
        question: qData.question || "Walk me through a key project on your resume and your specific impact.",
        category: qData.category || "Resume Deep-Dive",
        context: qData.context || "Focus on your personal ownership, decisions, and measurable results."
      };

      const num = state.interview.currentIndex + 1;
      const total = state.interview.totalQuestions;
      els.interviewProgressLabel.textContent = `Question ${num} of ${total}`;
      els.interviewCategoryBadge.textContent = state.interview.currentQuestion.category;
      els.interviewProgressFill.style.width = `${Math.round((num / total) * 100)}%`;
      els.interviewQuestionText.textContent = state.interview.currentQuestion.question;
      els.interviewQuestionContext.textContent = state.interview.currentQuestion.context;

      els.interviewActive.classList.remove("hidden");
      els.interviewAnswerInput.focus();
    } catch (err) {
      showError(els.interviewError, err.message);
      if (state.interview.history.length === 0) {
        els.interviewSetup.classList.remove("hidden");
      }
    } finally {
      els.interviewLoading.classList.add("hidden");
    }
  }

  async function submitInterviewAnswer() {
    hideError(els.interviewError);
    const answer = els.interviewAnswerInput.value.trim();
    if (!answer) {
      showError(els.interviewError, "Please write your answer before submitting for scoring.");
      return;
    }

    els.submitAnswerBtn.disabled = true;
    els.interviewLoading.classList.remove("hidden");
    els.interviewLoadingText.textContent = "Evaluating your answer and preparing feedback...";

    try {
      const evalData = await callGroq({
        expectJson: true,
        temperature: 0.25,
        systemPrompt:
          "You are an expert interview coach. Score the candidate's answer out of 10 based on clarity, specificity, STAR structure, and alignment with their resume. Return ONLY valid JSON: { \"score\": integer 1-10, \"verdict\": \"Strong\" | \"Solid\" | \"Needs Work\", \"strengths\": [\"...\"], \"improvements\": [\"...\"], \"sample_answer\": \"A concise high-scoring sample response grounded in their actual resume\" }.",
        userPrompt: `QUESTION: ${state.interview.currentQuestion.question}\nCANDIDATE ANSWER: ${answer}\n\nRESUME:\n${getTrimmedResume()}`
      });

      const score = Math.max(1, Math.min(10, Math.round(Number(evalData.score) || 5)));
      const record = {
        question: state.interview.currentQuestion.question,
        category: state.interview.currentQuestion.category,
        answer,
        score,
        verdict: evalData.verdict || (score >= 8 ? "Strong" : score >= 6 ? "Solid" : "Needs Work"),
        strengths: Array.isArray(evalData.strengths) ? evalData.strengths : [],
        improvements: Array.isArray(evalData.improvements) ? evalData.improvements : [],
        sampleAnswer: evalData.sample_answer || ""
      };

      state.interview.history.push(record);
      renderAnswerFeedback(record);
    } catch (err) {
      showError(els.interviewError, err.message);
    } finally {
      els.submitAnswerBtn.disabled = false;
      els.interviewLoading.classList.add("hidden");
    }
  }

  function renderAnswerFeedback(record) {
    els.answerFormArea.classList.add("hidden");
    els.answerScoreNum.textContent = String(record.score);

    els.answerScoreVerdict.className = "tier-badge";
    if (record.score >= 8) {
      els.answerScoreVerdict.classList.add("tier-strong");
    } else if (record.score >= 6) {
      els.answerScoreVerdict.classList.add("tier-moderate");
    } else {
      els.answerScoreVerdict.classList.add("tier-weak");
    }
    els.answerScoreVerdict.textContent = record.verdict;

    els.answerStrengthsList.innerHTML = "";
    record.strengths.forEach((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      els.answerStrengthsList.appendChild(li);
    });

    els.answerImprovementsList.innerHTML = "";
    record.improvements.forEach((imp) => {
      const li = document.createElement("li");
      li.textContent = imp;
      els.answerImprovementsList.appendChild(li);
    });

    els.answerSampleText.textContent = record.sampleAnswer;

    const isLast = state.interview.currentIndex + 1 >= state.interview.totalQuestions;
    els.nextQuestionBtn.textContent = isLast ? "View Final Scorecard →" : "Next Question →";
    els.answerFeedbackArea.classList.remove("hidden");
  }

  function advanceInterview() {
    state.interview.currentIndex += 1;
    if (state.interview.currentIndex >= state.interview.totalQuestions) {
      renderFinalInterviewSummary();
    } else {
      fetchNextInterviewQuestion();
    }
  }

  function renderFinalInterviewSummary() {
    els.interviewActive.classList.add("hidden");
    const history = state.interview.history;
    const avg = history.reduce((sum, item) => sum + item.score, 0) / Math.max(1, history.length);

    els.finalAvgScore.textContent = avg.toFixed(1);
    els.finalSummaryText.textContent =
      avg >= 8
        ? `Great job across ${history.length} questions! Your responses were specific, well-structured, and aligned closely with your resume.`
        : avg >= 6
          ? `Solid performance across ${history.length} questions. Adding sharper metrics and STAR structure will push your answers into top-tier territory.`
          : `Good practice session across ${history.length} questions. Review the tailored sample answers below to tighten your storytelling.`;

    els.finalBreakdownList.innerHTML = "";
    history.forEach((item, idx) => {
      const card = document.createElement("div");
      card.className = "rewrite-card";
      const header = document.createElement("div");
      header.className = "section-heading-row";

      const title = document.createElement("strong");
      title.textContent = `Q${idx + 1}: ${item.question}`;

      const badge = document.createElement("span");
      badge.className = `tier-badge ${item.score >= 8 ? "tier-strong" : item.score >= 6 ? "tier-moderate" : "tier-weak"}`;
      badge.textContent = `${item.score}/10 • ${item.verdict}`;

      header.append(title, badge);

      const note = document.createElement("p");
      note.className = "rewrite-why";
      note.textContent = item.improvements[0]
        ? `Key tip: ${item.improvements[0]}`
        : "Strong, clear response.";

      card.append(header, note);
      els.finalBreakdownList.appendChild(card);
    });

    els.interviewSummary.classList.remove("hidden");
  }

  // ---- Modal ----
  function openApiModal() {
    els.apiKeyInput.value = state.apiKey;
    els.apiKeyModal.classList.remove("hidden");
    els.apiKeyInput.focus();
  }

  function closeApiModal() {
    els.apiKeyModal.classList.add("hidden");
  }

  // ---- Event Listeners ----
  els.apiKeyBtn.addEventListener("click", openApiModal);
  els.closeModalBtn.addEventListener("click", closeApiModal);
  els.apiKeyModal.addEventListener("click", (e) => {
    if (e.target === els.apiKeyModal) closeApiModal();
  });
  els.saveApiKeyBtn.addEventListener("click", () => {
    state.apiKey = els.apiKeyInput.value.trim();
    updateApiKeyIndicator();
    closeApiModal();
    showToast(state.apiKey ? "API key updated in memory" : "API key cleared");
  });

  els.dropzone.addEventListener("click", () => els.resumeFileInput.click());
  els.dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      els.resumeFileInput.click();
    }
  });
  els.replaceFileBtn.addEventListener("click", () => els.resumeFileInput.click());
  els.resumeFileInput.addEventListener("change", (e) => {
    handleFileSelection(e.target.files[0]);
  });

  ["dragenter", "dragover"].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.add("drag-over");
    });
  });
  ["dragleave", "drop"].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("drag-over");
    });
  });
  els.dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelection(file);
  });

  els.togglePreviewBtn.addEventListener("click", () => {
    els.resumePreviewBox.classList.toggle("hidden");
  });
  els.closePreviewBtn.addEventListener("click", () => {
    els.resumePreviewBox.classList.add("hidden");
  });
  els.clearSessionBtn.addEventListener("click", () => clearResumeState(true));

  els.togglePasteBtn.addEventListener("click", () => {
    hideError(els.uploadError);
    els.pasteResumeBox.classList.toggle("hidden");
    if (!els.pasteResumeBox.classList.contains("hidden")) {
      els.pastedResumeInput.focus();
    }
  });

  els.cancelPasteBtn.addEventListener("click", () => {
    els.pasteResumeBox.classList.add("hidden");
  });

  els.loadPastedResumeBtn.addEventListener("click", () => {
    hideError(els.uploadError);
    const pasted = els.pastedResumeInput.value.trim();
    if (pasted.length < 25) {
      showError(els.uploadError, "Please paste at least a few lines of your resume text.");
      return;
    }
    loadResumeTextIntoMemory(pasted, "Pasted Resume", "Pasted text");
  });

  els.tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  els.runAtsBtn.addEventListener("click", runAtsScreener);
  els.rewriteBulletsBtn.addEventListener("click", runRewriteBullets);
  els.generateCoverBtn.addEventListener("click", runGenerateCoverLetter);

  els.copyCoverBtn.addEventListener("click", () => {
    copyToClipboard(els.coverLetterBody.textContent, "Cover letter copied!");
  });
  els.downloadCoverBtn.addEventListener("click", () => {
    const blob = new Blob([els.coverLetterBody.textContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cover-letter.txt";
    a.click();
    URL.revokeObjectURL(url);
  });

  els.startInterviewBtn.addEventListener("click", startMockInterview);
  els.submitAnswerBtn.addEventListener("click", submitInterviewAnswer);
  els.nextQuestionBtn.addEventListener("click", advanceInterview);
  els.restartInterviewBtn.addEventListener("click", resetInterviewUI);
  els.newInterviewBtn.addEventListener("click", resetInterviewUI);

  // Init
  updateApiKeyIndicator();
  updateToolAvailability();
})();
