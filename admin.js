const loginPanel = document.querySelector('#login-panel');
const dashboard = document.querySelector('#dashboard');
const loginForm = document.querySelector('#login-form');
const loginMessage = document.querySelector('#login-message');
const ideasList = document.querySelector('#ideas-list');
const emptyState = document.querySelector('#empty-state');

async function loadIdeas() {
  const response = await fetch('/api/ideas');
  if (response.status === 401) { dashboard.hidden = true; loginPanel.hidden = false; return; }
  const { ideas } = await response.json();
  ideasList.replaceChildren();
  document.querySelector('#idea-count').textContent = ideas.length;
  document.querySelector('#latest-date').textContent = ideas.length ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(ideas[0].createdAt)) : '—';
  emptyState.hidden = ideas.length !== 0;
  for (const idea of ideas) {
    const card = document.createElement('article');
    card.className = 'submitted-idea';
    const head = document.createElement('div'); head.className = 'submitted-head';
    const person = document.createElement('div'); person.className = 'submitted-person';
    const avatar = document.createElement('span'); avatar.className = 'mini-avatar'; avatar.textContent = idea.name.trim().charAt(0).toUpperCase();
    const info = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = idea.name;
    const date = document.createElement('time'); date.className = 'submitted-date'; date.dateTime = idea.createdAt; date.textContent = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(idea.createdAt));
    info.append(name, date); person.append(avatar, info);
    const remove = document.createElement('button'); remove.className = 'delete-button'; remove.type = 'button'; remove.textContent = 'Удалить'; remove.addEventListener('click', () => deleteIdea(idea.id));
    head.append(person, remove);
    const text = document.createElement('p'); text.className = 'submitted-text'; text.textContent = idea.idea;
    card.append(head, text); ideasList.append(card);
  }
}

async function deleteIdea(id) {
  if (!confirm('Удалить эту идею?')) return;
  await fetch(`/api/ideas/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await loadIdeas();
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = loginForm.querySelector('button'); button.disabled = true;
  try {
    const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: loginForm.password.value }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Не удалось войти.');
    loginPanel.hidden = true; dashboard.hidden = false; loginForm.reset(); loginMessage.textContent = '';
    await loadIdeas();
  } catch (error) { loginMessage.textContent = error.message; loginMessage.className = 'form-message error'; }
  finally { button.disabled = false; }
});

document.querySelector('#logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' }); dashboard.hidden = true; loginPanel.hidden = false;
});
document.querySelector('#refresh').addEventListener('click', loadIdeas);
loadIdeas().catch(() => {});
