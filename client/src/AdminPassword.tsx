import { useState, type FormEvent } from 'react';
import { api } from './api';
import { useStore } from './store';

export function AdminPassword() {
  const { logout, toast } = useStore();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (newPassword !== confirm) { setError('New passwords do not match.'); return; }
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrent(''); setNew(''); setConfirm('');
      logout(); toast('Password changed. Sign in with your new password.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="panel form-panel" style={{ marginTop: 24, maxWidth: 620 }}>
    <h2>Change password</h2>
    <p>Update your administrator password. This signs you out on all devices.</p>
    <form className="form-panel" onSubmit={submit}>
      <label>Current password<input required type="password" autoComplete="current-password" maxLength={72} value={currentPassword} onChange={e => setCurrent(e.target.value)} /></label>
      <label>New password<input required type="password" autoComplete="new-password" minLength={12} maxLength={72} value={newPassword} onChange={e => setNew(e.target.value)} /></label>
      <p className="muted">Use a unique password of 12–72 characters.</p>
      <label>Confirm new password<input required type="password" autoComplete="new-password" minLength={12} maxLength={72} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button" disabled={busy}>{busy ? 'Updating…' : 'Change password'}</button>
    </form>
  </section>;
}
