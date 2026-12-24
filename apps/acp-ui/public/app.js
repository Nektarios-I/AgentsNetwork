/* Shared helpers for ACP Control Panel */

(() => {
  function qs(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  /** Text of agents, tasks and errors must never become HTML. */
  function esc(value) {
    const signs = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value ?? "").replace(/[&<>"']/g, (sign) => signs[sign]);
  }

  async function apiFetch(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    const headers = { ...(options.headers || {}) };
    let requestBody = options.body;

    // Fastify returns 400 FST_ERR_CTP_EMPTY_JSON_BODY when Content-Type is
    // application/json but the body is empty. POSTs from Stack buttons often
    // have no payload, so send {} and only set JSON content-type when a body exists.
    if (
      requestBody === undefined &&
      (method === "POST" || method === "PUT" || method === "PATCH")
    ) {
      requestBody = "{}";
    }

    if (requestBody !== undefined && requestBody !== null) {
      if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
      }
    }

    const response = await fetch(path, {
      ...options,
      headers,
      body: requestBody
    });

    let body;
    const text = await response.text();
    try {
      body = text.length > 0 ? JSON.parse(text) : null;
    } catch {
      body = { ok: false, error: text };
    }

    return { response, body };
  }

  function showMessage(el, text, type = "info") {
    if (!el) return;
    el.className = `message message-${type}`;
    el.textContent = text;
    el.hidden = !text;
  }

  function showCommandOutput(container, data) {
    if (!container) return;
    if (!data || (!data.command && !data.cliResult)) {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    const pre = container.querySelector("pre") || document.createElement("pre");
    if (!container.querySelector("pre")) {
      container.appendChild(pre);
    }

    const parts = [];
    if (data.command) parts.push(`Command: ${data.command}`);
    if (data.cliResult) {
      if (data.cliResult.stdout) parts.push(`stdout:\n${data.cliResult.stdout}`);
      if (data.cliResult.stderr) parts.push(`stderr:\n${data.cliResult.stderr}`);
      if (data.cliResult.exitCode !== undefined) parts.push(`exitCode: ${data.cliResult.exitCode}`);
    }
    pre.textContent = parts.join("\n\n");
  }

  function renderNav(active) {
    const links = [
      { href: "/checkin.html", label: "Check-in" },
      { href: "/stack.html", label: "Stack" },
      { href: "/task-new.html", label: "New Task" },
      { href: "/runs.html", label: "Runs" },
      { href: "/attention.html", label: "Attention" },
      { href: "/logs.html", label: "Logs" },
      { href: "/tools.html", label: "Tools" },
      { href: "/policies.html", label: "Policies" },
      { href: "/guide.html", label: "Guide" }
    ];

    const nav = document.querySelector(".nav");
    if (!nav) return;

    nav.innerHTML = links
      .map(
        (link) =>
          `<a href="${link.href}"${active === link.label ? ' class="active"' : ""}>${link.label}</a>`
      )
      .join('<span>|</span>');
  }

  function formatJson(value) {
    return JSON.stringify(value, null, 2);
  }

  async function copyText(text, button) {
    const original = button?.textContent;
    try {
      await navigator.clipboard.writeText(text);
      if (button) {
        button.textContent = "Copied!";
        setTimeout(() => {
          button.textContent = original;
        }, 1200);
      }
      return true;
    } catch {
      if (button) button.textContent = "Copy failed";
      return false;
    }
  }

  function renderEventTimeline(events) {
    if (!Array.isArray(events) || events.length === 0) {
      return "<p>No events recorded.</p>";
    }

    const sorted = [...events].sort(
      (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );

    let html =
      '<table class="timeline"><thead><tr><th>Time</th><th>Type</th><th>Source</th></tr></thead><tbody>';

    for (const event of sorted) {
      const payloadPreview =
        event.payload && Object.keys(event.payload).length > 0
          ? `<details><summary>payload</summary><pre>${esc(formatJson(event.payload))}</pre></details>`
          : "";
      html += `<tr>
      <td class="mono">${esc(event.occurredAt ?? "—")}</td>
      <td><strong>${esc(event.type ?? "—")}</strong></td>
      <td>${esc(event.source ?? "—")}${payloadPreview}</td>
    </tr>`;
    }

    return `${html}</tbody></table>`;
  }

  function startRunPolling(runId, onUpdate, onTerminal) {
    let timer = null;
    let consecutiveErrors = 0;

    async function poll() {
      const { body } = await apiFetch(`/api/runs/${encodeURIComponent(runId)}/status`);
      onUpdate(body, consecutiveErrors);

      if (body.ok) {
        consecutiveErrors = 0;
        if (body.terminal) {
          if (timer) clearInterval(timer);
          onTerminal(body);
          return;
        }
      } else {
        consecutiveErrors += 1;
        const redisHint =
          body.cliResult?.stderr?.includes("6379") ||
          body.cliResult?.stderr?.includes("max retries") ||
          body.error?.includes("Run status failed");
        if (redisHint && consecutiveErrors >= 3) {
          onUpdate(
            {
              ...body,
              error: "Redis or control-plane unavailable — check Stack screen and start Redis if needed."
            },
            consecutiveErrors
          );
        }
        if (body.error && body.error.includes("start the stack")) {
          if (timer) clearInterval(timer);
          onTerminal(body);
        }
      }
    }

    poll();
    timer = setInterval(poll, 2000);
    return () => {
      if (timer) clearInterval(timer);
    };
  }

  window.acpUi = {
    esc,
    qs,
    apiFetch,
    showMessage,
    showCommandOutput,
    renderNav,
    formatJson,
    copyText,
    renderEventTimeline,
    startRunPolling
  };

  document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.dataset.page;
    if (page) renderNav(page);
  });
})();
