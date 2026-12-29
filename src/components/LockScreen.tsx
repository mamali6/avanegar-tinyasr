import React, { useState } from 'react';
import { AudioLines, Lock } from 'lucide-react';
import { verifyPinLock } from '../utils/cryptoBackup';

interface Props {
  onUnlock: () => void;
}

export const LockScreen: React.FC<Props> = ({ onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await verifyPinLock(pin);
    if (ok) {
      setError(false);
      onUnlock();
    } else {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="brand-logo" style={{ width: 56, height: 56, margin: '0 auto 10px' }}>
          <AudioLines size={28} />
        </div>
        <h2 style={{ margin: '0 0 4px', fontSize: 19 }}>آوانگار قفل است</h2>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--muted)' }}>
          برای دسترسی به یادداشت‌های صوتی و اسناد، رمز عبور (PIN) را وارد کنید.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            className="input-box"
            type="password"
            inputMode="numeric"
            dir="ltr"
            style={{ textAlign: 'center', fontSize: 20, letterSpacing: 6 }}
            value={pin}
            onChange={(e) => {
              setError(false);
              setPin(e.target.value);
            }}
            placeholder="••••"
            autoFocus
            required
          />
          {error && (
            <span style={{ color: 'var(--danger)', fontSize: 12.5, fontWeight: 700 }}>
              رمز عبور اشتباه است. دوباره تلاش کنید.
            </span>
          )}
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            <Lock size={16} />
            باز کردن قفل
          </button>
        </form>
      </div>
    </div>
  );
};
