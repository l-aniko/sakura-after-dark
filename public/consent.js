/* LANIKOWORKS — analytics consent (Google Basic Consent Mode).
 *
 * Shared by lanikoworks.com and the Sakura After Dark app (/sakura-after-dark/).
 * Keep both copies identical:
 *   l-aniko.github.io/consent.js
 *   sakura-after-dark/public/consent.js
 *
 * - Google Analytics (gtag.js) is loaded only after the visitor accepts analytics.
 *   Before a choice and after "Only necessary" nothing is loaded and nothing is sent.
 * - The saved choice is read here, in <head>, before GA is initialised, so a returning
 *   visitor who accepted gets exactly one page_view per page load.
 * - A choice (accept or decline) is valid for 6 months. It is stored as
 *   {"choice":"granted"|"denied","savedAt":<ms>}. Expired, malformed or old
 *   timestamp-less values ("granted"/"denied") count as no choice: the banner is shown
 *   again, GA does not start, and any leftover analytics cookies are deleted.
 * - Withdrawing consent stops GA on the current page and deletes its cookies.
 * - Advertising storage, ad user data, ad personalisation and Google signals stay off.
 * - GA is only loaded on the production domain, so local previews never send test traffic.
 */
(function () {
  'use strict';

  var GA_ID = 'G-JGWVMMJHGT';
  var KEY = 'portfolio_analytics_consent';
  var VALID_MONTHS = 6;
  var PRODUCTION_HOSTS = ['lanikoworks.com', 'www.lanikoworks.com'];
  var isProduction = PRODUCTION_HOSTS.indexOf(location.hostname) !== -1;
  var loaded = false;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function () { window.dataLayer.push(arguments); };
  }

  function expiresAt(savedAt) {
    var date = new Date(savedAt);
    date.setMonth(date.getMonth() + VALID_MONTHS);
    return date.getTime();
  }

  // Returns 'granted', 'denied' or null (no valid choice).
  function readChoice() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (error) { return null; }
    if (raw === null) return null;
    var stored = null;
    try { stored = JSON.parse(raw); } catch (error) {}
    var now = Date.now();
    var valid = stored && typeof stored === 'object' &&
      (stored.choice === 'granted' || stored.choice === 'denied') &&
      typeof stored.savedAt === 'number' &&
      stored.savedAt <= now + 864e5 &&          // not saved in the future (clock skew: 1 day)
      now < expiresAt(stored.savedAt);
    if (valid) return stored.choice;
    try { localStorage.removeItem(KEY); } catch (error) {}
    return null;                                 // expired, malformed or old format
  }

  function saveChoice(value) {
    try { localStorage.setItem(KEY, JSON.stringify({ choice: value, savedAt: Date.now() })); } catch (error) {}
  }

  function loadAnalytics() {
    window['ga-disable-' + GA_ID] = false;
    if (loaded) {
      window.gtag('consent', 'update', { analytics_storage: 'granted' });
      return;
    }
    loaded = true;
    if (!isProduction) {
      if (window.console) console.info('[consent] Analytics accepted — GA is not loaded on ' + location.hostname + ' (production domain only).');
      return;
    }
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(script);
  }

  function deleteAnalyticsCookies() {
    var names = document.cookie.split(';').map(function (part) {
      return part.split('=')[0].trim();
    }).filter(function (name) {
      return name === '_ga' || name.indexOf('_ga_') === 0 || name === '_gid' || name === '_gat' || name.indexOf('_gat_') === 0;
    });
    if (!names.length) return;
    var labels = location.hostname.split('.');
    var domains = [''];
    for (var i = 0; i < labels.length - 1; i++) domains.push('; domain=.' + labels.slice(i).join('.'));
    names.forEach(function (name) {
      domains.forEach(function (domain) {
        document.cookie = name + '=; Max-Age=0; path=/' + domain;
      });
    });
  }

  function stopAnalytics() {
    window['ga-disable-' + GA_ID] = true;
    if (loaded) window.gtag('consent', 'update', { analytics_storage: 'denied' });
    deleteAnalyticsCookies();
  }

  // Apply the saved choice before anything else on the page runs.
  var initialChoice = readChoice();
  if (initialChoice === 'granted') loadAnalytics();
  else deleteAnalyticsCookies();               // declined, expired or never chosen

  // Available immediately, for page scripts that send events.
  window.LanikoConsent = {
    choice: readChoice,
    granted: function () { return readChoice() === 'granted'; },
    open: function () {}
  };

  function setupBanner() {
    var banner = document.getElementById('analytics-consent');
    var accept = document.getElementById('accept-analytics');
    var necessary = document.getElementById('necessary-only');

    function show() {
      if (!banner) return;
      banner.classList.add('is-visible');
      if (accept) accept.focus({ preventScroll: true });
    }
    function hide() { if (banner) banner.classList.remove('is-visible'); }

    if (banner && !readChoice()) banner.classList.add('is-visible');

    if (accept) accept.addEventListener('click', function () {
      saveChoice('granted');
      loadAnalytics();
      hide();
    });
    if (necessary) necessary.addEventListener('click', function () {
      saveChoice('denied');
      stopAnalytics();
      hide();
    });

    // Delegated, so "Cookie settings" controls rendered later (e.g. by React) work too.
    document.addEventListener('click', function (event) {
      var target = event.target;
      if (target && target.closest && target.closest('[data-cookie-settings]')) {
        event.preventDefault();
        show();
      }
    });

    window.LanikoConsent.open = show;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupBanner);
  else setupBanner();
})();
