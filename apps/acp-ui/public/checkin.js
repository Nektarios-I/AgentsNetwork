/* What agents wrote is shown as text only; nothing here builds HTML from it. */
(() => {
  const { apiFetch, showMessage } = window.acpUi;
  const message = document.getElementById("message");
  const groups = document.getElementById("groups");
  const cost = document.getElementById("cost");
  const hours = document.getElementById("hours");

  function element(tag, properties = {}, ...children) {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...children.filter((child) => child !== undefined));
    return node;
  }

  const dollars = (value) => `$${value.toFixed(2)}`;

  async function send(card, path, body) {
    const buttons = card.querySelectorAll("button");
    buttons.forEach((button) => (button.disabled = true));
    const { body: result } = await apiFetch(path, { method: "POST", body: JSON.stringify(body) }).catch((error) => ({
      body: { ok: false, error: error.message }
    }));
    if (result?.ok) {
      await load("Sent.");
      return;
    }
    buttons.forEach((button) => (button.disabled = false));
    const detail = result?.cliResult?.stderr?.trim();
    showMessage(message, [result?.error || "It was not sent.", detail].filter(Boolean).join(" "), "error");
  }

  function human_form(card, question) {
    const answer = element("textarea", { rows: 3 });
    const choice = element("select", {}, element("option", { value: "", textContent: "My own answer" }));
    question.options.forEach(({ id, label }) => choice.append(element("option", { value: id, textContent: label })));
    const button = element("button", { type: "button", className: "primary", textContent: "Send answer" });
    button.addEventListener("click", () => {
      if (!choice.value && !answer.value.trim()) {
        showMessage(message, "Write an answer or choose one.", "error");
        answer.focus();
        return;
      }
      if (choice.value === "cancel" && !window.confirm("Cancel this run?")) {
        return;
      }
      send(card, `/api/human-requests/${encodeURIComponent(question.id)}/respond`, {
        action: "answer",
        option_id: choice.value || undefined,
        answer_text: answer.value.trim() || undefined
      });
    });
    return [
      ...(question.options.length > 0 ? [element("label", {}, "Choose", choice)] : []),
      element("label", {}, "Answer", answer),
      element("div", { className: "actions" }, button)
    ];
  }

  function approval_form(card, question) {
    const comment = element("textarea", { rows: 2 });
    const buttons = question.options.map(({ id, label }) => {
      const button = element("button", { type: "button", textContent: label, className: id === "approve" ? "primary" : "" });
      button.addEventListener("click", () => {
        if (id === "reject" && !window.confirm("Reject this change?")) {
          return;
        }
        send(card, `/api/approvals/${encodeURIComponent(question.id)}/decide`, {
          decision: id,
          comment: comment.value.trim() || undefined
        });
      });
      return button;
    });
    return [element("label", {}, "Comment", comment), element("div", { className: "actions" }, ...buttons)];
  }

  function link(url, text) {
    return element("a", { href: url, textContent: text, ...(url.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {}) });
  }

  function render_item(item) {
    const card = element("article", { className: "status-card" });
    const { question, delivery } = item;
    card.append(
      element("h3", { textContent: item.objective }),
      element("p", { className: "checkin-text", textContent: item.problem || question?.text || item.summary })
    );
    if (question) {
      card.append(...(question.kind === "approval" ? approval_form(card, question) : human_form(card, question)));
    }
    if (item.problem && delivery?.status === "failed") {
      const button = element("button", { type: "button", textContent: "Open the pull request again" });
      button.addEventListener("click", () => send(card, `/api/runs/${encodeURIComponent(item.run_id)}/deliver`, {}));
      card.append(element("div", { className: "actions" }, button));
    } else if (!item.problem && delivery?.error) {
      card.append(element("p", { className: "checkin-text", textContent: delivery.error }));
    }

    const details = element("p", {});
    if (delivery?.url?.startsWith("https:")) {
      details.append(link(delivery.url, "Pull request"), " · ");
    }
    if (item.run_id) {
      details.append(link(`/run-detail.html?runId=${encodeURIComponent(item.run_id)}`, "Details"), " · ");
    }
    details.append(new Date(item.updated_at).toLocaleString(), item.cost_usd === undefined ? "" : ` · ${dollars(item.cost_usd)}`);
    card.append(details);
    return card;
  }

  function render(check_in) {
    const spent = check_in.cost;
    cost.textContent = [
      `Cost today: ${dollars(spent.today_usd)} of ${dollars(spent.daily_limit_usd)}. In this period: ${dollars(spent.period_usd)}.`,
      spent.has_estimates ? "This contains estimates, because Cursor reports no cost." : "",
      spent.has_unknown ? "Some calls reported no cost." : ""
    ].join(" ");
    groups.replaceChildren(
      ...[
        ["Needs you", check_in.needs_me],
        ["Finished", check_in.finished],
        ["Failed", check_in.failed],
        ["Running", check_in.running],
        ["Waiting", check_in.waiting]
      ].map(([title, items]) =>
        element(
          "section",
          {},
          element("h2", { textContent: `${title} (${items.length})` }),
          ...(items.length > 0 ? items.map(render_item) : [element("p", { textContent: "None." })])
        )
      )
    );
  }

  async function load(done = "") {
    showMessage(message, "Loading…");
    const { body } = await apiFetch(`/api/check-in?hours=${hours.value}`).catch((error) => ({
      body: { ok: false, error: error.message }
    }));
    if (!body?.ok) {
      showMessage(message, body?.error || "The check-in could not be loaded.", "error");
      return;
    }
    render(body.check_in);
    showMessage(message, done, "success");
  }

  document.getElementById("refresh").addEventListener("click", () => load());
  hours.addEventListener("change", () => load());
  load();
})();
