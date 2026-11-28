import React, { useState, useEffect } from 'react';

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
  const [admin, setAdmin] = useState(false);
  const [password, setPassword] = useState('');
  const [round, setRound] = useState(1);
  const [number, setNumber] = useState('');
  const [setValue, setSetValue] = useState('');
  const [marketValue, setMarketValue] = useState('');
  const [manual, setManual] = useState(false);
  const [auto, setAuto] = useState(true);
  const [history, setHistory] = useState([]);
  const computed = /^\d+\.\d{2}$/.test(setValue) && /^\d+\.\d{2}$/.test(marketValue) ? setValue.slice(-1)+marketValue.split('.')[0].slice(-1) : '--';
  async function loadHistory(d) {
    const data=await api('admin/schedules?date='+d);
    setHistory(data.results || []);
  }
  const [adminDate, setAdminDate] = useState(today);
  const [message, setMessage] = useState('');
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
      try {
        const [daily, last] = await Promise.all([
          api('results?date=' + selectedDate),
          api('latest')
        ]);

        if (active) {
          setResults(daily.results || []);
          setLatest(last.result || null);
          setOnline(true);
        }

      } catch {
        if (active) setOnline(false);
      }
    }

    setResults([]);
    load();

    const timer = setInterval(load, 10000);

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

    try {
      await api('admin/result', {
        result_date: adminDate,
        round_number: Number(round),
        result_number: manual ? number : computed,
        set_value: setValue, market_value: marketValue, manual, auto, action
      });

      await loadHistory(adminDate);
      setMessage('✓ Saved successfully');

    } catch (error) {
      setMessage(error.message);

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
        <p className="simulation-notice">SIMULATION / ADMIN-GENERATED RESULTS — Not live market data or official lottery results.</p>

        {!isAdminPage && tab === 'home' && (
          <>

            <section className="hero">

              <div className="watermark">✶</div>

              <div className="big-number">
                {latest?.result_number ?? '--'}
              </div>

              <p className="updated">
                {latest
                  ? `✓ Result ${latest.result_date} | ${latest.result_time}`
                  : 'Waiting for result'}
              </p>

            </section>

            <section className="market">

              <div>
                <span>SET</span>
                <strong>{latest?.set_value ?? "--"}</strong>
              </div>

              <div>
                <span>VALUE</span>
                <strong>{latest?.market_value ?? "--"}</strong>
              </div>

            </section>

            <p className="timezone">
              Myanmar Time (UTC+6:30)
            </p>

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

                </div>

              );
            })}

          </section>

        )}

        {isAdminPage && (

          <section className="panel">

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

                <form onSubmit={save}>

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
                  <label><input type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)} /> Manual 2D Input</label>
                  <label>2D Result</label>

                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{2}"
                    maxLength={2}
                    placeholder="00 - 99"
                    value={manual ? number : computed}
                    readOnly={!manual}
                    onChange={e => setNumber(
                      e.target.value
                        .replace(/\D/g, '')
                        .slice(0, 2)
                    )}
                    required
                  />

                  <button disabled={busy}>
                    {busy ? 'SAVING...' : 'SAVE SCHEDULE'}
                  </button>

                  <label><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)} /> Auto Publish</label>
                  <button type="button" disabled={busy} onClick={e=>save(e,'publish')}>PUBLISH NOW</button>
                  <button type="button" disabled={busy} onClick={e=>save(e,'undo')}>UNDO PUBLISH</button>
                </form>
                <h2>History / Load Date</h2>
                <button disabled={busy} onClick={()=>loadHistory(adminDate).catch(e=>setMessage(e.message))}>LOAD DATE</button>
                <section className="time-grid">
                  {times.map((t,i)=>{const r=history.find(x=>x.round_number===i+1);return <div className="time-card" key={t} onClick={()=>{setRound(i+1);if(r){setSetValue(r.set_value);setMarketValue(r.market_value);setNumber(r.result_number);setManual(true);}}}><span>{t}</span><strong>{r?.result_number??'--'}</strong><small>{r?.status??'Not set'}</small></div>})}
                </section>
                <p>Auto API: Not configured</p>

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
