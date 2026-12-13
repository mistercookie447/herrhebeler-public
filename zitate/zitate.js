"use strict";

const $ = id => document.getElementById(id);

const quoteList = $("quote-list");
const resultsLabel = $("results-label");

const searchInput = $("search-input");
const personFilter = $("person-filter");
const sortSelect = $("sort-select");

const randomButton = $("random-button");
const randomQuote = $("random-quote");
const randomAuthor = $("random-author");

const shuffleButton = $("shuffle-button");
const clearFiltersButton = $("clear-filters");

const loadMoreButton = $("load-more");

// "Surprise me": every quote is shown once before any repeats.
// Keyed by text (not object identity) because loadQuotes() rebuilds the objects.
const seenRandom = new Set();
const quoteKey = item => `${item.person}\n${item.quote}`;

let quotes = [];   // all quotes, as loaded
let categories = {};
let categoryByPerson = new Map();
let byName = [];   // sorted once by person, then quote
let byRank = [];   // shuffled order, only changes on reshuffle
let view = [];     // current filtered list; "Load more" reveals it in batches
let groupCounts = null;

let loaded = false;
const BATCH = 200;     // quotes shown initially and per "Load more" click
let shown = 0;         // how many quotes of `view` are in the DOM
let lastGroupPerson = null;
let lastRandom = null;
let searchTimer = null;

const collator = new Intl.Collator("de", { sensitivity: "base", numeric: true });
const numberFormat = new Intl.NumberFormat("de-DE");

/* ---------- Helpers ---------- */

// Lowercase and strip accents so "uber" finds "über".
function fold(text) {
    return text
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLocaleLowerCase("de");
}

const formatNumber = value => numberFormat.format(value);
const getSearchTerm = () => fold(searchInput.value.trim());

// Appends text to parent, wrapping every match of term in <mark>.
function appendHighlighted(parent, text, term) {
    const folded = term ? fold(text) : "";

    // If folding changed the length, match positions would be off: skip highlighting.
    if (!term || folded.length !== text.length) {
        parent.append(text);
        return;
    }

    let position = 0;
    let index;

    while ((index = folded.indexOf(term, position)) !== -1) {
        if (index > position) parent.append(text.slice(position, index));

        const mark = document.createElement("mark");
        mark.textContent = text.slice(index, index + term.length);
        parent.append(mark);

        position = index + term.length;
    }

    if (position < text.length) parent.append(text.slice(position));
}

function showStatus(message, retry) {
    const paragraph = document.createElement("p");
    paragraph.className = "status";
    paragraph.textContent = message;

    if (retry) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Try again";
        button.addEventListener("click", retry);
        paragraph.appendChild(button);
    }

    quoteList.replaceChildren(paragraph);
}

/* ---------- Data ---------- */

function prepareQuotes(data) {
    const canonicalNames = new Map();
    const result = [];

    for (let sourceIndex = 0; sourceIndex < data.length; sourceIndex++) {
        const raw = data[sourceIndex];
        if (!raw || typeof raw.quote !== "string" || typeof raw.person !== "string") continue;

        const quote = raw.quote.trim();
        const person = raw.person.trim();
        if (!quote || !person) continue;

        const note = typeof raw.note === "string" ? raw.note.trim() : "";

        // Names that differ only by case or spacing share one canonical spelling.
        const key = person.toLocaleLowerCase("de");
        if (!canonicalNames.has(key)) canonicalNames.set(key, person);
        const name = canonicalNames.get(key);

        result.push({
            quote,
            person: name,
            note,
            sourceIndex,
            searchText: fold(`${quote}\n${name}\n${note}`)
        });
    }

    return result;
}

function populatePeople() {
    categoryByPerson.clear();

    const categoryLabels = {
        Friends: "Freunde",
        Teachers: "Lehrer",
        Celebrities: "Celebrities",
        Other: "Andere"
    };

    for (const [category, people] of Object.entries(categories)) {
        for (const person of people) {
            categoryByPerson.set(person, category);
        }
    }

    const categoryOptions = Object.keys(categories).map(category =>
        new Option(categoryLabels[category] || category, `category:${category}`)
    );

    const people = [...new Set(quotes.map(item => item.person))]
        .sort(collator.compare);

    const personOptions = people.map(person =>
        new Option(person, `person:${person}`)
    );

    personFilter.replaceChildren(
        new Option("Everyone", ""),
        ...categoryOptions,
        new Option("──────────", "separator"),
        ...personOptions
    );

    personFilter.querySelector('option[value="separator"]').disabled = true;
}

