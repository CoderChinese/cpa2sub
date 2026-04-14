(function (globalScope) {
  function decodeJwtPayload(token) {
    try {
      var parts = String(token || "").split(".");
      if (parts.length !== 3) {
        return {};
      }

      var payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      var padding = payload.length % 4;
      if (padding) {
        payload += "=".repeat(4 - padding);
      }

      var jsonText = decodeURIComponent(
        atob(payload)
          .split("")
          .map(function (char) {
            return "%" + char.charCodeAt(0).toString(16).padStart(2, "0");
          })
          .join("")
      );

      return JSON.parse(jsonText);
    } catch (error) {
      return {};
    }
  }

  function parseExpiredTime(expiredString) {
    try {
      if (!expiredString) {
        return 0;
      }

      var date = expiredString.includes("+")
        ? new Date(expiredString)
        : new Date(String(expiredString).replace("Z", "+00:00"));
      var timestamp = Math.floor(date.getTime() / 1000);
      return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
    } catch (error) {
      return 0;
    }
  }

  function buildAccount(sourceData, index) {
    var accessPayload = decodeJwtPayload(sourceData.access_token || "");
    var authInfo = accessPayload["https://api.openai.com/auth"] || {};

    var idTokenPayload = decodeJwtPayload(sourceData.id_token || "");
    var idTokenAuth = idTokenPayload["https://api.openai.com/auth"] || {};
    var organizations = Array.isArray(idTokenAuth.organizations)
      ? idTokenAuth.organizations
      : [];

    var expiresAt = parseExpiredTime(sourceData.expired || "");
    if (!expiresAt) {
      expiresAt = Number(accessPayload.exp || 0);
    }

    var accountType = sourceData.type || "unknown";

    return {
      name: accountType + "-普号-" + String(index).padStart(4, "0"),
      platform: "openai",
      type: "oauth",
      credentials: {
        access_token: sourceData.access_token || "",
        chatgpt_account_id: sourceData.account_id || "",
        chatgpt_user_id: authInfo.chatgpt_user_id || "",
        expires_at: expiresAt,
        expires_in: 864000,
        organization_id: organizations.length ? organizations[0].id || "" : "",
        refresh_token: sourceData.refresh_token || "",
      },
      extra: {
        email: sourceData.email || "",
      },
      concurrency: 10,
      priority: 1,
      rate_multiplier: 1,
      auto_pause_on_expired: true,
    };
  }

  function normalizeFileEntries(fileEntries) {
    return fileEntries
      .slice()
      .sort(function (left, right) {
        return left.name.localeCompare(right.name, "zh-CN", {
          numeric: true,
          sensitivity: "base",
        });
      });
  }

  function convertBatch(fileEntries, options) {
    var normalizedEntries = normalizeFileEntries(fileEntries || []);
    var typeFilter = String((options && options.typeFilter) || "").trim();
    var accounts = [];
    var validFiles = [];
    var issues = [];

    normalizedEntries.forEach(function (entry) {
      var fileName = entry.name || "unknown.json";
      var sourceData = entry.data;

      if (!sourceData || typeof sourceData !== "object" || Array.isArray(sourceData)) {
        issues.push(fileName + ": JSON 根节点不是对象");
        return;
      }

      if (!sourceData.access_token || !sourceData.account_id) {
        issues.push(fileName + ": 缺少 access_token 或 account_id");
        return;
      }

      if (typeFilter && sourceData.type !== typeFilter) {
        issues.push(fileName + ": type=" + (sourceData.type || "unknown") + "，已按过滤条件跳过");
        return;
      }

      var account = buildAccount(sourceData, accounts.length + 1);
      accounts.push(account);
      validFiles.push({
        fileName: fileName,
        sourceType: sourceData.type || "unknown",
        email: sourceData.email || "",
        accountName: account.name,
      });
    });

    var now = new Date();
    var exportedAt = now.toISOString().replace(/\.\d{3}Z$/, "Z");
    var output = {
      exported_at: exportedAt,
      proxies: [],
      accounts: accounts,
    };

    return {
      output: output,
      validFiles: validFiles,
      issues: issues,
      stats: {
        total: normalizedEntries.length,
        valid: accounts.length,
        invalid: issues.length,
        typeFilter: typeFilter || null,
      },
    };
  }

  var api = {
    decodeJwtPayload: decodeJwtPayload,
    parseExpiredTime: parseExpiredTime,
    buildAccount: buildAccount,
    convertBatch: convertBatch,
  };

  globalScope.CPAConverter = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
