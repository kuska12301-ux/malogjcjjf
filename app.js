const form = document.querySelector('#idea-form');
const ideaField = document.querySelector('#idea');
const counter = document.querySelector('#counter');
const message = document.querySelector('#form-message');

ideaField.addEventListener('input', () => counter.textContent = `${ideaField.value.length} / 1200`);
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  message.textContent = '';
  try {
    const values = new FormData(form);
    const response = await fetch('/api/ideas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: values.get('name'), idea: values.get('idea') }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Не получилось отправить идею.');
    message.textContent = 'Идея улетела! Спасибо, увидимся в эфире ✦';
    message.className = 'form-message success';
    form.reset();
    counter.textContent = '0 / 1200';
  } catch (error) {
    message.textContent = error.message || 'Не удалось связаться с сервером.';
    message.className = 'form-message error';
  } finally { button.disabled = false; }
});
