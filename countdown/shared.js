(() => {
  "use strict";

  const timezone = "Europe/Berlin";

  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });

  function berlinNow() {
    return Object.fromEntries(
      formatter.formatToParts(new Date())
        .filter(p => p.type !== "literal")
        .map(p => [p.type, p.value])
    );
  }

  function berlinTimestamp(year, month, day, hour, minute) {
    const desired = Date.UTC(year, month - 1, day, hour, minute);
    let timestamp = desired;

    for (let i = 0; i < 3; i++) {
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(timestamp))
          .filter(p => p.type !== "literal")
          .map(p => [p.type, Number(p.value)])
      );

      const represented = Date.UTC(
        parts.year, parts.month - 1, parts.day,
        parts.hour, parts.minute, parts.second
      );

      timestamp += desired - represented;
    }

    return timestamp;
  }

  function dayNumber(time) {
    return {
      Mon: 1, Tue: 2, Wed: 3, Thu: 4,
      Fri: 5, Sat: 6, Sun: 7
    }[time.weekday];
  }

  function renderTimer(root, milliseconds) {
    let seconds = Math.max(0, Math.floor(milliseconds / 1000));

    const values = {
      days: Math.floor(seconds / 86400)
    };
    seconds %= 86400;

    values.hours = Math.floor(seconds / 3600);
    seconds %= 3600;

    values.minutes = Math.floor(seconds / 60);
    values.seconds = seconds % 60;

    for (const [name, value] of Object.entries(values)) {
      const element = root.querySelector(`[data-${name}], #${name}`);
      if (element) element.textContent = String(value).padStart(2, "0");
    }
  }

  // WEEKEND
  function updateWeekendHub(time) {
    const day = dayNumber(time);
    const minutes = Number(time.hour) * 60 + Number(time.minute);
    const hidden = day >= 6 || (day === 5 && minutes >= 900);

    document.querySelectorAll("[data-weekend-hub-link]").forEach(link => {
      link.hidden = hidden;
    });
  }

  function updateWeekendPage(root, time) {
    const timer = root.querySelector("[data-countdown-timer]");
    const message = root.querySelector("[data-countdown-message]");
    const day = dayNumber(time);
    const minutes = Number(time.hour) * 60 + Number(time.minute);

    root.hidden = false;

    if (day >= 6 || (day === 5 && minutes >= 835)) {
      if (timer) timer.hidden = true;
      if (message) {
        message.textContent = "It's weekend!";
        message.hidden = false;
      }
      return;
    }

    if (timer) timer.hidden = false;
    if (message) message.hidden = true;

    const date = Number(time.day);
    const year = Number(time.year);
    const month = Number(time.month);
    const friday = new Date(Date.UTC(year, month - 1, date + (5 - day)));

    const target = berlinTimestamp(
      friday.getUTCFullYear(),
      friday.getUTCMonth() + 1,
      friday.getUTCDate(),
      13, 55
    );

    renderTimer(root, target - Date.now());
  }

  // CHRISTMAS
  function updateChristmasHub(time) {
    const month = Number(time.month);
    const day = Number(time.day);

    // Hide December 27–30; show again on December 31.
    const hidden = month === 12 && day >= 27 && day <= 30;

    document.querySelectorAll("[data-christmas-hub-link]").forEach(link => {
      link.hidden = hidden;
    });
  }

  function updateChristmasPage(root, time) {
    const timer = root.querySelector("#timer");
    const message = root.querySelector("[data-countdown-message]");
    const dateElement = root.querySelector("#date");

    const year = Number(time.year);
    const month = Number(time.month);
    const day = Number(time.day);
    const minutes = Number(time.hour) * 60 + Number(time.minute);

    const christmasMessage =
      month === 12 &&
      ((day === 24 && minutes >= 1020) || day === 25 || day === 26);

    const offSeason =
      month === 12 && day >= 27 && day <= 30;

    if (christmasMessage) {
      if (timer) timer.hidden = true;
      if (dateElement) dateElement.hidden = true;
      if (message) {
        message.textContent = "Merry Christmas!";
        message.hidden = false;
      }
      return;
    }

    if (offSeason) {
      if (timer) timer.hidden = true;
      if (dateElement) dateElement.hidden = true;
      if (message) message.hidden = true;
      return;
    }

    if (message) message.hidden = true;
    if (timer) timer.hidden = false;
    if (dateElement) dateElement.hidden = false;

    // Before Christmas Eve: count down to this year's Christmas.
    // From December 31 onward: count down to next year's Christmas.
    const targetYear = month === 12 && day >= 31 ? year + 1 : year;

    const target = berlinTimestamp(targetYear, 12, 24, 0, 0);
    renderTimer(root, target - Date.now());

    if (dateElement) {
      const timeElement = dateElement.querySelector("time");
      if (timeElement) {
        timeElement.dateTime = `${targetYear}-12-24T17:00:00+01:00`;
        timeElement.textContent =
          `24 December ${targetYear} at 17:00 (Berlin time)`;
      }
    }
  }

  function update() {
    const time = berlinNow();

    updateWeekendHub(time);
    updateChristmasHub(time);

    document.querySelectorAll('[data-countdown="weekend"]').forEach(root => {
      updateWeekendPage(root, time);
    });

    document.querySelectorAll('[data-countdown="christmas"]').forEach(root => {
      updateChristmasPage(root, time);
    });
  }

  update();
  setInterval(update, 1000);
})();