// Fisher-Yates. The order stays stable until the next shuffle, so "Load more"
// never repeats or skips quotes.
function reshuffle() {
    byRank = quotes.slice();

    for (let i = byRank.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [byRank[i], byRank[j]] = [byRank[j], byRank[i]];
    }
}

/* ---------- Filtering (runs only when filters change, not on "Load more") ---------- */

function refreshView() {
    const search = getSearchTerm();
    const selectedFilter = personFilter.value;
    const selectedCategory = selectedFilter.startsWith("category:")
        ? selectedFilter.slice("category:".length)
        : null;
    const selectedPerson = selectedFilter.startsWith("person:")
        ? selectedFilter.slice("person:".length)
        : selectedFilter && !selectedCategory
            ? selectedFilter
            : null;
    const grouped = sortSelect.value === "group";
    const source = grouped ? byName : byRank;

    view = (search || selectedFilter)
        ? source.filter(item =>
            (!selectedPerson || item.person === selectedPerson) &&
            (!selectedCategory || categoryByPerson.get(item.person) === selectedCategory) &&
            (!search || item.searchText.includes(search)))
        : source;

    groupCounts = null;
    if (grouped) {
        groupCounts = new Map();
        for (const item of view) {
            groupCounts.set(item.person, (groupCounts.get(item.person) || 0) + 1);
        }
    }

    resultsLabel.textContent =
        `${formatNumber(view.length)} of ${formatNumber(quotes.length)} quotes`;

    clearFiltersButton.hidden = !(search || selectedFilter || grouped);
    shuffleButton.hidden = grouped;
}

/* ---------- Rendering ---------- */

function createQuoteCard(item, index, showPerson, term) {
    const card = document.createElement("article");
    card.className = "quote-card";

    const number = document.createElement("span");
    number.className = "quote-number";
    number.textContent = String(index + 1).padStart(3, "0");

    const body = document.createElement("div");

    const quote = document.createElement("p");
    quote.className = "quote-text";
    quote.append("“");
    appendHighlighted(quote, item.quote, term);
    quote.append("”");
    body.appendChild(quote);

    if (showPerson) {
        const person = document.createElement("p");
        person.className = "quote-person";
        person.append("~");
        appendHighlighted(person, item.person, term);
        body.appendChild(person);
    }

    if (item.note) {
        const note = document.createElement("p");
        note.className = "quote-note";

        const urlPattern = /https?:\/\/[^\s<>"']+/g;
        let lastIndex = 0;
        for (const match of item.note.matchAll(urlPattern)) {
            const start = match.index;
            const rawUrl = match[0];
            const url = rawUrl.replace(/[.,!?;:)\]]+$/, "");
            const trailing = rawUrl.slice(url.length);

            appendHighlighted(note, item.note.slice(lastIndex, start), term);

            if (url) {
                const link = document.createElement("a");
                link.href = url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                appendHighlighted(link, url, term);
                note.appendChild(link);
            }

            if (trailing) appendHighlighted(note, trailing, term);
            lastIndex = start + rawUrl.length;
        }

        appendHighlighted(note, item.note.slice(lastIndex), term);
        body.appendChild(note);
    }

    card.append(number, body);

    if (window.quoteEditorEnabled) {
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "quote-edit-button";
        editButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3zM14 7l3 3"/></svg>';
        editButton.setAttribute("aria-label", "Zitat bearbeiten");
        editButton.title = "Zitat bearbeiten";
        editButton.addEventListener("click", () => openEditDialog(item));
        card.appendChild(editButton);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "quote-delete-button";
        deleteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>';
        deleteButton.setAttribute("aria-label", "Zitat löschen");
        deleteButton.title = "Zitat löschen";
        card.classList.add("quote-card-with-delete");

        deleteButton.addEventListener("click", async () => {
            if (!confirm("Delete this quote permanently?")) return;
            deleteButton.disabled = true;

            try {
                const response = await fetch(
                    `https://api.herrhebeler.de/zitate/api/quotes?index=${encodeURIComponent(item.sourceIndex)}`,
                    { method: "DELETE", credentials: "include", cache: "no-store" }
                );

                if (!response.ok) {
                    const result = await response.json().catch(() => ({}));
                    throw new Error(result.error || `HTTP ${response.status}`);
                }

                removeQuoteLocally(item);
            } catch (error) {
                alert("Could not delete quote: " + error.message);
                deleteButton.disabled = false;
            }
        });

        card.appendChild(deleteButton);
    }

    return card;
}

