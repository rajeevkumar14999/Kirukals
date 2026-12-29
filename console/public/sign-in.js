const form = document.getElementById('door'), wrong = document.getElementById('wrong'), button = form.querySelector('button');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  wrong.hidden = true;
  button.disabled = true;
  let why = 'The console could not be reached. Check your connection and try again.';
  try {
    const answer = await fetch('/api/sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value, password: form.password.value }) });
    if (answer.ok) { location.replace('/'); return; }
    why = { 401: 'That email and password do not match.', 429: 'Too many tries. Wait a minute, then try again.', 503: 'Sign-in is not set up yet. Set OWNER_EMAIL and OWNER_PASSWORD (at least 14 characters) in Cloudflare.' }[answer.status] || 'Something went wrong. Try again in a minute.';
  } catch { /* said below */ }
  wrong.textContent = why;
  wrong.hidden = false;
  button.disabled = false;
  form.password.select();
});
