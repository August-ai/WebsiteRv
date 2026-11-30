(function (window, document) {
  'use strict';
  if (window.ReviewsBoostLeadSource) return;

  const key = 'reviewsboost.lead-source.v1';
  const lifetime = 30 * 60 * 1000;
  const sites = ['reviewsboost.ca', 'www.reviewsboost.ca'];
  const paidMedia = ['cpc', 'ppc', 'paid', 'paidsearch', 'paid_search', 'paid-social', 'paid_social', 'paidsocial', 'display', 'cpm', 'cpv'];
  const labels = {
    paid_google: 'Paid - Google Ads', paid_other: 'Paid - Other campaign',
    organic_google: 'Organic - Google', organic_bing: 'Organic - Bing',
    organic_other: 'Organic - Other search', referral: 'Referral / other'
  };

  function hostIs(host, domain) {
    return host === domain || host.endsWith('.' + domain);
  }

  function publicWebsite(host) {
    if (typeof host !== 'string') return '';
    const name = host.toLowerCase().replace(/\.$/, '');
    if (name.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(name)) return '';
    if (hostIs(name, 'reviewsboost.ca') || /\.(?:localhost|local|localdomain|internal|intranet|lan|home|test|example|invalid|onion)$/.test(name) || hostIs(name, 'home.arpa')) return '';
    return name;
  }

  function detectVisit() {
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const click = ['gclid', 'dclid', 'gbraid', 'wbraid'].find(name => params.has(name));
    const aggregate = ['gad_source', 'gad_campaignid'].find(name => params.has(name));
    const medium = (params.get('utm_medium') || '').trim().toLowerCase();
    const campaignSource = (params.get('utm_source') || '').trim().toLowerCase();
    let referrer;
    try { if (document.referrer) referrer = new URL(document.referrer); } catch (_) { /* Browser did not provide a valid URL. */ }
    const internal = referrer && (referrer.origin === url.origin || (hostIs(referrer.hostname.replace(/\.$/, ''), 'reviewsboost.ca') && sites.includes(url.hostname)));
    const website = referrer && !internal && ['http:', 'https:'].includes(referrer.protocol) ? publicWebsite(referrer.hostname) : '';
    const tagged = click || aggregate || ['utm_medium', 'utm_source', 'utm_campaign', 'utm_id'].some(name => params.has(name));
    let source = 'unknown';

    if (click) {
      if (/^[A-Za-z0-9_-]{1,256}$/.test(params.get(click))) source = click === 'dclid' ? 'paid_other' : 'paid_google';
    } else if (aggregate) {
      if (/^[1-9]\d{0,19}$/.test(params.get(aggregate))) source = 'paid_google';
    } else if (params.has('utm_medium')) {
      if (paidMedia.includes(medium)) source = campaignSource === 'google' ? 'paid_google' : 'paid_other';
      else if (medium === 'organic') {
        if (campaignSource === 'google') source = 'organic_google';
        else if (campaignSource === 'bing') source = 'organic_bing';
        else if (['yahoo', 'duckduckgo', 'ecosia', 'brave'].includes(campaignSource)) source = 'organic_other';
      } else if (['referral', 'email', 'social'].includes(medium)) source = 'referral';
    } else if (!tagged && referrer && !internal && ['http:', 'https:'].includes(referrer.protocol)) {
      const host = referrer.hostname;
      if (hostIs(host, 'googleadservices.com') || hostIs(host, 'googleads.g.doubleclick.net')) source = 'paid_google';
      else if (/(^|\.)google\.(com|ca|co\.uk|com\.au|fr|de|ie|co\.nz|co\.in)$/.test(host)) source = 'organic_google';
      else if (hostIs(host, 'bing.com')) source = 'organic_bing';
      else if (['search.yahoo.com', 'duckduckgo.com', 'ecosia.org', 'search.brave.com'].some(domain => hostIs(host, domain))) source = 'organic_other';
      else source = 'referral';
    }
    return { source, website, carry: Boolean(internal && !tagged), published: url.protocol === 'https:' && sites.includes(url.hostname) };
  }

  const visit = detectVisit();
  const choice = () => window.ReviewsBoostMeasurement?.status();
  const privacy = () => window.navigator.globalPrivacyControl === true;
  const allowed = (source, consent) => !privacy() && Boolean(source.startsWith('paid_') ? consent?.advertisingConsent : consent?.analyticsConsent);

  function usable(saved, consent) {
    return saved && (Object.hasOwn(labels, saved.source) || (saved.source === 'unknown' && publicWebsite(saved.website))) &&
      Number.isFinite(saved.expires) && saved.expires > Date.now() && allowed(saved.source, consent);
  }

  // The single consented attribution record can carry a public hostname, never a full URL.
  function sync() {
    const consent = choice();
    if (!visit.published || (!consent?.choiceRecorded && !privacy())) return;
    try {
      const storage = window.sessionStorage;
      if ((visit.source !== 'unknown' || visit.website) && allowed(visit.source, consent)) {
        const record = { source: visit.source, expires: Date.now() + lifetime };
        if (visit.website) record.website = visit.website;
        storage.setItem(key, JSON.stringify(record));
      } else if (visit.carry && (allowed('paid_google', consent) || allowed('organic_google', consent))) {
        const saved = JSON.parse(storage.getItem(key));
        if (!usable(saved, consent)) storage.removeItem(key);
      } else {
        storage.removeItem(key);
      }
    } catch (_) { /* Tracking storage is optional. */ }
  }

  function details() {
    const consent = choice();
    let source = visit.source;
    let website = visit.website;
    if (privacy() || (consent && consent.choiceRecorded !== false && !allowed(source, consent))) {
      source = 'unknown';
      website = '';
    }

    if (source === 'unknown' && visit.published && visit.carry && consent?.choiceRecorded &&
        (allowed('paid_google', consent) || allowed('organic_google', consent))) {
      try {
        const saved = JSON.parse(window.sessionStorage.getItem(key));
        if (usable(saved, consent)) {
          source = saved.source;
          website = publicWebsite(saved.website);
        }
      } catch (_) { /* The current page can still provide context. */ }
    }
    return { source, label: labels[source] || 'Direct / unknown', website };
  }

  window.ReviewsBoostLeadSource = Object.freeze({ details, sync });
})(window, document);
