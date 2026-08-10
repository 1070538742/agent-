let currentRunId = null;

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
async function decide(id, decision) {
  await fetch(`/api/approvals/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) });
  refreshApprovals();
}
async function submitTask() {
  const res = await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: document.getElementById('task').value }) });
  const body = await res.json();
  if (body.ok && body.runId) { currentRunId = body.runId; document.getElementById('events').textContent = '运行已启动…'; }
}
async function refreshLog() {
  if (!currentRunId) return;
  const pre = document.getElementById('events');
  const res = await fetch(`/api/tasks/${currentRunId}`);
  if (res.status !== 200) return;
  const s = await res.json();
  const lines = (s.messages || []).map((m) => `[${m.role}] ${m.content}`).join('\n');
  pre.textContent = lines + '\n—— turn ' + s.turn + ', halted=' + s.halted + ', awaitingApproval=' + (s.awaitingApproval || '-') + (s.haltReason ? ', reason=' + s.haltReason : '');
}
document.getElementById('run').onclick = submitTask;
setInterval(refreshApprovals, 1000);
setInterval(refreshLog, 500);