function createGroupHeading(person, count, term) {
    const heading = document.createElement("h3");
    heading.className = "group-heading";

    const name = document.createElement("span");
    appendHighlighted(name, person, term);

    const total = document.createElement("span");
    total.className = "group-count";
    total.textContent = formatNumber(count);

    heading.append(name, total);
    return heading;
}

// Appends view[from..to) to the list. A group split across batches
// continues without a repeated heading.
function appendQuotes(from, to) {
    const term = getSearchTerm();
    const grouped = groupCounts !== null;
    const fragment = document.createDocumentFragment();

    for (let i = from; i < to; i++) {
        const item = view[i];

        if (grouped && item.person !== lastGroupPerson) {
            lastGroupPerson = item.person;
            fragment.appendChild(createGroupHeading(item.person, groupCounts.get(item.person), term));
        }

        fragment.appendChild(createQuoteCard(item, i, !grouped, term));
    }

    quoteList.appendChild(fragment);
}

function updateLoadMore() {
    const remaining = view.length - shown;
    loadMoreButton.hidden = remaining <= 0;
    loadMoreButton.textContent = `Load all (${formatNumber(remaining)})`;
}

// `keep` = how many quotes to render (defaults to one batch).
function renderPage(keep) {
    if (!loaded) return;

    if (view.length === 0) {
        showStatus("No quotes match. Try a different search or clear the filters.");
        loadMoreButton.hidden = true;
        return;
    }

    shown = Math.min(keep ?? BATCH, view.length);
    lastGroupPerson = null;
    quoteList.replaceChildren();
    appendQuotes(0, shown);
    updateLoadMore();
}

function loadMore() {
    const next = Math.min(shown + BATCH, view.length);
    appendQuotes(shown, next);
    shown = next;
    updateLoadMore();
}

function loadAll() {
    appendQuotes(shown, view.length);
    shown = view.length;
    updateLoadMore();
}

function showRandomQuote() {
    if (quotes.length === 0) return;

    const pool = view.length > 0 ? view : quotes;
    let fresh = pool.filter(item => !seenRandom.has(quoteKey(item)));

    // Everything in this pool was shown: start a new round,
    // but don't open it with the quote we just displayed.
    if (fresh.length === 0) {
        for (const item of pool) seenRandom.delete(quoteKey(item));
        fresh = pool.filter(item => !lastRandom || quoteKey(item) !== quoteKey(lastRandom));
        if (fresh.length === 0) fresh = pool; // pool of exactly one quote
    }

    const item = fresh[Math.floor(Math.random() * fresh.length)];
    seenRandom.add(quoteKey(item));
    lastRandom = item;

    randomQuote.textContent = `“${item.quote}”`;
    randomAuthor.textContent = `~${item.person}`;
}

/* ---------- Local delete (no refetch, no reshuffle, filters stay) ---------- */

function removeQuoteLocally(item) {
    const removed = item.sourceIndex;
    const drop = list => list.filter(q => q !== item);
    quotes = drop(quotes);
    byName = drop(byName);
    byRank = drop(byRank);

    // Server array shifted: everything behind the deleted one moved up by one.
    for (const q of quotes) if (q.sourceIndex > removed) q.sourceIndex--;

    // Last quote of that person gone: remove them from the dropdown, keep the selection.
    if (!quotes.some(q => q.person === item.person)) {
        const current = personFilter.value;
        populatePeople();
        personFilter.value = current;
        if (personFilter.value !== current) personFilter.value = "";
    }

    const keep = Math.max(shown - 1, BATCH);
    const scroll = window.scrollY;
    refreshView();
    renderPage(keep);
    window.scrollTo(0, scroll);
    writeUrl();
}

/* ---------- Local edit (no refetch, no reshuffle, filters stay) ---------- */

