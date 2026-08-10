async function refreshApprovals() {
  const list = document.getElementById('approval-list');
  const res = await fetch('/api/approvals');
  const items = await res.json();
  list.innerHTML = '';
  for (const a of items.filter((x) => x.status === 'PENDING')) {
    const li = document.createElement('li');
    li.textContent = `[${a.id}] ${JSON.stringify(a.action)} — `;
    const ok = document.createElement('button'); ok.textContent = '批准'; ok.onclick = () => decide(a.id, 'approve');
    const no = document.createElement('button'); no.textContent = '拒绝'; no.onclick = () => decide(a.id, 'reject');
    li.append(ok, no);
    list.appendChild(li);
  }
}
async function decide(id, decision) { await fetch(`/api/approvals/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) }); refreshApprovals(); }
async function submitTask() { await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: document.getElementById('task').value }) }); }
document.getElementById('run').onclick = submitTask;
setInterval(refreshApprovals, 1000);
