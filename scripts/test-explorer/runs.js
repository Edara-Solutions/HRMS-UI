const $ = (id) => document.getElementById(id);
export function runPanel({ el, getVersion, lookup, openTest }) {
  const chosen = new Set();
  let history = [];
  let busy = false;
  let timer;
  function update() {
    $("batch").textContent = "Run selected (" + chosen.size + ")";
    $("batch").disabled = busy || !chosen.size;
    $("clear").disabled = !chosen.size;
    for (const box of document.querySelectorAll(".case-row input")) {
      box.checked = chosen.has(box.value);
      box.disabled = !box.checked && chosen.size >= 20;
    }
    for (const button of document.querySelectorAll("[data-run]")) button.disabled = busy;
    for (const tag of document.querySelectorAll("[data-last]")) {
      const item = history.find((r) => r.id === tag.dataset.last);
      tag.textContent = item
        ? "Last run · " + item.status + (item.version !== getVersion() ? " · earlier catalog" : "")
        : "No local runs";
      tag.dataset.state = item?.status ?? "";
    }
  }
  function show() {
    if (!$("runs").open) $("runs").showModal();
  }
  function display() {
    const list = $("historyList");
    list.replaceChildren();
    for (const item of history) {
      const row = el("div", undefined, "rule");
      const state = el("strong", item.status, "run-state");
      state.dataset.state = item.status;
      const title = el("button", item.title, "result-link");
      title.disabled = !lookup(item.id);
      title.onclick = () => {
        $("runs").close();
        openTest(lookup(item.id));
      };
      const timestamp = new Date(item.started ?? item.created).toLocaleString();
      row.append(
        state,
        el(
          "small",
          " · " +
            timestamp +
            (item.duration === undefined ? "" : " · " + (item.duration / 1000).toFixed(1) + " s") +
            (item.version !== getVersion() ? " · earlier catalog" : ""),
        ),
        title,
        el("small", item.file),
      );
      if (item.message) row.append(el("pre", item.message));
      if (!busy && lookup(item.id)) {
        const retry = el("button", "Run again", "topic");
        retry.onclick = () => start([item.id]);
        row.append(retry);
      }
      list.append(row);
    }
  }
  async function refresh() {
    clearTimeout(timer);
    try {
      const response = await fetch("/runs");
      if (!response.ok) throw new Error();
      history = await response.json();
      const remaining = history.filter((t) => ["running", "queued"].includes(t.status)).length;
      busy = remaining > 0;
      $("history").textContent = busy ? "Runs · " + remaining : "Runs";
      $("runhint").textContent = busy
        ? remaining + " remaining · Running one at a time"
        : history.length
          ? "Latest 100 local results · Select a title to inspect its test."
          : "No runs yet. Choose a test or check up to 20 cases across modules.";
      for (const id of chosen) if (!lookup(id)) chosen.delete(id);
      display();
      update();
    } catch {
      $("runhint").textContent = "Cannot reach the local runner. Reopen Runs to retry.";
    }
    if (busy) timer = setTimeout(refresh, 1500);
  }
  async function start(ids) {
    if (busy) return;
    busy = true;
    update();
    show();
    $("runhint").textContent = "Checking your selection…";
    try {
      const response = await fetch("/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Explorer": "run" },
        body: JSON.stringify({ ids, version: getVersion() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Run unavailable");
      await refresh();
    } catch (error) {
      busy = false;
      update();
      $("runhint").textContent = error.message;
    }
  }
  $("dismiss").onclick = () => $("runs").close();
  $("history").onclick = () => {
    show();
    refresh();
  };
  $("batch").onclick = () => start([...chosen]);
  $("clear").onclick = () => {
    chosen.clear();
    update();
  };
  return {
    refresh,
    row(t, button) {
      const row = el("div", undefined, "case-row");
      const box = el("input");
      box.type = "checkbox";
      box.value = t.id;
      box.checked = chosen.has(t.id);
      box.disabled = !box.checked && chosen.size >= 20;
      box.setAttribute("aria-label", "Select " + t.title);
      box.onchange = () => {
        if (box.checked) chosen.add(t.id);
        else chosen.delete(t.id);
        update();
      };
      row.append(box, button);
      return row;
    },
    actions(t) {
      const bar = el("div", undefined, "runbar");
      const button = el("button", "Run test");
      button.dataset.run = t.id;
      button.onclick = () => start([t.id]);
      const last = el("span", "", "run-state");
      last.dataset.last = t.id;
      bar.append(button, last);
      queueMicrotask(update);
      return bar;
    },
  };
}