function updateQuoteLocally(item, entry) {
    const personChanged = item.person !== entry.person;

    item.quote = entry.quote;
    item.person = entry.person;
    item.note = entry.note;
    item.searchText = fold(`${entry.quote}\n${entry.person}\n${entry.note}`);

    // Person or text may have changed the alphabetical position.
    byName.sort((a, b) =>
        collator.compare(a.person, b.person) || collator.compare(a.quote, b.quote));

    // Names may have appeared or vanished: rebuild the dropdown, keep the selection if still valid.
    if (personChanged) {
        const current = personFilter.value;
        populatePeople();
        personFilter.value = current;
        if (personFilter.value !== current) personFilter.value = "";
    }

    const scroll = window.scrollY;
    refreshView();
    renderPage(Math.max(shown, BATCH));
    window.scrollTo(0, scroll);
    writeUrl();
}

function openEditDialog(item) {
    const dialog = document.getElementById("edit-quote-dialog");
    const form = document.getElementById("edit-quote-form");
    const textInput = document.getElementById("edit-quote-text");
    const personInput = document.getElementById("edit-quote-person");
    const noteInput = document.getElementById("edit-quote-note");
    const status = document.getElementById("edit-quote-status");
    const submit = document.getElementById("edit-submit-button");
    const cancel = document.getElementById("edit-cancel-button");
    if (!dialog || !form) return;

    const setStatus = (message, isError = false) => {
        status.textContent = message;
        status.classList.toggle("is-error", Boolean(isError));
    };

    // What the server must still find at this index, so we never overwrite the wrong quote.
    const expected = { quote: item.quote, person: item.person };
    const index = item.sourceIndex;

    textInput.value = item.quote;
    personInput.value = item.person;
    noteInput.value = item.note || "";
    setStatus("");

    const close = () => {
        form.onsubmit = null;
        if (dialog.open) dialog.close();
    };

    cancel.onclick = close;
    dialog.onclick = event => { if (event.target === dialog) close(); };

    form.onsubmit = async event => {
        event.preventDefault();
        submit.disabled = true;
        setStatus("Saving…");

        try {
            const response = await fetch("https://api.herrhebeler.de/zitate/api/quotes", {
                method: "PATCH",
                credentials: "include",
                redirect: "manual",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    index,
                    expected,
                    quote: textInput.value,
                    person: personInput.value,
                    note: noteInput.value
                })
            });

            if (response.type === "opaqueredirect" || response.status === 0) {
                throw new Error("Editor session missing or redirected to login.");
            }

            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);

            updateQuoteLocally(item, result.entry);
            close();
        } catch (error) {
            setStatus(`Could not save: ${error.message}`, true);
        } finally {
            submit.disabled = false;
        }
    };

    dialog.showModal();
    textInput.focus();
}

/* ---------- URL state (?q=…&person=…&sort=group) ---------- */

function readUrl() {
    const params = new URLSearchParams(location.search);

    searchInput.value = params.get("q") || "";

    const person = params.get("person");

    if (person) {
        const value = person.startsWith("category:") || person.startsWith("person:")
            ? person
            : `person:${person}`;

        if ([...personFilter.options].some(option => option.value === value)) {
            personFilter.value = value;
        }
    }

    if (params.get("sort") === "group") sortSelect.value = "group";
}

function writeUrl() {
    const params = new URLSearchParams();
    const search = searchInput.value.trim();

    if (search) params.set("q", search);
    if (personFilter.value) params.set("person", personFilter.value);
    if (sortSelect.value !== "random") params.set("sort", sortSelect.value);

    const query = params.toString();
    history.replaceState(null, "", query ? `?${query}` : location.pathname);
}

// Filters, sort or search changed: rebuild the view and show the first batch.
function applyFilters() {
    refreshView();
    renderPage();
    writeUrl();
}

/* ---------- Events ---------- */

searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyFilters, 120);
});

searchInput.addEventListener("keydown", event => {
    if (event.key === "Escape" && searchInput.value) {
        searchInput.value = "";
        clearTimeout(searchTimer);
        applyFilters();
    }
});

personFilter.addEventListener("change", applyFilters);
sortSelect.addEventListener("change", applyFilters);

loadMoreButton.addEventListener("click", loadAll);

shuffleButton.addEventListener("click", () => {
    reshuffle();
    applyFilters();
});

randomButton.addEventListener("click", showRandomQuote);

clearFiltersButton.addEventListener("click", () => {
    clearTimeout(searchTimer);
    searchInput.value = "";
    personFilter.value = "";
    sortSelect.value = "random";
    reshuffle();
    applyFilters();
});

/* ---------- Load ---------- */

