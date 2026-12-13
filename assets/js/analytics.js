(() => {
  'use strict';

  const prefix = window.location.hostname === 'kauderwelsch.herrhebeler.de' ? '/kauderwelsch' : '';
  if (!prefix && window.location.hostname !== 'www.herrhebeler.de') return;
  if (window.location.pathname.startsWith('/analytics')) return;

  const CONSENT_KEY = 'hh_stats_consent_v1';
  const VISITOR_KEY = 'herrhebeler_visitor_id';

  const cookieDialog = document.getElementById('hh-cookie-dialog');
  const firefoxDialog = document.getElementById('hh-firefox-dialog');

  function enableStatistics() {
    let visitorId;

    try {
      visitorId = localStorage.getItem(VISITOR_KEY);

      if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem(VISITOR_KEY, visitorId);
      }
    } catch {
      return;
    }

    const visit = {
      visitor_id: visitorId,
      path: prefix + window.location.pathname
    };

    fetch('/analytics/collect', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visit),
      keepalive: true
    })
    .then(async response => {
      if (!response.ok) return null;
      return response.json();
    })
    .then(async result => {
      if (!result || !result.visit_id) return;

      const check = await fetch('/login/check', {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual'
      });

      if (check.status !== 204) return;

      await fetch('/analytics/collect-member', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...visit,
          visit_id: result.visit_id
        }),
        keepalive: true
      });
    })
    .catch(() => {
      // Tracking must never interfere with normal page navigation.
    });
  }

  function isFirefoxOrSafari() {
    const ua = navigator.userAgent;
    const isFirefox = /Firefox|FxiOS/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR/i.test(ua);
    return isFirefox || isSafari;
  }

  function showFirefoxIfNeeded() {
    if (!firefoxDialog || isFirefoxOrSafari()) return;
    if (cookieDialog?.open || firefoxDialog.open) return;

    try {
      if (sessionStorage.getItem('hh_firefox_dismissed') === '1') return;
    } catch {}

    firefoxDialog.showModal();
  }

  function dismissFirefox() {
    if (firefoxDialog?.open) firefoxDialog.close();
  }

  // Reopen cookie consent from the footer
  document.getElementById('hh-cookie-settings')
    ?.addEventListener('click', event => {
      event.preventDefault();

      try {
        localStorage.removeItem(CONSENT_KEY);
        localStorage.removeItem(VISITOR_KEY);
      } catch {}

      if (firefoxDialog?.open) firefoxDialog.close();

      if (cookieDialog && !cookieDialog.open) {
        cookieDialog.showModal();
      }
    });

  // Cookie dialog controls
  if (cookieDialog) {
    document.getElementById('hh-cookie-close')
      ?.addEventListener('click', () => cookieDialog.close());

    cookieDialog.querySelectorAll('[data-choice]').forEach(button => {
      button.addEventListener('click', () => {
        const choice = button.dataset.choice;

        if (choice === 'later') {
          cookieDialog.close();
          return;
        }

        try {
          localStorage.setItem(CONSENT_KEY, choice);

          if (choice === 'accepted') {
            enableStatistics();
          } else if (choice === 'rejected') {
            localStorage.removeItem(VISITOR_KEY);
          }
        } catch {}

        cookieDialog.close();
      });
    });

    cookieDialog.addEventListener('close', showFirefoxIfNeeded);

    try {
      const consent = localStorage.getItem(CONSENT_KEY);

      if (consent === 'accepted') {
        enableStatistics();
        showFirefoxIfNeeded();
      } else if (consent === 'rejected') {
        localStorage.removeItem(VISITOR_KEY);
        showFirefoxIfNeeded();
      } else {
        localStorage.removeItem(VISITOR_KEY);

        // Let visitors read the legal pages before showing cookie consent.
        const isLegalPage = /^\/(?:privacy|imprint|notice)(?:\/|$)/.test(
          window.location.pathname
        );

        if (!isLegalPage) {
          cookieDialog.showModal();
        }
      }
    } catch {
      cookieDialog.showModal();
    }
  } else {
    showFirefoxIfNeeded();
  }

  // Firefox dialog controls
  document.getElementById('hh-firefox-close')
    ?.addEventListener('click', dismissFirefox);

  firefoxDialog?.addEventListener('close', () => {
    try {
      sessionStorage.setItem('hh_firefox_dismissed', '1');
    } catch {}
  });
})();
