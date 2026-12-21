const form = document.querySelector('#donation-form');
const amount = form.elements.amount;
const amountError = document.querySelector('#amount-error');
const banScreen = document.querySelector('#ban-screen');
const clickWarning = document.querySelector('#click-warning');
const status = document.querySelector('#form-status');
const reaction = document.querySelector('#reaction');
const receipt = document.querySelector('#receipt');
const list = document.querySelector('#donation-list');
const listStatus = document.querySelector('#list-status');
const endpoint = '/api/donations';
const currency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const counterKey = 'mujhomik-submissions';
const maxAmountCents = 100000;
const rapidClickWindowMs = 2000;
const clickBanWindowMs = 1000;
const recentClicks = [];
let submissionCount = 0;
let submissionId;
let zeroAttempts = 0;
let clickWarningUntil = -Infinity;
let clickWarningTimer;
let clicksLocked = false;

try {
  submissionCount = Number(localStorage.getItem(counterKey)) || 0;
} catch {
  // The form also works when browser storage is disabled.
}

function parseAmount(value) {
  const cleaned = value.trim().replace(/[\s\u00a0]/g, '');
  if (!/^-?\d+(?:[,.]\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.replace(/^-/, '').split(/[,.]/);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return cleaned.startsWith('-') ? -cents : cents;
}

form.addEventListener('input', () => {
  submissionId = undefined;
});

amount.addEventListener('input', () => {
  amountError.hidden = true;
  amount.removeAttribute('aria-invalid');
});

function cancelClick(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

document.addEventListener('pointerdown', event => {
  if (clicksLocked) cancelClick(event);
}, true);

document.addEventListener('click', event => {
  if (event.detail === 0 || !banScreen.hidden) return;
  if (clicksLocked) {
    cancelClick(event);
    return;
  }

  const now = performance.now();
  if (now <= clickWarningUntil) {
    clearTimeout(clickWarningTimer);
    clicksLocked = true;
    document.documentElement.classList.add('clicks-locked');
    clickWarning.textContent = 'masz bana na klikanie teraz';
    cancelClick(event);
    return;
  }

  while (recentClicks.length && now - recentClicks[0] > rapidClickWindowMs) {
    recentClicks.shift();
  }
  recentClicks.push(now);
  if (recentClicks.length < 4) return;

  recentClicks.length = 0;
  clickWarningUntil = now + clickBanWindowMs;
  clickWarning.hidden = false;
  clearTimeout(clickWarningTimer);
  clickWarningTimer = setTimeout(() => { clickWarning.hidden = true; }, clickBanWindowMs);
}, true);

function showAmountError(message) {
  status.hidden = true;
  amount.setAttribute('aria-invalid', 'true');
  if (!message) {
    amountError.hidden = true;
    document.querySelector('main').inert = true;
    banScreen.hidden = false;
    banScreen.focus();
    return;
  }

  amountError.textContent = message;
  amountError.hidden = false;
  const shaken = document.querySelectorAll('h1, .controls, #amount-error');
  for (const element of shaken) element.classList.remove('impact');
  // Restart the short hit effect when the same error is triggered twice.
  void document.body.offsetWidth;
  for (const element of shaken) element.classList.add('impact');
}

function showStatus(message, detail = '', error = false) {
  reaction.textContent = message;
  receipt.textContent = detail;
  status.classList.toggle('error', error);
  status.hidden = false;
}

function thankYou(cents, count) {
  if (cents >= 100000) return 'o kurwa dzieki super';
  if (count === 2) return 'jezu dzieki 🙏';
  if (cents >= 10000) return 'wow super dziejuje';
  return 'dzieki dla homika!';
}

async function loadDonations() {
  if (location.protocol === 'file:') return { available: false };
  const response = await fetch(endpoint, { cache: 'no-store' });
  const json = response.headers.get('content-type')?.includes('application/json');
  // Static-only hosts can respond to unknown paths with either a 404 or index.html.
  if (response.status === 404 || (response.ok && !json)) return { available: false };
  if (!response.ok || !json) throw new Error('Nie udało się połączyć z listą wpłat.');
  return response.json();
}

function displayDonations({ donations = [] }) {
  list.replaceChildren();
  list.hidden = donations.length === 0;
  listStatus.hidden = !list.hidden;
  listStatus.textContent = 'Brak zatwierdzonych wpłat.';

  for (const donation of donations) {
    const item = document.createElement('li');
    const heading = document.createElement('div');
    heading.className = 'entry-head';
    const nickname = document.createElement('span');
    nickname.textContent = donation.nickname;
    const value = document.createElement('span');
    value.className = 'entry-amount';
    value.textContent = currency.format(donation.amount_cents / 100);
    heading.append(nickname, value);
    item.append(heading);
    if (donation.description) {
      const description = document.createElement('p');
      description.className = 'entry-description';
      description.textContent = donation.description;
      item.append(description);
    }
    list.append(item);
  }
}

let sharedMode;
const initialLoad = loadDonations().then(data => {
  sharedMode = data.available;
  displayDonations(data);
}).catch(error => {
  listStatus.textContent = error.message;
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const cents = parseAmount(amount.value);
  if (cents === null || cents <= 0 || cents > maxAmountCents) {
    if (cents === null) showAmountError('wpisz kwote np 2 zl');
    else if (cents < 0) showAmountError();
    else if (cents === 0) {
      zeroAttempts++;
      if (zeroAttempts === 1) showAmountError('oganrij sue i daj np 2 zl');
      else if (zeroAttempts === 2) showAmountError('ogarnij sie kurwa');
      else showAmountError();
    }
    else showAmountError('n mozna tyle kasy dawaĆ');
    return;
  }

  const values = new FormData(form);
  const donation = {
    amountCents: cents,
    nickname: values.get('nickname').trim() || 'Anonim',
    description: values.get('description').trim(),
  };
  for (const element of form.elements) element.disabled = true;
  status.hidden = true;
  try {
    await initialLoad;
    if (sharedMode === undefined) {
      const data = await loadDonations();
      sharedMode = data.available;
      displayDonations(data);
    }
    if (sharedMode) {
      submissionId ??= crypto.randomUUID();
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...donation, id: submissionId }),
      });
      if (!response.ok) throw new Error('Spróbuj ponownie za chwilę.');
    }

    submissionCount++;
    try { localStorage.setItem(counterKey, String(submissionCount)); } catch {
      // The counter remains available until this page is reloaded.
    }
    showStatus(thankYou(cents, submissionCount), sharedMode ? 'Czeka na zatwierdzenie.' : '');
    submissionId = undefined;
    form.reset();
  } catch (error) {
    showStatus('Nie udało się wysłać zgłoszenia.', error.message, true);
  } finally {
    for (const element of form.elements) element.disabled = false;
  }
});


function stretchInterface() {
  const { clientWidth, clientHeight, style } = document.documentElement;
  style.setProperty('--stretch-x', String(clientWidth / 509));
  style.setProperty('--stretch-y', String(clientHeight / 856));
}

stretchInterface();
window.addEventListener('resize', stretchInterface);