async function loadQuotes() {
    showStatus("Loading the archive…");
    resultsLabel.textContent = "Loading…";

    try {
        // "no-cache" revalidates instead of re-downloading when nothing changed.
        const [response, categoriesResponse] = await Promise.all([
            fetch("./quotes.json", { cache: "no-cache" }),
            fetch("./categories.json", { cache: "no-cache" })
        ]);

        if (!response.ok) throw new Error(`quotes.json: HTTP ${response.status}`);
        if (!categoriesResponse.ok) throw new Error(`categories.json: HTTP ${categoriesResponse.status}`);

        const data = await response.json();
        categories = await categoriesResponse.json();

        if (!Array.isArray(data)) throw new Error("quotes.json must contain a JSON array.");
        if (!categories || typeof categories !== "object" || Array.isArray(categories)) {
            throw new Error("categories.json must contain a category object.");
        }

        quotes = prepareQuotes(data);
        if (quotes.length === 0) throw new Error("No valid quotes were found.");

        byName = quotes.slice().sort((a, b) =>
            collator.compare(a.person, b.person) || collator.compare(a.quote, b.quote));
        reshuffle();

        loaded = true;
        populatePeople();
        readUrl();
        refreshView();
        renderPage();
        showRandomQuote();

    } catch (error) {
        console.error("Could not load quotes:", error);
        showStatus("The archive could not be loaded.", loadQuotes);
        resultsLabel.textContent = "Archive unavailable";
    }
}

loadQuotes();




/* QUOTES_EDITOR_UI */
(() => {
  const $id = id => document.getElementById(id);
  const button = $id("add-quote-button");
  const dialog = $id("add-quote-dialog");
  const form = $id("add-quote-form");
  const textarea = $id("quote-lines");
  const cancelBtn = $id("cancel-quote-button");
  const status = $id("quote-form-status");
  const submit = $id("submit-quote-button");

  if (!button || !dialog || !form || !textarea || !status || !submit) return;

  const linePattern = /^\s*(?:\d+\s*[.)]\s*)?["„“”«»](.*)["“”„«»]\s*[~\-–—:]\s*([^()]+?)\s*(?:\((.*)\))?\s*$/;

  function parseLine(line) {
    const match = line.match(linePattern);
    if (!match) return null;
    return {
      quote: match[1].trim(),
      person: match[2].trim(),
      note: (match[3] || "").trim()
    };
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(isError));
  }

  function closeDialog() {
    setStatus("", false);
    if (dialog.open) dialog.close();
  }

  fetch("https://api.herrhebeler.de/zitate/api/editor-check", {
    cache: "no-store",
    credentials: "include",
    redirect: "manual"
  }).then(response => {
    window.quoteEditorEnabled = response.status === 204;
    button.hidden = !window.quoteEditorEnabled;
    if (window.quoteEditorEnabled) renderPage();
  }).catch(() => {
    window.quoteEditorEnabled = false;
    button.hidden = true;
  });

  button.addEventListener("click", () => {
    form.reset();
    setStatus("", false);
    dialog.showModal();
    textarea.focus();
  });

  cancelBtn?.addEventListener("click", closeDialog);

  dialog.addEventListener("click", event => {
    if (event.target === dialog) closeDialog();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    const valid = [];
    const failed = [];

    for (const line of textarea.value.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parsed = parseLine(line);
      if (parsed && parsed.quote && parsed.person) valid.push(parsed);
      else failed.push(line);
    }

    if (!valid.length) {
      setStatus("No valid quotes found. Check the format.", true);
      return;
    }

    submit.disabled = true;
    setStatus(`Saving ${valid.length} quote(s)…`, false);

    try {
      const response = await fetch("https://api.herrhebeler.de/zitate/api/quotes", {
        method: "POST",
        credentials: "include",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotes: valid })
      });

      if (response.type === "opaqueredirect" || response.status === 0) {
        throw new Error("Editor session missing or redirected to login.");
      }

      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);

      await loadQuotes();

      if (failed.length) {
        textarea.value = failed.join("\n");
        setStatus(
          `Saved ${result.added ?? valid.length} quote(s). Could not parse ${failed.length} line(s) (kept in box):`,
          true
        );
      } else {
        form.reset();
        closeDialog();
      }
    } catch (error) {
      setStatus(`Could not save quotes: ${error.message}`, true);
    } finally {
      submit.disabled = false;
    }
  });
})();