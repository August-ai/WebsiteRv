(function () {
  'use strict';

// BEGIN LEAD INPUT RULES
// Required fields and basic field formats only; do not judge lead content.
// Keep this pure function identical in the browser and Apps Script.
function leadInputErrors(data, requireReviewCount) {
  var errors = {};
  function text(name) { return typeof data[name] === 'string' ? data[name].trim() : ''; }
  var name = text('full_name');
  if (!name) errors.full_name = 'Enter your name.';
  var business = text('business_name');
  if (!business) errors.business_name = 'Enter your business name.';

  var contact = text('contact_detail');
  var email = text('email_address') || text('email') || ((/^Email\b/i.test(text('contact_method')) || contact.indexOf('@') !== -1) ? contact : '');
  if (!email || email.length > 254 || /[\u0000-\u0020\u007F]/.test(email) || !/^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(email)) errors.email_address = 'Enter a valid email address.';

  var count = text('review_count') || text('reviews_to_remove') || text('review_quantity');
  if ((requireReviewCount || count) && (!/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 50)) {
    errors.review_count = 'Enter a whole number of reviews from 1 to 50.';
  }
  // Names, phone, business_url, review_links and reason have no content filters.
  return errors;
}
// END LEAD INPUT RULES
  var form = document.querySelector('#removalForm, #platformRemovalForm, #reputationForm');
  if (!form) return;
  var fr = document.documentElement.lang === 'fr-CA';
  var reputation = form.id === 'reputationForm';
  var inline = form.hasAttribute('data-inline-enquiry');
  var platform = reputation ? 'Reputation' : document.body.dataset.platform || 'Google';
  var fee = Number(document.body.dataset.successFee || 95);
  var submit = form.querySelector('[type="submit"]');
  var status = form.querySelector('[role="status"]');
  var success = document.getElementById('removalSuccess') || document.getElementById('platformSuccess');
  var step = 0, busy = false, locked = false, started = false;
  var reference = '';
  var originalButtonClasses = submit.className;
  if (!success) {
    success = document.createElement('div');
    success.className = 'platform-success';
    success.hidden = true; success.tabIndex = -1;
    success.setAttribute('role', 'status');
    success.innerHTML = '<h2>Request sent</h2><button type="button" class="button">Send another request</button>';
    form.after(success);
    success.querySelector('button').addEventListener('click', function () { success.hidden = true; form.hidden = false; focus(); });
  }
  var confirmationRegion = form.closest('.assessment-section, .form-layout, .contact-layout');
  success.id = success.id || 'platformSuccess';
  var confirmationDialog = form.closest('[role="dialog"]');
  var dialogLabel = confirmationDialog?.getAttribute('aria-labelledby');
  var successHeading = success.querySelector('h2');
  var restartButton = success.querySelector('button');
  var successMark = element('span', 'enquiry-success-mark');
  successMark.setAttribute('aria-hidden', 'true');
  successMark.innerHTML = '<svg viewBox="0 0 32 32" width="32" height="32" fill="none"><path d="m8 16 5.5 5.5L25 10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  successHeading.id = successHeading.id || 'platformSuccessTitle';
  successHeading.classList.add('enquiry-success-title');
  successHeading.textContent = fr ? 'Demande envoyée' : 'Request sent';
  restartButton.classList.add('enquiry-success-reset');
  restartButton.textContent = fr ? 'Envoyer une autre demande' : 'Send another request';
  success.replaceChildren(successMark, successHeading, restartButton);
  success.classList.add('enquiry-success');
  success.setAttribute('role', 'status');
  success.setAttribute('aria-live', 'polite');
  success.setAttribute('aria-atomic', 'true');
  success.setAttribute('aria-labelledby', successHeading.id);
  success.tabIndex = -1;
  restartButton.addEventListener('click', function (event) {
    // Reopen the form in place instead of closing it.
    event.stopImmediatePropagation();
    success.hidden = true;
    form.hidden = false;
    confirmationRegion?.classList.remove('is-submitted');
    var intro = document.getElementById('removalFormIntro'); if (intro) intro.hidden = false;
    if (confirmationDialog && dialogLabel) confirmationDialog.setAttribute('aria-labelledby', dialogLabel);
    show(0, true);
  }, true);
  var stages = [];
  form.classList.add('enquiry-form');
  form.noValidate = true;

  function emit(name, detail) {
    // Local integration hook only: no analytics request, cookies or personal data.
    document.dispatchEvent(new CustomEvent('reviewsboost:funnel', {
      detail: Object.assign({ event: name, platform: platform }, detail || {})
    }));
  }
  function element(tag, cls, value) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value) node.textContent = value;
    return node;
  }
  function field(name) { return form.elements.namedItem(name); }
  function move(name, parent) {
    var input = field(name);
    if (!input) return;
    parent.appendChild(input.closest('.field, .form-group'));
    if (name !== 'business_url' && input.type === 'text') input.maxLength = 250;
    if (input.tagName === 'TEXTAREA') input.maxLength = 4000;
  }
  function extras(parent, label, names) {
    var details = element('details', 'enquiry-extra');
    details.appendChild(element('summary', '', label));
    var grid = element('div', 'enquiry-grid');
    names.forEach(function (name) { move(name, grid); });
    details.appendChild(grid);
    parent.appendChild(details);
    return details;
  }
  var progress = element('ol', 'enquiry-progress');
  progress.setAttribute('aria-label', fr ? 'Étapes de la demande' : 'Request steps');
  [fr ? 'Votre avis' : 'Your review', fr ? 'Vos coordonnées' : 'Your details'].forEach(function (label, index) {
    if (reputation && index === 0) label = 'Your concern';
    progress.appendChild(element('li', '', label));
    var section = element('div', 'enquiry-grid');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', label);
    stages.push(section);
  });
  form.prepend(progress);
  progress.hidden = inline;
  progress.after(stages[0], stages[1]);
  if (inline) {
    stages[0].setAttribute('aria-label', 'Assessment details');
    stages[1].setAttribute('aria-label', 'Optional information');
    ['full_name', 'business_name', 'email_address'].forEach(function (name) { move(name, stages[0]); });
  }
  move('business_url', stages[0]);
  if (reputation) {
    move('selected_plan', stages[0]);
    move('reason', stages[0]);
  } else {
    move('review_count', stages[0]);
    var categoryField = element('div', 'field full');
    var categoryLabel = element('label', '', fr ? 'Quel est le problème? *' : inline ? 'Review concern (optional)' : 'What concerns you about the review? *');
    categoryLabel.htmlFor = 'enquiryCategory';
    var category = element('select');
    category.id = 'enquiryCategory';
    category.name = 'concern_category';
    category.required = !inline;
    var options = fr
      ? ['Choisissez un motif', 'Aucune expérience réelle', 'Conflit d’intérêts', 'Harcèlement ou menaces', 'Renseignements personnels', 'Pourriel ou publicité', 'Contenu hors sujet', 'Je ne sais pas — aidez-moi à évaluer']
      : ['Choose a concern', 'No genuine experience', 'Conflict of interest', 'Harassment or threats', 'Personal information', 'Spam or advertising', 'Off-topic content', 'Unsure — please assess'];
    options.forEach(function (label, index) { category.add(new Option(label, index ? label : '')); });
    categoryField.append(categoryLabel, category);
    var reason = field('reason');
    reason.required = false;
    if (!inline) reason.placeholder = fr ? 'Ajoutez du contexte utile. Aucun document privé ni mot de passe.' : 'Add useful context. Keep private records and passwords out of this form.';
    form.querySelector('label[for="' + reason.id + '"]').textContent = fr ? 'Contexte supplémentaire (facultatif)' : 'Additional context (optional)';
    if (inline) {
      var optional = extras(stages[1], 'Add review details or a phone number (optional)', ['review_links', 'reason', 'phone_number']);
      optional.querySelector('.enquiry-grid').prepend(categoryField);
    } else {
      stages[0].appendChild(categoryField);
      extras(stages[0], fr ? 'Ajouter des liens ou du contexte (facultatif)' : 'Add review links or context (optional)', ['review_links', 'reason']);
    }
  }
  if (!inline) ['full_name', 'business_name', 'email_address'].forEach(function (name) { move(name, stages[1]); });
  field('business_name').placeholder = inline ? '' : fr ? 'Entreprise — ville, province' : 'Business — city, province';
  field('email_address').maxLength = 254;
  if (!inline) extras(stages[1], fr ? 'Ajouter un téléphone (facultatif)' : 'Add a phone number (optional)', ['phone_number']);
  // Remove empty layout wrappers after moving the existing inputs and listeners.
  Array.from(form.children).forEach(function (child) {
    if (child.matches('.form-row, .field-grid')) child.remove();
  });
  var summary = element('p', 'enquiry-summary');
  summary.hidden = inline; // The inline homepage has a separate live estimate.
  var actions = element('div', 'enquiry-actions');
  var back = element('button', 'enquiry-back', fr ? 'Retour' : 'Back');
  back.type = 'button';
  var next = element('button', originalButtonClasses, fr ? 'Continuer vers mes coordonnées →' : 'Continue to My Details →');
  next.type = 'button';
  var submitLabel = fr ? 'Envoyer ma demande' : inline ? 'Request my free assessment' : 'Send My Request';
  submit.textContent = submitLabel;
  stages[1].after(summary, actions);
  actions.append(back, next, submit);
  var security = setupTurnstile();
  var legalNotice = form.querySelector('.submission-legal');
  if (legalNotice) actions.before(legalNotice);
  form.querySelectorAll('.form-privacy, .platform-disclaimer').forEach(function (notice) { notice.remove(); });
  status.style.display = '';
  var note = element('p', 'enquiry-note', fr
    ? 'Envoi gratuit, sans paiement. Vos renseignements servent à évaluer la demande et à vous répondre. Aucun mot de passe ni dossier client privé.'
    : 'Free to submit. No payment now. We use your details to assess and reply. Please omit passwords and private customer records.');
  actions.after(note);

  function totals() {
    if (inline) return; // The homepage calculator owns both inline estimates.
    if (reputation) { summary.textContent = 'Tell us what you need. We will discuss the scope and price before any paid work is agreed.'; return; }
    var n = Number(field('review_count').value) || 1;
    summary.textContent = fr
      ? n + ' avis · ' + n * 45 + ' $ CA de frais initiaux si vous commandez · +' + fee + ' $ par avis supprimé · ' + n * (45 + fee) + ' $ de frais au total si tous sont supprimés.'
      : n + (n === 1 ? ' review' : ' reviews') + ' · CAD $' + n * 45 + ' initial fee if you proceed · +$' + fee + ' per removed review · $' + n * (45 + fee) + ' total service fees if all are removed.';
    var total = document.getElementById('combinedTotal');
    if (total) total.textContent = fr ? n * (45 + fee) + ' $' : '$' + n * (45 + fee);
  }
  function focus() {
    // Existing modal open handlers restore the form before requesting focus.
    if (success.hidden && !form.hidden) {
      confirmationRegion?.classList.remove('is-submitted');
      var intro = document.getElementById('removalFormIntro'); if (intro) intro.hidden = false;
      if (confirmationDialog && dialogLabel) confirmationDialog.setAttribute('aria-labelledby', dialogLabel);
    }
    var input = stages[step].querySelector('input, select, textarea');
    if (input) input.focus();
  }
  function show(index, focusInput) {
    step = index;
    stages.forEach(function (section, i) { section.hidden = !inline && i !== index; });
    Array.from(progress.children).forEach(function (li, i) {
      if (i === index) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    back.hidden = inline || index === 0;
    next.hidden = inline || index === 1;
    submit.hidden = !inline && index === 0;
    if (legalNotice) legalNotice.hidden = !inline && index === 0;
    security.show(!form.hidden && (inline || index === 1));
    totals();
    if (focusInput) focus();
  }
  function setupTurnstile() {
    var wrap = element('div', 'enquiry-security');
    var container = element('div', 'enquiry-challenge');
    container.dataset.sitekey = '0x4AAAAAAFy2a5sutqdFxytB';
    container.tabIndex = -1;
    var state = element('p', 'enquiry-security-status');
    state.setAttribute('role', 'status'); state.setAttribute('aria-live', 'polite');
    var retry = element('button', 'enquiry-security-retry', fr ? 'Réessayer la vérification' : 'Retry security check');
    retry.type = 'button'; retry.hidden = true;
    wrap.append(container, state, retry); actions.before(wrap);
    var widget = null, token = '', issued = 0, loader = null, timer = 0, size = '', visible = false;
    function status(text, failed) { state.textContent = text; retry.hidden = !failed; }
    function failed() {
      token = ''; issued = 0;
      status(fr ? 'La vérification n’a pas abouti. Veuillez réessayer.' : 'The security check could not finish. Please retry.', true);
    }
    function render() {
      if (!visible || form.hidden || widget !== null || !window.turnstile || !container.clientWidth) return;
      size = container.clientWidth < 300 ? 'compact' : 'flexible';
      container.style.minHeight = size === 'compact' ? '140px' : '65px';
      try {
        widget = window.turnstile.render(container, {
          sitekey: container.dataset.sitekey, action: 'quote_request', theme: 'light', size: size,
          language: fr ? 'fr' : 'en', 'response-field': false,
          callback: function (value) {
            if (typeof value !== 'string' || !value.trim() || value.length > 2048) { failed(); return; }
            token = value; issued = Date.now();
            status(fr ? 'Vérification terminée.' : 'Security check complete.', false);
          },
          'expired-callback': function () { token = ''; issued = 0; status(fr ? 'La vérification a expiré. Réessayez.' : 'Security check expired. Please retry.', true); },
          'error-callback': function () { failed(); return true; },
          'timeout-callback': failed, 'unsupported-callback': failed
        });
      } catch (_) { failed(); }
    }
    function load() {
      if (!visible || form.hidden || !retry.hidden) return;
      if (typeof window.turnstile?.render === 'function') { render(); return; }
      if (loader) return;
      status(fr ? 'Vérification sécurisée du navigateur…' : 'Checking your browser securely…', false);
      loader = document.createElement('script');
      loader.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      loader.async = true; loader.defer = true;
      loader.onload = function () {
        clearTimeout(timer);
        if (typeof window.turnstile?.render !== 'function') { failed(); return; }
        // The script has loaded, and ready() rejects an async/defer loader.
        render();
      };
      loader.onerror = function () { clearTimeout(timer); loader.remove(); loader = null; failed(); };
      timer = window.setTimeout(failed, 15000); document.head.appendChild(loader);
    }
    function reset() {
      token = ''; issued = 0;
      if (widget !== null && window.turnstile) {
        if (!visible || form.hidden || (container.clientWidth < 300 ? 'compact' : 'flexible') !== size) {
          try { window.turnstile.remove(widget); } catch (_) { /* Already removed. */ }
          widget = null; if (visible && !form.hidden) render();
        } else {
          status(fr ? 'Vérification sécurisée du navigateur…' : 'Checking your browser securely…', false);
          try { window.turnstile.reset(widget); } catch (_) { failed(); }
        }
      }
    }
    retry.addEventListener('click', function () {
      if (busy) return;
      retry.hidden = true;
      if (loader && typeof window.turnstile?.render !== 'function') {
        clearTimeout(timer);
        loader.onload = loader.onerror = null;
        loader.remove();
        loader = null;
      }
      reset(); load();
    });
    var observer = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
      if (entries.some(function (entry) { return entry.isIntersecting; })) load();
    }, { rootMargin: '250px' }) : null;
    if (observer) observer.observe(wrap);
    form.addEventListener('focusin', function () { if (visible) load(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () {
      if (!visible || busy || !container.clientWidth || widget === null) return;
      if ((container.clientWidth < 300 ? 'compact' : 'flexible') !== size) reset();
    }).observe(container);
    return {
      show: function (value) { visible = value; wrap.hidden = !value; if (value && !observer) load(); if (value && window.turnstile) render(); },
      token: function () { if (token && Date.now() - issued >= 300000) reset(); return token; },
      reset: reset,
      prompt: function () { visible = true; wrap.hidden = false; load(); container.focus(); message(fr ? 'Terminez la vérification de sécurité avant d’envoyer.' : 'Please complete the security check before sending.', true); }
    };
  }
  var leadFields = ['full_name', 'business_name', 'email_address', 'phone_number', 'business_url', 'review_count', 'review_links', 'reason'];
  function leadMessage(value) {
    if (!fr) return value;
    var messages = {
      'Enter your name.': 'Indiquez votre nom.',
      'Enter your business name.': 'Indiquez le nom de votre entreprise.',
      'Enter a valid email address.': 'Indiquez une adresse courriel valide.',
      'Enter a whole number of reviews from 1 to 50.': 'Indiquez un nombre entier d’avis de 1 à 50.',
    };
    return messages[value] || 'Vérifiez les renseignements indiqués et réessayez.';
  }
  function refreshLeadInputValidity() {
    var values = {};
    Array.from(form.elements).forEach(function (input) { if (input.name) values[input.name] = input.value; });
    var errors = leadInputErrors(values, !reputation);
    leadFields.forEach(function (name) {
      var input = field(name);
      if (input) input.setCustomValidity(errors[name] ? leadMessage(errors[name]) : '');
    });
    return errors;
  }
  form.addEventListener('input', refreshLeadInputValidity);
  form.addEventListener('change', refreshLeadInputValidity);
  function valid(index) {
    refreshLeadInputValidity();
    var invalid = Array.from(stages[index].querySelectorAll('input, select, textarea')).find(function (input) {
      if (input.required && typeof input.value === 'string') input.value = input.value.trim();
      return !input.checkValidity();
    });
    if (!invalid) return true;
    show(index, false);
    var details = invalid.closest('details');
    if (details) details.open = true;
    invalid.reportValidity();
    return false;
  }
  function forward() { if (!busy && valid(0)) { show(1, true); emit('contact_step'); } }
  next.addEventListener('click', forward);
  back.addEventListener('click', function () { show(0, true); });
  form.addEventListener('input', function () { totals(); if (!started) { started = true; emit('form_started'); } });
  document.addEventListener('input', totals);
  document.querySelectorAll('#increaseQty, #decreaseQty').forEach(function (button) { button.addEventListener('click', totals); });
  function message(text, error) { status.textContent = text; status.hidden = false; status.classList.toggle('error', Boolean(error)); }
  function record(payload, confirmed) {
    var lines = [fr ? 'Demande ReviewsBoost' : 'ReviewsBoost request', 'Reference: ' + reference,
      (fr ? 'État : ' : 'Status: ') + (confirmed ? (fr ? 'Réception confirmée' : 'Receipt confirmed') : (fr ? 'Réception non confirmée' : 'Receipt not confirmed'))];
    payload.forEach(function (value, key) { if (key !== 'request_id' && key !== 'cf-turnstile-response') lines.push(key + ': ' + value); });
    return lines.join('\n');
  }
  function download(text, id) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    var link = element('a'); link.href = url; link.download = 'reviewsboost-' + id + '.txt';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function receipt(payload, confirmed) {
    var savedRecord = record(payload, confirmed), savedReference = reference;
    form.parentElement.querySelectorAll('.enquiry-receipt').forEach(function (old) { old.remove(); });
    var box = element('div', 'enquiry-receipt');
    var copy = element('p', '', (fr ? 'Référence : ' : 'Reference: ') + reference);
    var save = element('button', originalButtonClasses, fr ? 'Enregistrer ma demande' : 'Save My Request'); save.type = 'button';
    save.addEventListener('click', function () { download(savedRecord, savedReference); });
    box.append(copy, save);
    status.after(box);
  }
  var sender = window.ReviewSubmission;
  var canSend = typeof sender?.send === 'function';
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!canSend || busy || locked) return;
    if (!inline && step === 0) { forward(); return; }
    if (!valid(0) || !valid(1)) return;
    var verificationToken = security.token();
    if (!verificationToken) { security.prompt(); return; }
    totals();
    var payload = new FormData(form);
    payload.set('cf-turnstile-response', verificationToken);
    if (!reference) reference = 'RB-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
    payload.set('request_id', reference);
    payload.set('locale', fr ? 'fr-CA' : 'en-CA');
    payload.set('contact_detail', field('email_address').value.trim());
    if (!reputation) {
      payload.set('reason', field('concern_category').value + (field('reason').value.trim() ? '\n' + field('reason').value.trim() : '') + '\nRequest reference: ' + reference);
      payload.delete('concern_category');
    } else payload.set('reason', payload.get('reason') + '\nRequest reference: ' + reference);
    if (window.SubmissionTerms) window.SubmissionTerms.prepare(payload);
    var visitSource = window.ReviewsBoostLeadSource?.details() || { source: 'unknown', label: 'Direct / unknown' };
    payload.set('traffic_source', visitSource.source);
    payload.set('referring_website', visitSource.website || '');
    // Keep the full attribution with the lead in the existing Reason column, including on older endpoints.
    payload.set('reason', '[Traffic Source: ' + visitSource.label + ']\n[Referring website: ' +
      (visitSource.website || 'Not provided') + ']\n' + String(payload.get('reason') || ''));
    var rejectedInput = null;
    busy = true; submit.disabled = true; back.disabled = true; form.setAttribute('aria-busy', 'true');
    var inputs = Array.from(form.querySelectorAll('input, textarea, select'));
    inputs.forEach(function (input) { input.disabled = true; });
    submit.textContent = fr ? 'Envoi…' : 'Sending…';
    message(fr ? 'Envoi sécurisé de votre demande…' : 'Sending your request securely…');
    emit('submission_started');
    var slow = setTimeout(function () { message(fr ? 'L’envoi prend un peu plus de temps. Gardez cette page ouverte; aucune nouvelle demande n’est nécessaire.' : 'This is taking a little longer. Keep this page open; there is no need to submit again.'); }, 4000);
    Promise.resolve().then(function () { return sender.send(payload); }).then(function (result) {
      // Only the backend's explicit success is a measured lead. The sender's
      // legacy notification-error accommodation remains a UI-only outcome.
      if (result.result === 'success' && result.warning !== 'owner_notification_failed') {
        try { window.ReviewsBoostMeasurement?.confirmedLead(form, reference); } catch (_) { /* Tracking must never block an enquiry. */ }
      }
      emit('submission_confirmed');
      form.parentElement.querySelectorAll('.enquiry-receipt').forEach(function (old) { old.remove(); });
      confirmationRegion?.classList.add('is-submitted');
      if (confirmationDialog) confirmationDialog.setAttribute('aria-labelledby', successHeading.id);
      form.hidden = true; success.hidden = false; success.focus();
      var intro = document.getElementById('removalFormIntro'); if (intro) intro.hidden = true;
      var modal = document.getElementById('orderModal'); if (modal) modal.setAttribute('aria-labelledby', 'removalSuccessTitle');
      status.hidden = true;
      form.reset(); show(0, false); started = false; reference = '';
      if (!reputation) { document.getElementById('reviewQuantity').value = 1; document.getElementById('reviewQuantity').dispatchEvent(new Event('input')); }
    }).catch(function (error) {
      if (error.code === 'verification_failed') {
        locked = false;
        security.prompt();
        return;
      }
      if (error.code === 'invalid_input') {
        locked = false;
        message(fr ? 'Vérifiez vos renseignements et réessayez. Vos réponses sont conservées.' : 'Please check your details and try again. Your answers are still here.', true);
        rejectedInput = leadFields.indexOf(error.field) !== -1 ? field(error.field) : null;
        if (rejectedInput) {
          var errors = refreshLeadInputValidity();
          rejectedInput.setCustomValidity(errors[error.field] ? leadMessage(errors[error.field]) : status.textContent);
        }
        return;
      }
      var offline = error.code === 'offline';
      var rejected = error.code === 'server_rejected';
      locked = !offline && !rejected;
      message(offline
        ? (fr ? 'Vous êtes hors ligne. Vos réponses sont conservées dans ce formulaire. Reconnectez-vous, puis réessayez.' : 'You appear to be offline. Your answers are still in this form. Reconnect, then try again.')
        : rejected
          ? (fr ? 'Le serveur n’a pas accepté la demande. Vos réponses sont conservées; corrigez-les ou réessayez.' : 'The server did not accept the request. Your answers are preserved; correct them or try again.')
          : (fr ? 'Nous ne pouvons pas confirmer la réception. Vos réponses sont conservées. Enregistrez une copie de votre demande et gardez la référence ci-dessous.' : 'We could not confirm receipt. Your answers are still here. Save a copy of your request and keep the reference below.'), true);
      receipt(payload, false); emit('submission_unconfirmed', { offline: offline });
    }).finally(function () {
      clearTimeout(slow); busy = false; submit.disabled = locked; back.disabled = false;
      inputs.forEach(function (input) { input.disabled = false; });
      form.removeAttribute('aria-busy'); submit.textContent = submitLabel;
      security.reset();
      if (rejectedInput) {
        show(Math.max(0, stages.findIndex(function (stage) { return stage.contains(rejectedInput); })), false);
        var details = rejectedInput.closest('details'); if (details) details.open = true;
        rejectedInput.reportValidity();
      }
    });
  });
  // Keep keyboard users inside open dialogs, including dynamically added fields.
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    var dialog = form.closest('[role="dialog"]');
    if (!dialog || !dialog.classList.contains('open')) return;
    var items = Array.from(dialog.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')).filter(function (node) { return !node.disabled && node.getClientRects().length; });
    var first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  window.ReviewEnquiry = { focus: focus };
  show(0, false);
  submit.disabled = !canSend;
  if (canSend) {
    status.hidden = true;
  } else {
    message(fr ? 'Le service d’envoi n’a pas pu se charger. Actualisez la page pour réessayer.' : 'The submission service could not load. Reload this page to try again.', true);
  }
})();
