import React, { useState, useEffect, useRef } from 'react';

const times = [
  '09:00 AM',
  '11:00 AM',
  '01:00 PM',
  '03:00 PM',
  '05:00 PM',
  '07:00 PM',
  '09:00 PM',
  '11:00 PM'
];

const today = () =>
  new Date(Date.now() + 23400000)
    .toISOString().slice(0, 10);

async function api(path, body) {
  const res = await fetch('/api/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body !== undefined ? {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    } : {})
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }

  return data;
}

export default function App() {

  const isAdminPage =
    window.location.pathname.replace(/\/+$/, '') === '/admin';

  const [tab, setTab] = useState(
    isAdminPage ? 'admin' : 'home'
  );

  const [date, setDate] = useState(today);
  const [currentDate, setCurrentDate] = useState(today);
  const [results, setResults] = useState([]);
  const [latest, setLatest] = useState(null);
  const [clock, setClock] = useState(null);
  const [serverOffset, setServerOffset] = useState(null);
  useEffect(() => {
    if (serverOffset === null) return;
    const tick = () => setClock(Date.now() + serverOffset);
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [serverOffset]);
  const held = latest?.source === 'simulation' && clock !== null && clock < Date.parse(latest.ends_at);
  const [shownCrypto, setShownCrypto] = useState(null);
  const [blinking, setBlinking] = useState(false);
  const pendingCrypto = useRef(null);
  useEffect(() => {
    pendingCrypto.current = latest?.source === 'crypto' ? latest : null;
  }, [latest]);
  const liveActive = latest?.source === 'crypto' && tab === 'home' && !isAdminPage;
  useEffect(() => {
    if (!liveActive) {
      setBlinking(false);
      setShownCrypto(null);
      return;
    }
    setShownCrypto(pendingCrypto.current);
    let timers = [];
    const cycle = () => {
      setBlinking(true);
      timers = [setTimeout(() => {
        setShownCrypto(pendingCrypto.current);
        setBlinking(false);
        timers.push(setTimeout(cycle, 50));
      }, 10000)];
    };
    cycle();
    return () => timers.forEach(clearTimeout);
  }, [liveActive]);
  const visible = latest?.source === 'simulation' ? (held ? latest : null) : latest?.source === 'crypto' ? (shownCrypto || latest) : null;
  const animateLive = blinking && latest?.source === 'crypto';
  const stamp = clock === null ? '' : new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Yangon',year:'numeric',month:'2-digit',day:'2-digit'}).format(clock).split('/').reverse().join('-') + ' | ' + new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Yangon',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(clock);
  const [admin, setAdmin] = useState(false);
  const [password, setPassword] = useState('');
  const [round, setRound] = useState(1);
  const [setValue, setSetValue] = useState('');
  const [marketValue, setMarketValue] = useState('');
  const [auto, setAuto] = useState(true);
  const [history, setHistory] = useState([]);
  const computed = /^\d+\.\d{2}$/.test(setValue) && /^\d+\.\d{2}$/.test(marketValue) ? setValue.slice(-1)+marketValue.split('.')[0].slice(-1) : '--';
  async function loadHistory(d) {
    const data=await api('admin/schedules?date='+d);
    setHistory(data.results || []);
  }
  const [adminDate, setAdminDate] = useState(today);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(isAdminPage);

  const selectedDate =
    tab === 'calendar' ? date : currentDate;

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDate(today());
    }, 10000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {

    if (isAdminPage) return;

    let active = true;

    async function load() {
      const [daily, last, time] = await Promise.allSettled([
        api('results?date=' + selectedDate), api('latest'), api('time')
      ]);
      if (!active) return;
      if (daily.status === 'fulfilled') setResults(daily.value.results || []);
      if (last.status === 'fulfilled') {
        setLatest(last.value.result || null);
        setOnline(Boolean(last.value.result));
      } else { setOnline(false); setLatest(null); }
      const serverTime = time.status === 'fulfilled' ? time.value.server_time : last.status === 'fulfilled' ? last.value.server_time : null;
      if (Number.isFinite(serverTime)) setServerOffset(serverTime - Date.now());

    }

    setResults([]);
    load();

    const timer = setInterval(load, 5000);

    return () => {
      active = false;
      clearInterval(timer);
    };

  }, [selectedDate, tab, isAdminPage]);

  useEffect(() => {

    if (!isAdminPage) return;

    api('admin/session')
      .then(data => {
        setAdmin(data.authenticated);
        setOnline(true);
      })
      .catch(() => {
        setAdmin(false);
        setOnline(false);
      })
      .finally(() => setChecking(false));

  }, [isAdminPage]);

  useEffect(() => {
    if (!isAdminPage || !admin) return;
    setHistory([]);
    loadHistory(adminDate).catch(e=>setMessage(e.message));
  }, [admin, adminDate]);

  function navigate(next) {
    if (isAdminPage) return;
    setMessage('');
    setTab(next);
    window.scrollTo(0, 0);
  }

  async function login(e) {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    try {
      await api('admin/login', { password });

      setAdmin(true);
      setOnline(true);
      setPassword('');

    } catch (error) {
      setMessage(error.message);

    } finally {
      setBusy(false);
    }
  }

  async function save(e, action = "schedule") {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    setNotice(null);
    try {
      await api('admin/result', {
        result_date: adminDate,
        round_number: Number(round),
        set_value: setValue, market_value: marketValue, auto, action
      });

      const text = action === 'undo' ? 'ထုတ်ပြန်ထားသော ရလဒ်ကို ပြန်လည်ရုပ်သိမ်းပြီးပါပြီ။' : action === 'publish' ? '2D ရလဒ် ထုတ်ပြန်ခြင်း အောင်မြင်ပါသည်။' : auto ? 'ကြိုတင်သတ်မှတ်ခြင်း အောင်မြင်ပါသည်။ သတ်မှတ်ချိန်ရောက်မှ အလိုအလျောက် ထုတ်ပြန်ပါမည်။' : 'ရလဒ် သိမ်းဆည်းခြင်း အောင်မြင်ပါသည်။';
      setNotice({ text, ok: true });
      try { await loadHistory(adminDate); } catch { setNotice({text: text + ' History ပြန်ဖတ်၍ မရသေးပါ။ LOAD DATE ပြန်နှိပ်ပါ။', ok: false}); }

    } catch (error) {
      setNotice({text: 'လုပ်ဆောင်မှု မအောင်မြင်ပါ။ SET / VALUE နှင့် အင်တာနက်ကို စစ်ဆေးပြီး ပြန်စမ်းပါ။', ok: false});

      try {
        const session = await api('admin/session');
        setAdmin(session.authenticated);
      } catch {}

    } finally {
      setBusy(false);
    }
  }

  async function logout() {

    setBusy(true);

    try {
      await api('admin/logout', {});

      setAdmin(false);
      setPassword('');
      setMessage('');

    } catch (error) {
      setMessage(error.message);

    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">

      <header className="header">

        <h1 onClick={() => navigate('home')}>
          🇯🇴 JORDAN 2D
        </h1>

        <span className="status">
          {isAdminPage
            ? 'ADMIN'
            : online ? 'ONLINE ●' : 'OFFLINE ●'}
        </span>

      </header>

      <main>

        {!isAdminPage && tab === 'home' && (
          <>

            <section className="hero">


              <div className={`big-number${animateLive ? ' live-blink' : ''}`}>
                {visible?.result_number ?? '--'}
              </div>

              <p className="updated">
                {stamp ? `${held ? '✓ ' : ''}Updatet ${stamp}` : 'Waiting for server time'}
              </p>

              <p className="result-source">{held ? "Simulated result" : "Live crypto · Not official SET"}</p>
            </section>

            <section className={`market${animateLive ? ' live-blink' : ''}`}>

              <div>
                <span>SET</span>
                <strong>{visible?.set_value ?? "--"}</strong>
              </div>

              <div>
                <span>VALUE</span>
                <strong>{visible?.market_value ?? "--"}</strong>
              </div>

            </section>



          </>
        )}

        {!isAdminPage && tab === 'calendar' && (

          <section className="panel">

            <h2>2D HISTORY</h2>

            <input
              type="date"
              value={date}
              max={currentDate}
              onChange={e => setDate(e.target.value)}
            />

          </section>

        )}

        {!isAdminPage &&
          (tab === 'home' || tab === 'calendar') && (

          <section className="time-grid">

            {times.map((time, i) => {

              const result = results.find(
                r => Number(r.round_number) === i + 1
              );

              return (

                <div className="time-card" key={time}>

                  <span>◷ {time}</span>

                  <strong className={
                    result ? '' : 'pending'
                  }>
                    {result?.result_number ?? '--'}
                  </strong>
                  {result && <small className="result-source">Simulated</small>}

                </div>

              );
            })}

          </section>

        )}

        {isAdminPage && (

          <section className="panel admin-panel">

            <h2>
              {admin ? 'ADMIN PANEL' : 'ADMIN LOGIN'}
            </h2>

            {checking ? (

              <p>Checking session...</p>

            ) : !admin ? (

              <form onSubmit={login}>

                <label>Admin Password</label>

                <input
                  type="password"
                  placeholder="Enter password"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />

                <button disabled={busy}>
                  {busy ? 'PLEASE WAIT...' : 'LOGIN'}
                </button>

              </form>

            ) : (

              <>

                <form onSubmit={e=>save(e, "schedule")}>

                  <label>Result Date</label>

                  <input
                    type="date"
                    value={adminDate}
                    onChange={e => setAdminDate(e.target.value)}
                    required
                  />

                  <label>Round Time</label>

                  <select
                    value={round}
                    onChange={e => setRound(e.target.value)}
                  >

                    {times.map((time, i) => (

                      <option key={time} value={i + 1}>
                        {time}
                      </option>

                    ))}

                  </select>

                  <label>SET</label>
                  <input value={setValue} onChange={e=>setSetValue(e.target.value)} inputMode="decimal" required />
                  <label>VALUE</label>
                  <input value={marketValue} onChange={e=>setMarketValue(e.target.value)} inputMode="decimal" required />
                  <label>2D Result</label>

                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{2}"
                    maxLength={2}
                    placeholder="00 - 99"
                    value={computed}
                    readOnly
                    required
                  />

                  <button disabled={busy}>
                    {busy ? 'SAVING...' : 'SAVE SCHEDULE'}
                  </button>

                  <label><input type="checkbox" checked={auto} onChange={e=>{setAuto(e.target.checked);setNotice({text:e.target.checked ? "Auto Publish ဖွင့်ထားပါသည်။ SAVE SCHEDULE နှိပ်၍ သိမ်းဆည်းပါ။" : "Auto Publish ပိတ်ထားပါသည်။ SAVE SCHEDULE နှိပ်၍ သိမ်းဆည်းပါ။",ok:true});}} /> Auto Publish</label>
                  <button type="button" disabled={busy} onClick={e=>save(e,'publish')}>PUBLISH NOW</button>
                  <button type="button" disabled={busy} onClick={e=>save(e,'undo')}>UNDO PUBLISH</button>
                  {notice && <div role="status" aria-live="polite" style={{padding: '12px', marginTop: '12px', borderRadius: '8px', background: notice.ok ? '#e8f5e9' : '#fdecec', color: notice.ok ? '#007a3d' : '#a51d2d', fontWeight: 600}}>{notice.text}</div>}
                </form>
                <h2>History / Load Date</h2>
                <button disabled={busy} onClick={()=>loadHistory(adminDate).catch(e=>setMessage(e.message))}>LOAD DATE</button>
                <section className="time-grid">
                  {times.map((t,i)=>{const r=history.find(x=>x.round_number===i+1);return <div className="time-card" key={t} onClick={()=>{setRound(i+1);if(r){setSetValue(r.set_value);setMarketValue(r.market_value);}}}><span>{t}</span><strong>{r?.result_number??'--'}</strong><small>{r?.status??'Not set'}</small></div>})}
                </section>
                <p>Live crypto feed configured</p>

                <button
                  disabled={busy}
                  onClick={logout}
                  style={{ background: '#ce1126' }}
                >
                  LOGOUT
                </button>

              </>

            )}

            <p role="status">{message}</p>

          </section>

        )}

        {!isAdminPage && (

          <nav className="navigation">

            <button onClick={() => navigate('home')}>
              HOME
            </button>

            <button onClick={() => navigate('calendar')}>
              2D HISTORY
            </button>

          </nav>

        )}

      </main>

      <footer>

        🇯🇴 JORDAN 2D

        <div className="flag-stripe" />

      </footer>

    </div>
  );
}
