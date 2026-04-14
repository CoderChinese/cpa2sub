(function () {
  var state = {
    fileEntries: [],
    conversion: null
  };

  var storage = {
    get: function (keys) {
      return new Promise(function (resolve) {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(keys, function (result) {
            resolve(result || {});
          });
          return;
        }

        var fallback = {};
        keys.forEach(function (key) {
          fallback[key] = localStorage.getItem(key) || "";
        });
        resolve(fallback);
      });
    },
    set: function (values) {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set(values);
        return;
      }

      Object.keys(values).forEach(function (key) {
        localStorage.setItem(key, values[key]);
      });
    }
  };

  var dom = {
    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("file-input"),
    directoryInput: document.getElementById("directory-input"),
    pickFiles: document.getElementById("pick-files"),
    pickDirectory: document.getElementById("pick-directory"),
    typeFilter: document.getElementById("type-filter"),
    filenamePrefix: document.getElementById("filename-prefix"),
    clearAll: document.getElementById("clear-all"),
    downloadOutput: document.getElementById("download-output"),
    copyOutput: document.getElementById("copy-output"),
    summaryText: document.getElementById("summary-text"),
    validTableBody: document.getElementById("valid-table-body"),
    issueList: document.getElementById("issue-list"),
    outputPreview: document.getElementById("output-preview"),
    heroValidCount: document.getElementById("hero-valid-count"),
    heroInvalidCount: document.getElementById("hero-invalid-count"),
    heroTypeCount: document.getElementById("hero-type-count")
  };

  function setDragState(isActive) {
    dom.dropzone.classList.toggle("drag-active", isActive);
  }

  function formatTimestamp(date) {
    var year = String(date.getUTCFullYear());
    var month = String(date.getUTCMonth() + 1).padStart(2, "0");
    var day = String(date.getUTCDate()).padStart(2, "0");
    var hours = String(date.getUTCHours()).padStart(2, "0");
    var minutes = String(date.getUTCMinutes()).padStart(2, "0");
    var seconds = String(date.getUTCSeconds()).padStart(2, "0");
    return year + month + day + hours + minutes + seconds;
  }

  function getOutputFileName() {
    var prefix = String(dom.filenamePrefix.value || "").trim() || "sub2api-account";
    return prefix + "-" + formatTimestamp(new Date()) + ".json";
  }

  function uniqueEntries(entries) {
    var map = new Map();
    entries.forEach(function (entry) {
      map.set(entry.name, entry);
    });
    return Array.from(map.values());
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(reader.result);
      };
      reader.onerror = function () {
        reject(new Error("文件读取失败"));
      };
      reader.readAsText(file, "utf-8");
    });
  }

  async function buildEntries(fileList) {
    var files = Array.from(fileList || []).filter(function (file) {
      return file && file.name && file.name.toLowerCase().endsWith(".json");
    });

    var results = await Promise.all(
      files.map(async function (file) {
        try {
          var rawText = await readFileAsText(file);
          return {
            name: file.webkitRelativePath || file.name,
            data: JSON.parse(rawText)
          };
        } catch (error) {
          return {
            name: file.webkitRelativePath || file.name,
            error: error instanceof Error ? error.message : "JSON 解析失败"
          };
        }
      })
    );

    return results;
  }

  function renderValidFiles(validFiles) {
    if (!validFiles.length) {
      dom.validTableBody.innerHTML =
        '<tr class="empty-row"><td colspan="4">暂无有效账号</td></tr>';
      return;
    }

    dom.validTableBody.innerHTML = validFiles
      .map(function (item) {
        return (
          "<tr>" +
          "<td>" + escapeHtml(item.fileName) + "</td>" +
          "<td>" + escapeHtml(item.sourceType) + "</td>" +
          "<td>" + escapeHtml(item.email || "-") + "</td>" +
          "<td><code>" + escapeHtml(item.accountName) + "</code></td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function renderIssues(conversion, parseErrors) {
    var mergedIssues = parseErrors.concat(conversion ? conversion.issues : []);

    if (!mergedIssues.length) {
      dom.issueList.innerHTML = '<li class="empty-issue">暂无问题</li>';
      return;
    }

    dom.issueList.innerHTML = mergedIssues
      .map(function (issue) {
        return "<li>" + escapeHtml(issue) + "</li>";
      })
      .join("");
  }

  function renderSummary(conversion, parseErrors) {
    if (!conversion) {
      dom.summaryText.textContent = "尚未导入文件。";
      dom.heroValidCount.textContent = "0";
      dom.heroInvalidCount.textContent = "0";
      dom.heroTypeCount.textContent = "-";
      return;
    }

    var totalIssues = conversion.issues.length + parseErrors.length;
    dom.summaryText.textContent =
      "共读取 " +
      conversion.stats.total +
      " 个文件，成功转换 " +
      conversion.stats.valid +
      " 个账号，跳过 " +
      totalIssues +
      " 个文件。";
    dom.heroValidCount.textContent = String(conversion.stats.valid);
    dom.heroInvalidCount.textContent = String(totalIssues);
    dom.heroTypeCount.textContent = conversion.stats.typeFilter || "全部";
  }

  function renderOutput(output) {
    dom.outputPreview.textContent = JSON.stringify(output, null, 2);
    var hasAccounts = output.accounts && output.accounts.length > 0;
    dom.downloadOutput.disabled = !hasAccounts;
    dom.copyOutput.disabled = !hasAccounts;
  }

  function getParseErrors(entries) {
    return entries
      .filter(function (entry) {
        return Boolean(entry.error);
      })
      .map(function (entry) {
        return entry.name + ": " + entry.error;
      });
  }

  function getValidEntries(entries) {
    return entries.filter(function (entry) {
      return !entry.error;
    });
  }

  function refreshConversion() {
    var parseErrors = getParseErrors(state.fileEntries);
    var validEntries = getValidEntries(state.fileEntries);
    state.conversion = window.CPAConverter.convertBatch(validEntries, {
      typeFilter: dom.typeFilter.value
    });

    renderSummary(state.conversion, parseErrors);
    renderValidFiles(state.conversion.validFiles);
    renderIssues(state.conversion, parseErrors);
    renderOutput(state.conversion.output);
  }

  async function ingestFiles(fileList) {
    var newEntries = await buildEntries(fileList);
    state.fileEntries = uniqueEntries(state.fileEntries.concat(newEntries));
    refreshConversion();
  }

  async function handleDrop(event) {
    event.preventDefault();
    setDragState(false);
    await ingestFiles(event.dataTransfer.files);
  }

  async function handleFilePick(event) {
    await ingestFiles(event.target.files);
  }

  async function copyOutput() {
    if (!state.conversion || !state.conversion.output.accounts.length) {
      return;
    }

    await navigator.clipboard.writeText(JSON.stringify(state.conversion.output, null, 2));
  }

  function downloadOutput() {
    if (!state.conversion || !state.conversion.output.accounts.length) {
      return;
    }

    var blob = new Blob([JSON.stringify(state.conversion.output, null, 2)], {
      type: "application/json;charset=utf-8"
    });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = getOutputFileName();
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function resetState() {
    state.fileEntries = [];
    state.conversion = null;
    dom.fileInput.value = "";
    dom.directoryInput.value = "";
    renderSummary(null, []);
    renderValidFiles([]);
    renderIssues(null, []);
    renderOutput({
      exported_at: "",
      proxies: [],
      accounts: []
    });
  }

  function persistPreferences() {
    storage.set({
      typeFilter: dom.typeFilter.value,
      filenamePrefix: dom.filenamePrefix.value
    });
  }

  async function loadPreferences() {
    var values = await storage.get(["typeFilter", "filenamePrefix"]);
    dom.typeFilter.value = values.typeFilter || "";
    dom.filenamePrefix.value = values.filenamePrefix || "sub2api-account";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function registerEvents() {
    dom.pickFiles.addEventListener("click", function () {
      dom.fileInput.click();
    });

    dom.pickDirectory.addEventListener("click", function () {
      dom.directoryInput.click();
    });

    dom.fileInput.addEventListener("change", handleFilePick);
    dom.directoryInput.addEventListener("change", handleFilePick);
    dom.typeFilter.addEventListener("input", function () {
      persistPreferences();
      refreshConversion();
    });
    dom.filenamePrefix.addEventListener("input", persistPreferences);
    dom.clearAll.addEventListener("click", resetState);
    dom.downloadOutput.addEventListener("click", downloadOutput);
    dom.copyOutput.addEventListener("click", copyOutput);

    ["dragenter", "dragover"].forEach(function (eventName) {
      dom.dropzone.addEventListener(eventName, function (event) {
        event.preventDefault();
        setDragState(true);
      });
    });

    ["dragleave", "dragend"].forEach(function (eventName) {
      dom.dropzone.addEventListener(eventName, function () {
        setDragState(false);
      });
    });

    dom.dropzone.addEventListener("drop", handleDrop);
  }

  async function init() {
    await loadPreferences();
    registerEvents();
    resetState();
    refreshConversion();
  }

  init();
})();
