import React, { useEffect, useState } from 'react';
import { pluginSetupHub, pluginGetHubInfo, HubInfo } from '../services/plugin';

export const HubWebhookPanel: React.FC = () => {
  const [info, setInfo] = useState<HubInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    pluginGetHubInfo().then((i) => i && setInfo(i)).catch(() => {});
  }, []);

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setInfo(await pluginSetupHub());
    } catch (e: any) {
      setError(e?.message || 'সেটআপ হয়নি');
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, string][] = info
    ? [
        ['Steadfast Callback URL', info.steadfastUrl],
        ['Steadfast Auth Token', info.steadfastToken],
        ['Pathao Callback URL', info.pathaoUrl],
        ['Pathao Secret', info.pathaoSecret],
        ['RedX Callback URL', info.redxUrl],
        ['Carrybee Callback URL', info.carrybeeUrl],
        ['Carrybee Token', info.carrybeeToken],
      ]
    : [];

  return (
    <div className="p-3 rounded-xl bg-[#0f131d] border border-[#22293d] space-y-2">
      <button type="button" onClick={run} disabled={busy} className="w-full py-2 rounded-lg bg-purple-600 text-white text-xs font-bold disabled:opacity-50">
        {busy ? 'সেটআপ হচ্ছে…' : 'ওয়েবহুক রিফ্রেশ করুন (অটো হয়, দরকার হলে চাপুন)'}
      </button>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {!info && !error && <p className="text-xs text-gray-400">প্লাগিনের API Key বসালেই এই অ্যাকাউন্টের কলব্যাক URL এখানে তৈরি হবে।</p>}
      {info && <p className="text-xs text-emerald-300">এখন Webhook মূল ওয়েবসাইট (Receiver): <strong className="underline">{info.receiver}</strong> — {info.siteCount}টি সাইটে একই URL। চাপ দিলে কপি হবে।</p>}
      {info?.connected?.filter((c) => !c.ok).map((c) => (
        <p key={c.url} className="text-xs text-amber-400">{c.url}: {c.error}</p>
      ))}
      {rows.map(([label, value]) => (
        <button key={label} type="button" onClick={() => navigator.clipboard.writeText(value)} className="block w-full text-left">
          <span className="block text-[11px] text-gray-400">{label}</span>
          <span className="block text-xs text-gray-100 break-all">{value}</span>
        </button>
      ))}
    </div>
  );
};
