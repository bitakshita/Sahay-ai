// Turns server errors into short readable messages (FastAPI sends {"detail": ...}).
const j = async r => {
  const t = await r.text()
  if (!r.ok) {
    let m = t
    try { const d = JSON.parse(t); m = typeof d.detail === 'string' ? d.detail : Array.isArray(d.detail) ? d.detail.map(x => x.msg).join('; ') : t } catch { /* not JSON */ }
    throw new Error((m || `Server error ${r.status}`).slice(0, 200))
  }
  return t ? JSON.parse(t) : {}
}
export const api = {
  get: u => fetch(u).then(j),
  post: (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(j),
  del: u => fetch(u, { method: 'DELETE' }).then(j),
}
// "Failed to fetch" or an empty proxy error means the backend is not running.
export const explain = e => /fetch|Server error 5\d\d|ECONNREFUSED/i.test(e.message) ? 'Cannot reach the SAARTHI backend. Is the backend terminal (uvicorn, port 8000) still running?' : e.message